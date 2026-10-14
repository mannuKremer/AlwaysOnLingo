// Adds a batch of concepts from a TSV file to Supabase.
//
// The header row defines the columns, so the script knows nothing about specific languages:
//   id  level  category  <lang>  <lang>  ...  <lang>.translit.<helper>
// Example header: id level category en he it ru ru.translit.en
//
// New concepts get ranks after the current highest rank, interleaved by category
// so the rotation mixes topics. Forms are added as approved with source "claude";
// filter on source to review them later.
//
// Concepts already in the database are merged, never overwritten: add inserts only the languages a
// concept does not have yet, and when it does, the concept takes the file's level and category
// (for example a word from an imported English and Hebrew list that a batch completes with more
// languages). A concept that already has every language in the file is left untouched, so running
// every file again is safe and quick fixes made in Supabase stay.
//
// Usage: npm run add -- data/<file>.tsv

import { adminClient, upsertChunked } from './supabase.js';
import { interleaveByCategory, parse, type Row } from './tsv.js';

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run add -- data/<file>.tsv');
  const parsed = parse(file);
  const client = adminClient();

  const ids = parsed.map((r) => r.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate ids in the file');

  // Existing concepts and the languages they already have, read in chunks to keep URLs short.
  const haveLanguages = new Map<string, Set<string>>();
  const existingRank = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data: concepts, error: conceptsError } = await client.from('concepts').select('id, rank').in('id', chunk);
    if (conceptsError) throw conceptsError;
    for (const c of concepts ?? []) {
      haveLanguages.set(c.id as string, new Set());
      existingRank.set(c.id as string, c.rank as number);
    }
    const { data: forms, error: formsError } = await client.from('forms').select('concept_id, language_code').in('concept_id', chunk);
    if (formsError) throw formsError;
    for (const f of forms ?? []) haveLanguages.get(f.concept_id as string)?.add(f.language_code as string);
  }

  const rows = interleaveByCategory(parsed.filter((r) => !haveLanguages.has(r.id)));
  const merges = parsed
    .filter((r) => haveLanguages.has(r.id))
    .map((r) => ({ row: r, missing: Object.keys(r.texts).filter((code) => !haveLanguages.get(r.id)!.has(code)) }))
    .filter((m) => m.missing.length > 0);
  const untouched = parsed.filter((r) => haveLanguages.has(r.id)).length - merges.length;
  if (untouched > 0) console.log(`Already complete, left untouched: ${untouched}`);
  if (rows.length === 0 && merges.length === 0) {
    console.log('Nothing new to add.');
    return;
  }

  const { data: languages, error: languagesError } = await client.from('languages').select('code');
  if (languagesError) throw languagesError;
  const known = new Set((languages ?? []).map((l) => l.code as string));
  const unknown = [...new Set(parsed.flatMap((r) => Object.keys(r.texts)))].filter((code) => !known.has(code));
  if (unknown.length > 0) throw new Error(`Unknown languages: ${unknown.join(', ')}. Add them to the languages table first.`);

  const formOf = (r: Row, code: string) => ({
    concept_id: r.id,
    language_code: code,
    text: r.texts[code],
    transliterations: r.translits[code] ?? {},
    status: 'approved',
    source: 'claude',
  });

  if (merges.length > 0) {
    // One batched upsert instead of a request per concept: hundreds of single updates in a row
    // were stopped by the rate limit in front of Supabase. The rank stays as it was.
    await upsertChunked(client, 'concepts', merges.map(({ row }) => ({ id: row.id, rank: existingRank.get(row.id), level: row.level, category: row.category })), 'id');
    const mergeForms = merges.flatMap(({ row, missing }) => missing.map((code) => formOf(row, code)));
    await upsertChunked(client, 'forms', mergeForms, 'concept_id,language_code');
    console.log(`Completed ${merges.length} existing concepts with ${mergeForms.length} new forms.`);
  }
  if (rows.length === 0) return;

  const { data: top, error: topError } = await client.from('concepts').select('rank').order('rank', { ascending: false }).limit(1);
  if (topError) throw topError;
  const startRank = (top?.[0]?.rank ?? 0) + 1;

  await upsertChunked(client, 'concepts', rows.map((r, i) => ({ id: r.id, rank: startRank + i, level: r.level, category: r.category })), 'id');
  const forms = rows.flatMap((r) => Object.keys(r.texts).map((code) => formOf(r, code)));
  await upsertChunked(client, 'forms', forms, 'concept_id,language_code');

  console.log(`Added ${rows.length} concepts (ranks ${startRank} to ${startRank + rows.length - 1}) and ${forms.length} forms.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
