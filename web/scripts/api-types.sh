#!/bin/sh
# Regenerates the TypeScript types of the packs service from its OpenAPI schema.
# Run after changing the Pydantic models in services/packs: npm run api:types
set -e
cd "$(dirname "$0")/.."
(cd ../services/packs && uv run --quiet python -c "import json; from packs.main import app; print(json.dumps(app.openapi(), indent=2))") > src/app/api/openapi.json
npx openapi-typescript src/app/api/openapi.json -o src/app/api/schema.ts
npx prettier --write src/app/api/schema.ts > /dev/null
