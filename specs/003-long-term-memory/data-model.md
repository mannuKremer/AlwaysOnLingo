# Data Model: Long Term Memory in the Chat

Schema `memory`: closed to `anon` and `authenticated`, not exposed by the Data API, reached only by the
service as `packs_chat`. `owner` is the caller id, `user:<uuid>`, as in `chat` and `lists`. No table has a
link to a conversation: a memory outlives it.

## `memory.settings` (stage 1)

| Column | Rule |
|---|---|
| `owner` | Primary key |
| `enabled` | Not null. No row means on |
| `updated_at` | Set on every change |

## `memory.known_words` (stage 1)

| Column | Rule |
|---|---|
| `id` | uuid, primary key: what the site uses to delete it, so no word is ever in an address |
| `owner` | Not null |
| `target` | Language code, 2 to 3 characters |
| `word` | As the user sees it, 1 to 100 characters |
| `word_key` | Trimmed and case folded, as `_key` in `chat.py`; unique with `owner` and `target` |
| `created_at` | When it was remembered |

Saying it again changes nothing.

## `memory.facts` (stage 2)

| Column | Rule |
|---|---|
| `id` | uuid, primary key |
| `owner` | Not null, indexed |
| `text` | One short sentence in the interface language of that moment, 1 to 200 characters |
| `created_at`, `updated_at` | A replaced fact keeps its id and gets a new `updated_at` |

At most 50 for an owner. The service counts and adds in one transaction that locks the owner, so two tabs
cannot pass the limit.

## In a turn (never saved)

| Name | Where | Meaning |
|---|---|---|
| `remembered_words` | `ChatContext` | All the known words of this owner and target. Empty when memory is off |
| `facts` | `ChatContext` | All the facts, stage 2 |
| `not_known` | the model's answer | Known words that may come back |
| `remembered` | `ChatRunState` | What this turn saved, with ids for Undo |

## What each action does

| Action | In the conversation | In memory |
|---|---|---|
| "I know X" | X leaves the list and stays out | X is added, if memory is on |
| "I forgot X", "add X" | X may return | X is deleted |
| Undo, or Delete in Site settings | X stays out of the conversation where it was said | X is deleted |
| Delete the conversation | Everything goes | Nothing changes |
| Turn memory off | As before this feature | Kept, not read and not added to; can still be deleted |
| Delete everything | Nothing changes | Words and facts are deleted; the switch stays as it was |
