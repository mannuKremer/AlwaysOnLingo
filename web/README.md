# AlwaysOnLingo web

The web app: a chat where you describe a situation and get the words that matter for it, as cards.
It is also the workbench for the agentic work (workflows, LangGraph, several agents). See `CLAUDE.md`,
Roadmap, section 5, for the decisions behind it.

Angular (standalone components, signals), Tailwind with Angular CDK, `@angular/localize`.

## Run it

1. Start the packs service on port 8001: from `services/packs`, `uv run python run.py`.
2. From `web`: `npm ci`, then `npm start`, and open http://localhost:4200.

`ng serve` proxies `/api` to port 8001 (`proxy.conf.json`), so there is no CORS and no secret in the browser.
The languages and the default track come from the published catalog on the CDN, like the iPhone app.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End to end tests (Playwright) against `ng serve`, with the service and the CDN replaced by fixtures |
| `npm run lint`, `npm run format` | ESLint and Prettier (single quotes) |
| `npm run api:types` | Regenerates `src/app/api/schema.ts` from the service's OpenAPI. Run it after changing the Pydantic models; CI fails when it is out of date |
| `npm run i18n:extract` | Writes every interface text to `src/locale/messages.json` |

## Translations

Every interface text is marked (`i18n` in templates, `$localize` in code) with a stable id. English is built in.
To add a language, copy `src/locale/messages.json` to `public/i18n/<locale>.json`, translate the values and add
`"direction": "rtl"` or `"ltr"`. `src/i18n.ts` loads it before the app starts; changing the language reloads the page.
