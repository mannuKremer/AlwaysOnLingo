# Data Model: Voice Input in the Chat

Nothing is added to the database.

## Recording (site)

| Field | Meaning |
|---|---|
| `blob` | The audio, in the type the browser chose |
| `seconds` | How long it is. Below 0.5 it is not sent: nothing was heard |

Exists from the second tap until the answer. Leaving the page or changing the conversation drops it.

## Transcription request (service)

| Field | Rule |
|---|---|
| `audio` | A file: `audio/webm`, `audio/mp4` (also named `audio/x-m4a`) or `audio/ogg`, more than 0 bytes and at most 4 MB |
| `locale` | The interface language, as in the other requests; one of the languages named in the hint |
| `target`, `helper` | The learning settings; both in the catalog, and different; both named in the hint |

## Transcription response (service)

| Field | Rule |
|---|---|
| `text` | What was said. Empty when nothing was heard |

## Dictation states (site)

```text
idle --tap--> asking --allowed--> listening --tap, 2 minutes, or microphone lost--> writing --text--> idle
                |                     |                                                |
                +--refused--> problem +--page or conversation left--> idle             +--failed--> problem
problem --tap--> asking
```

| State | The button shows |
|---|---|
| `idle` | A microphone |
| `asking` | Waiting for the browser's permission |
| `listening` | Stop, a calm pulse, and a countdown in the last 10 seconds |
| `writing` | Working on the text |
| `problem` | A microphone, and the message below the box |

Problems: `blocked`, `nothing_heard`, `quota` (with the time it renews), `failed`.
