// One time seed: copies the bundled concepts.json into Supabase.
// Safe to run again: rows are upserted by id.
//
// Usage: npm run import

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { adminClient, upsertChunked } from './supabase.js';
import { ContentJSON, validate } from './content.js';

const bundledPath = fileURLToPath(new URL('../../LingoCore/Sources/LingoCore/Resources/concepts.json', import.meta.url));

async function main(): Promise<void> {
  const content = JSON.parse(readFileSync(bundledPath, 'utf8')) as ContentJSON;
  validate(content);
  const client = adminClient();

  await upsertChunked(client, 'languages', content.languages.map((l) => ({
    code: l.code,
    native_name: l.nativeName,
    english_name: l.englishName,
    is_rtl: l.isRightToLeft,
    speech_locale: l.speechLocale,
  })), 'code');

  await upsertChunked(client, 'concepts', content.concepts.map((c) => ({
    id: c.id,
    rank: c.rank,
    level: c.level ?? null,
    category: c.category ?? null,
  })), 'id');

  // The seed content is what the app already ships, so it starts as approved.
  // New content added later starts as draft and is published only once approved.
  const forms = content.concepts.flatMap((c) =>
    Object.entries(c.forms).map(([code, form]) => ({
      concept_id: c.id,
      language_code: code,
      text: form.text,
      transliterations: form.transliterations ?? {},
      status: 'approved',
      source: 'seed',
    })),
  );
  await upsertChunked(client, 'forms', forms, 'concept_id,language_code');

  if (content.defaultTrack) {
    const { error } = await client.from('app_config').upsert({ key: 'default_track', value: content.defaultTrack }, { onConflict: 'key' });
    if (error) throw error;
  }

  console.log(`Imported ${content.languages.length} languages, ${content.concepts.length} concepts, ${forms.length} forms.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
