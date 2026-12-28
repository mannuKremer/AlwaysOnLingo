# Contract: Memory

All routes need a signed in user (401 without a token, 403 for the iPhone's shared key), are free, and
touch only the caller's rows. An id that is not the caller's is 404. The shapes are Pydantic models in the
service; the site's types are generated from them.

## `GET /memory`

```json
{
  "available": true,
  "enabled": true,
  "known_words": [{ "id": "…", "target": "ru", "word": "кофе", "created_at": "…" }],
  "facts": [{ "id": "…", "text": "Works in a restaurant", "updated_at": "…" }]
}
```

Newest first. `facts` appears in stage 2. `enabled` is the user's switch. `available` is false while memory
is off for everybody (`MEMORY_ENABLED`): the chat does not use it, and the site need not show it.

Every route works also when memory is off, for the user or for everybody, so what was remembered can always
be seen and deleted.

## `PATCH /memory`

`{ "enabled": false }` returns the same shape as `GET`.

## Deleting

| Route | Answer |
|---|---|
| `DELETE /memory/known-words/{id}` | 204, or 404 |
| `DELETE /memory/facts/{id}` (stage 2) | 204, or 404 |
| `DELETE /memory` | 204, also when there was nothing |

## What a chat turn adds

The final state event (`ChatRunState`) gets one field:

```json
"remembered": {
  "known_words": [{ "id": "…", "target": "ru", "word": "кофе", "created_at": "…" }],
  "facts": [{ "id": "…", "text": "Works in a restaurant", "updated_at": "…", "previous": null }],
  "forgotten": [],
  "notice": null
}
```

- `null` when nothing was remembered, forgotten or refused.
- `previous` is the text a fact had before it was replaced. Undo of a replaced fact deletes it; it does not
  bring the old text back, and the line shows both, so the user can say it again.
- `forgotten`: words and facts that this message removed, as text.
- `notice` (stage 2): `full` (50 facts already) or `not_kept` (something the site never remembers). The site
  words it in the interface language.
- `GET /conversations/:id` does not have it.
