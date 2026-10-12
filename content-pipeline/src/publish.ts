// Builds the public catalog from approved content and publishes it to Supabase Storage.
//
// Output, in the public `content` bucket (served through the CDN):
//   concepts/v<N>.json   immutable, one file per published version
//   manifest.json        tiny pointer to the latest version; the app checks this first
//
// Usage:
//   npm run publish-content    build, validate, upload
//   npm run build-only         build and validate into out/, upload nothing
//   npm run release            publish, then also refresh the copy bundled in the app (its offline fallback)
//
// When the content is identical to the latest published version, nothing is published
// (the app would download the same words again). Pass --force to publish anyway.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { adminClient, fetchAll } from './supabase.js';
import { ConceptJSON, ContentJSON, validate } from './content.js';

const dryRun = process.argv.includes('--dry-run');
const bundle = process.argv.includes('--bundle');
const force = process.argv.includes('--force');
const bundledPath = fileURLToPath(new URL('../../LingoCore/Sources/LingoCore/Resources/concepts.json', import.meta.url));

interface LanguageRow { code: string; native_name: string; english_name: string; is_rtl: boolean; speech_locale: string }
interface ConceptRow { id: string; rank: number; level: number | null; category: string | null }
interface FormRow { concept_id: string; language_code: string; text: string; transliterations: Record<string, string> }

async function main(): Promise<void> {
  const client = adminClient();

  const languages = await fetchAll<LanguageRow>((from, to) =>
    client.from('languages').select('code, native_name, english_name, is_rtl, speech_locale').order('code').range(from, to));

  // Public catalog only: concepts without an owner.
  const concepts = await fetchAll<ConceptRow>((from, to) =>
    client.from('concepts').select('id, rank, level, category').is('owner_id', null).order('rank').range(from, to));

  const forms = await fetchAll<FormRow>((from, to) =>
    client.from('forms').select('concept_id, language_code, text, transliterations').eq('status', 'approved').order('concept_id').range(from, to));

  const { data: config } = await client.from('app_config').select('value').eq('key', 'default_track').maybeSingle();

  const formsByConcept = new Map<string, FormRow[]>();
  for (const form of forms) {
    const list = formsByConcept.get(form.concept_id) ?? [];
    list.push(form);
    formsByConcept.set(form.concept_id, list);
  }

  const conceptJSON: ConceptJSON[] = [];
  let skipped = 0;
  for (const concept of concepts) {
    const approved = formsByConcept.get(concept.id) ?? [];
    // A concept is only useful with at least two languages (a word and its translation).
    if (approved.length < 2) {
      skipped += 1;
      continue;
    }
    conceptJSON.push({
      id: concept.id,
      rank: concept.rank,
      ...(concept.level != null ? { level: concept.level } : {}),
      category: concept.category,
      forms: Object.fromEntries(approved.map((f) => [
        f.language_code,
        Object.keys(f.transliterations ?? {}).length > 0 ? { text: f.text, transliterations: f.transliterations } : { text: f.text },
      ])),
    });
  }

  // The version is assigned by the database when publishing; a dry run uses 0.
  const build = (version: number): ContentJSON => ({
    version,
    ...(config?.value ? { defaultTrack: config.value as ContentJSON['defaultTrack'] } : {}),
    languages: languages.map((l) => ({
      code: l.code,
      nativeName: l.native_name,
      englishName: l.english_name,
      isRightToLeft: l.is_rtl,
      speechLocale: l.speech_locale,
    })),
    concepts: conceptJSON,
  });

  validate(build(0));
  console.log(`Built ${conceptJSON.length} concepts in ${languages.length} languages (${skipped} skipped, not enough approved forms).`);

  if (dryRun) {
    mkdirSync('out', { recursive: true });
    writeFileSync('out/concepts.json', JSON.stringify(build(0)));
    console.log('Dry run: wrote out/concepts.json, uploaded nothing.');
    return;
  }

  const bucket = client.storage.from('content');

  // Skip when nothing changed since the latest publication. The version is the only field allowed to differ.
  const latest = await latestPublished(bucket);
  if (latest && !force && JSON.stringify({ ...latest, version: 0 }) === JSON.stringify(build(0))) {
    console.log(`No changes since version ${latest.version}, nothing published.`);
    if (bundle) {
      writeFileSync(bundledPath, JSON.stringify(latest, null, 1) + '\n');
      console.log(`Refreshed the bundled copy in LingoCore with version ${latest.version}.`);
    }
    return;
  }

  // Reserve the next version number first, so the file can carry it.
  const { data: publication, error: insertError } = await client
    .from('publications')
    .insert({ concept_count: conceptJSON.length, sha256: 'pending', path: 'pending' })
    .select('version')
    .single();
  if (insertError || !publication) throw insertError ?? new Error('Could not create publication');

  const version = publication.version as number;
  const body = JSON.stringify(build(version));
  const sha256 = createHash('sha256').update(body).digest('hex');
  const path = `concepts/v${version}.json`;

  const upload = await bucket.upload(path, body, { contentType: 'application/json', cacheControl: '31536000', upsert: false });
  if (upload.error) throw upload.error;

  const manifest = { version, path, sha256, conceptCount: conceptJSON.length, publishedAt: new Date().toISOString() };
  const manifestUpload = await bucket.upload('manifest.json', JSON.stringify(manifest), { contentType: 'application/json', cacheControl: '60', upsert: true });
  if (manifestUpload.error) throw manifestUpload.error;

  const { error: updateError } = await client.from('publications').update({ sha256, path }).eq('version', version);
  if (updateError) throw updateError;

  const publicUrl = bucket.getPublicUrl('manifest.json').data.publicUrl;
  console.log(`Published version ${version}: ${path} (${(body.length / 1024).toFixed(0)} KB)`);
  console.log(`Manifest: ${publicUrl}`);

  if (bundle) {
    writeFileSync(bundledPath, JSON.stringify(build(version), null, 1) + '\n');
    console.log('Refreshed the bundled copy in LingoCore.');
  }
}

/** The content of the latest published version, or null when nothing was published yet. */
async function latestPublished(bucket: ReturnType<ReturnType<typeof adminClient>['storage']['from']>): Promise<ContentJSON | null> {
  const manifest = await bucket.download('manifest.json');
  if (manifest.error || !manifest.data) return null;
  const { path } = JSON.parse(await manifest.data.text()) as { path: string };
  const file = await bucket.download(path);
  if (file.error || !file.data) return null;
  return JSON.parse(await file.data.text()) as ContentJSON;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
