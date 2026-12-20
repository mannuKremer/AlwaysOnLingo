# Content pipeline

Supabase is the source of truth for the word catalog. The app never queries the database:
it downloads a versioned JSON file that this pipeline publishes to Supabase Storage (CDN).

```
Supabase Postgres  ->  publish.ts (approved only, validated)  ->  Storage: manifest.json + concepts/vN.json  ->  app
```

## Setup (once)

1. Apply the schema: from the repo root, `supabase link --project-ref cvmelcofukynpefksgom` then `supabase db push`.
2. Here: `npm install`, then `cp .env.example .env` and paste the secret key.
3. Seed the database from the bundled file: `npm run import`.

## Publishing

- `npm run build-only` builds and validates into `out/concepts.json` without uploading.
- `npm run publish-content` builds, validates and uploads a new version.

Only forms with status `approved` are published. A concept needs at least two approved forms.
Published files are immutable (`concepts/v1.json`, `v2.json`, ...); `manifest.json` points to the latest.

## Importing a word list

`import-pairs` imports a CSV with one column per language as new concepts, for example a bilingual exam list.
Each row is one meaning: a repeated word with a different translation becomes its own concept (`address`, `address_2`),
and a row that matches an existing concept in every shared language is skipped. Always start with `--dry-run`.

```
npm run import-pairs -- data/imports/psychometric.csv --columns english=en,hebrew=he --category psychometric --level 3 --source psychomannu --dry-run
```

Files in `data/imports/` are ignored by git: an imported list may come from material that belongs to someone else,
so it stays on the machine that imports it and only the resulting concepts reach the database. The psychometric
words in the catalog were imported this way from the PsychoMannu project.