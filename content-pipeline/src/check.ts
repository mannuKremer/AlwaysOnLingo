// Validates every batch file in data/ without touching Supabase. Runs in CI on every push and pull request.
//
// Usage: npm run check

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from './tsv.js';

const dataDir = new URL('../data/', import.meta.url).pathname;
const files = readdirSync(dataDir).filter((f) => f.endsWith('.tsv')).sort();
const problems: string[] = [];
const seen = new Map<string, string>();
let total = 0;

for (const file of files) {
  let rows;
  try {
    rows = parse(join(dataDir, file));
  } catch (error) {
    problems.push(`${file}: ${error instanceof Error ? error.message : error}`);
    continue;
  }
  for (const row of rows) {
    total += 1;
    const where = `${file}: ${row.id}`;
    if (!/^[a-z0-9_]+$/.test(row.id)) problems.push(`${where}: id must be lowercase letters, digits and underscores`);
    if (seen.has(row.id)) problems.push(`${where}: id also used in ${seen.get(row.id)}`);
    seen.set(row.id, file);
    if (!row.category) problems.push(`${where}: missing category`);
    const languages = Object.keys(row.texts);
    if (languages.length < 2) problems.push(`${where}: needs at least two languages, has ${languages.join(', ') || 'none'}`);
    for (const code of [...languages, ...Object.keys(row.translits)]) {
      if (!/^[a-z]{2,3}$/.test(code)) problems.push(`${where}: unexpected language column ${code}`);
    }
    for (const [language, byHelper] of Object.entries(row.translits)) {
      if (!row.texts[language]) problems.push(`${where}: transliteration for ${language} without a ${language} word`);
      for (const helper of Object.keys(byHelper)) {
        if (helper === language) problems.push(`${where}: ${language} transliterated into itself`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`${problems.length} problem(s) in ${files.length} file(s):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`${files.length} file(s), ${total} concepts, all valid.`);
