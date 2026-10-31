// Fails when a translation in public/i18n is missing a message of src/locale/messages.json,
// has one that no longer exists, or loses a placeholder. Run `npm run i18n:extract` first.
import { readFileSync, readdirSync } from 'node:fs';

const source = JSON.parse(readFileSync('src/locale/messages.json', 'utf8')).translations;
const placeholders = (text) => (text.match(/\{\$[A-Za-z_0-9]+\}/g) ?? []).sort().join(',');
let problems = 0;

for (const file of readdirSync('public/i18n').filter((name) => name.endsWith('.json'))) {
  const { translations, direction } = JSON.parse(readFileSync(`public/i18n/${file}`, 'utf8'));
  const report = (message) => {
    console.error(`${file}: ${message}`);
    problems++;
  };
  if (direction !== 'ltr' && direction !== 'rtl') report('direction must be ltr or rtl');
  for (const id of Object.keys(source)) {
    if (!(id in translations)) report(`missing ${id}`);
    else if (placeholders(source[id]) !== placeholders(translations[id])) report(`placeholders differ in ${id}`);
  }
  for (const id of Object.keys(translations)) {
    if (!(id in source)) report(`unknown ${id}`);
  }
}

if (problems) process.exit(1);
console.log('Translations match the interface messages.');
