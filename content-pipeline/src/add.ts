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
// Concepts already in the database are skipped, so running every file again is safe.
//
// Usage: npm run add -- data/<file>.tsv

import { adminClient, upsertChunked } from './supabase.js';
import { interleaveByCategory, parse } from './tsv.js';

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run add -- data/<file>.tsv');
  const parsed = parse(file);
  const client = adminClient();

  const ids = parsed.map((r) => r.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate ids in the file');
  const { data: existing, error: existingError } = await client.from('concepts').select('id').in('id', ids);
  if (existingError) throw existingError;

  // Concepts already in the database are skipped, never overwritten, so a file can be run again safely.
  const existingIds = new Set((existing ?? []).map((e) => e.id as string));
  if (existingIds.size > 0) console.log(`Skipping, already in the database: ${[...existingIds].join(', ')}`);
  const rows = interleaveByCategory(parsed.filter((r) => !existingIds.has(r.id)));
  if (rows.length === 0) {
    console.log('Nothing new to add.');
    return;
  }

  const { data: languages, error: languagesError } = await client.from('languages').select('code');
  if (languagesError) throw languagesError;
  const known = new Set((languages ?? []).map((l) => l.code as string));
  const unknown = [...new Set(rows.flatMap((r) => Object.keys(r.texts)))].filter((code) => !known.has(code));
  if (unknown.length > 0) throw new Error(`Unknown languages: ${unknown.join(', ')}. Add them to the languages table first.`);

  const { data: top, error: topError } = await client.from('concepts').select('rank').order('rank', { ascending: false }).limit(1);
  if (topError) throw topError;
  const startRank = (top?.[0]?.rank ?? 0) + 1;

  await upsertChunked(client, 'concepts', rows.map((r, i) => ({ id: r.id, rank: startRank + i, level: r.level, category: r.category })), 'id');
  const forms = rows.flatMap((r) => Object.entries(r.texts).map(([code, text]) => ({
    concept_id: r.id,
    language_code: code,
    text,
    transliterations: r.translits[code] ?? {},
    status: 'approved',
    source: 'claude',
  })));
  await upsertChunked(client, 'forms', forms, 'concept_id,language_code');

  console.log(`Added ${rows.length} concepts (ranks ${startRank} to ${startRank + rows.length - 1}) and ${forms.length} forms.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
