// Imports a word list (CSV, one column per language) as new concepts, e.g. a bilingual exam list.
//
// Nothing here knows about specific languages: --columns maps CSV headers to language codes.
//
// One row is one meaning. A row that repeats a word with a different translation is a different
// meaning and becomes its own concept (address, address_2). A row whose words already exist as one
// concept, in every language both share, is skipped: that concept is kept as it is.
// New concepts get ranks after the current highest, in a stable shuffled order, so the rotation
// does not walk through the list alphabetically.
//
// Usage:
//   npm run import-pairs -- <file.csv> --columns english=en,hebrew=he --category psychometric --level 3 --source psychomannu [--dry-run]
//   Add --catalog <concepts.json> to compare with a content file instead of the database (offline dry run).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adminClient, fetchAll, upsertChunked } from './supabase.js';
import type { ContentJSON } from './content.js';

interface Options { file: string; columns: Map<string, string>; category: string; level: number; source: string; dryRun: boolean; catalog?: string }
interface Existing { id: string; rank: number; forms: Record<string, string> }
interface Planned { id: string; forms: Record<string, string> }

function options(): Options {
  const args = process.argv.slice(2);
  const value = (name: string) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const file = args[0];
  const columns = value('columns');
  const category = value('category');
  const level = Number(value('level'));
  const source = value('source');
  if (!file || file.startsWith('--') || !columns || !category || ![1, 2, 3].includes(level) || !source) {
    throw new Error('Usage: npm run import-pairs -- <file.csv> --columns <header>=<code>,... --category <name> --level 1|2|3 --source <name> [--dry-run] [--catalog <concepts.json>]');
  }
  return {
    file,
    columns: new Map(columns.split(',').map((pair) => pair.split('=').map((s) => s.trim()) as [string, string])),
    category,
    level,
    source,
    dryRun: args.includes('--dry-run'),
    catalog: value('catalog'),
  };
}

/** Minimal CSV reader: commas, quoted fields with commas or doubled quotes, CRLF, and a leading BOM. */
function readCSV(path: string): string[][] {
  const text = readFileSync(path, 'utf8').replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim()));
}

const normalize = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
/** All alternatives in a cell such as "retroactive, ex post facto" or "a; b / c". */
const alternatives = (s: string) => new Set(s.split(/[,;/]/).map(normalize).filter(Boolean));

/** True when every language both have agrees on at least one alternative, and they share at least two. */
function sameMeaning(a: Record<string, string>, b: Record<string, string>): boolean {
  const shared = Object.keys(a).filter((code) => code in b);
  if (shared.length < 2) return false;
  return shared.every((code) => {
    const left = alternatives(a[code]);
    return [...alternatives(b[code])].some((alt) => left.has(alt));
  });
}

function slug(text: string): string {
  const s = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return s || `c_${createHash('sha1').update(text).digest('hex').slice(0, 8)}`;
}

/** Stable pseudo random order, so the same file always produces the same ranks. */
const shuffleKey = (id: string) => createHash('sha1').update(id).digest('hex');

async function loadExisting(opts: Options): Promise<Existing[]> {
  if (opts.catalog) {
    const content = JSON.parse(readFileSync(opts.catalog, 'utf8')) as ContentJSON;
    return content.concepts.map((c) => ({ id: c.id, rank: c.rank, forms: Object.fromEntries(Object.entries(c.forms).map(([code, f]) => [code, f.text])) }));
  }
  const client = adminClient();
  const concepts = await fetchAll<{ id: string; rank: number }>((from, to) => client.from('concepts').select('id, rank').order('id').range(from, to));
  const forms = await fetchAll<{ concept_id: string; language_code: string; text: string }>((from, to) =>
    client.from('forms').select('concept_id, language_code, text').order('concept_id').order('language_code').range(from, to));
  const byConcept = new Map(concepts.map((c) => [c.id, { id: c.id, rank: c.rank, forms: {} as Record<string, string> }]));
  for (const f of forms) {
    const concept = byConcept.get(f.concept_id);
    if (concept) concept.forms[f.language_code] = f.text;
  }
  return [...byConcept.values()];
}

async function main(): Promise<void> {
  const opts = options();
  const [header, ...lines] = readCSV(opts.file);
  const indexes = [...opts.columns].map(([column, code]) => {
    const index = header.map((h) => h.trim()).indexOf(column);
    if (index < 0) throw new Error(`Column ${column} not found. Columns: ${header.join(', ')}`);
    return { index, code };
  });
  const keyCode = indexes[0].code;

  const existing = await loadExisting(opts);
  const usedIds = new Set(existing.map((c) => c.id));
  const maxRank = Math.max(0, ...existing.map((c) => c.rank));
  // Candidates by the first column's alternatives, to avoid comparing every row with every concept.
  const byKey = new Map<string, Existing[]>();
  for (const concept of existing) {
    for (const alt of alternatives(concept.forms[keyCode] ?? '')) byKey.set(alt, [...(byKey.get(alt) ?? []), concept]);
  }

  const planned: Planned[] = [];
  const skippedExisting: string[] = [];
  const skippedDuplicate: string[] = [];
  const incomplete: string[] = [];
  const extraSenses: string[] = [];

  lines.forEach((cells, i) => {
    const forms: Record<string, string> = {};
    for (const { index, code } of indexes) {
      const text = (cells[index] ?? '').trim().replace(/\s+/g, ' ');
      if (text) forms[code] = text;
    }
    const line = `line ${i + 2}`;
    if (Object.keys(forms).length < 2 || !forms[keyCode]) {
      incomplete.push(`${line}: ${cells.join(' | ')}`);
      return;
    }
    const candidates = [...alternatives(forms[keyCode])].flatMap((alt) => byKey.get(alt) ?? []);
    const match = candidates.find((c) => sameMeaning(c.forms, forms));
    if (match) {
      skippedExisting.push(`${forms[keyCode]} = ${match.id}`);
      return;
    }
    if (planned.some((p) => normalize(p.forms[keyCode]) === normalize(forms[keyCode]) && sameMeaning(p.forms, forms))) {
      skippedDuplicate.push(`${line}: ${forms[keyCode]}`);
      return;
    }
    const base = slug(forms[keyCode]);
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}_${n}`;
    usedIds.add(id);
    if (id !== base) extraSenses.push(`${id}: ${Object.values(forms).join(' | ')}`);
    planned.push({ id, forms });
  });

  planned.sort((a, b) => shuffleKey(a.id).localeCompare(shuffleKey(b.id)));
  const rows = planned.map((p, i) => ({ id: p.id, rank: maxRank + 1 + i, level: opts.level, category: opts.category }));

  const sample = (list: string[], n = 8) => list.slice(0, n).map((s) => `    ${s}`).join('\n');
  console.log(`Read ${lines.length} rows from ${opts.file}, compared with ${existing.length} existing concepts.`);
  console.log(`  New concepts:              ${planned.length} (category ${opts.category}, level ${opts.level}, ranks ${maxRank + 1} to ${maxRank + planned.length})`);
  console.log(`    of which another meaning of a word already used: ${extraSenses.length}`);
  if (extraSenses.length) console.log(sample(extraSenses));
  console.log(`  Skipped, already a concept: ${skippedExisting.length}`);
  if (skippedExisting.length) console.log(sample(skippedExisting));
  console.log(`  Skipped, repeated in file:  ${skippedDuplicate.length}`);
  if (skippedDuplicate.length) console.log(sample(skippedDuplicate));
  console.log(`  Skipped, incomplete row:    ${incomplete.length}`);
  if (incomplete.length) console.log(sample(incomplete));

  if (opts.dryRun || opts.catalog) {
    console.log('Dry run: nothing written.');
    return;
  }

  const client = adminClient();
  await upsertChunked(client, 'concepts', rows, 'id');
  const forms = planned.flatMap((p) => Object.entries(p.forms).map(([code, text]) => ({
    concept_id: p.id,
    language_code: code,
    text,
    transliterations: {},
    status: 'approved',
    source: opts.source,
  })));
  await upsertChunked(client, 'forms', forms, 'concept_id,language_code');
  console.log(`Wrote ${rows.length} concepts and ${forms.length} forms. Run publish-content to send them to the app.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
