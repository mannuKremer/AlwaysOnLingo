# Contract: POST /transcriptions

Turns one recording into text. Nothing is saved.

**Request**: `multipart/form-data`, with the caller's `Authorization: Bearer <token>` as in every route.

| Part | Type | Required |
|---|---|---|
| `audio` | file | yes |
| `locale` | text, 2 to 5 characters | no, `en` |
| `target` | text, 2 to 3 characters | yes |
| `helper` | text, 2 to 3 characters | yes |

**Answers**

| Status | When | Counted in the quota |
|---|---|---|
| 200 `{"text": "..."}` | The text of the recording | yes, one request |
| 200 `{"text": ""}` | Nothing was heard | no |
| 401, 403 | Not signed in, not invited | no |
| 413 | Larger than 4 MB | no |
| 415 | Not a type of audio we take | no |
| 422 | No file, an empty file, or an unknown language | no |
| 429 with `Retry-After` | The daily limit is reached | no |
| 503 `ModelFailure` | The model is busy, too slow or failed (`problem` says which) | no |

The response is a Pydantic model, `TranscriptionResponse`, and the site's types are generated from it.
