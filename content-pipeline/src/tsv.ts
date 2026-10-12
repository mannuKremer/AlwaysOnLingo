// Reads the TSV batch files in data/. Shared by add (writes to Supabase) and check (offline validation).
//
// The header row defines the columns, so nothing here knows about specific languages:
//   id  level  category  <lang>  <lang>  ...  <lang>.translit.<helper>

import { readFileSync } from 'node:fs';

export interface Row { id: string; level: number; category: string; texts: Record<string, string>; translits: Record<string, Record<string, string>> }

export function parse(path: string): Row[] {
  const lines = readFileSync(path, 'utf8').split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.trim() && !l.startsWith('#'));
  const header = lines[0].split('\t');
  for (const required of ['id', 'level', 'category']) {
    if (!header.includes(required)) throw new Error(`Missing column ${required}`);
  }
  return lines.slice(1).map((line, index) => {
    const cells = line.split('\t');
    if (cells.length !== header.length) throw new Error(`Line ${index + 2}: expected ${header.length} columns, got ${cells.length}`);
    const row: Row = { id: '', level: 0, category: '', texts: {}, translits: {} };
    header.forEach((column, i) => {
      const value = cells[i].trim();
      if (column === 'id') row.id = value;
      else if (column === 'level') row.level = Number(value);
      else if (column === 'category') row.category = value;
      else if (column.includes('.translit.')) {
        const [language, , helper] = column.split('.');
        if (value) (row.translits[language] ??= {})[helper] = value;
      } else if (value) row.texts[column] = value;
    });
    if (!row.id || ![1, 2, 3].includes(row.level)) throw new Error(`Line ${index + 2}: bad id or level`);
    return row;
  });
}

export function interleaveByCategory(rows: Row[]): Row[] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(row.category, [...(groups.get(row.category) ?? []), row]);
  const result: Row[] = [];
  while (result.length < rows.length) {
    for (const group of groups.values()) {
      const next = group.shift();
      if (next) result.push(next);
    }
  }
  return result;
}
