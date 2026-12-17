# Look: the user designs the site

Roadmap item 5b: decisions and the look eval.


A small chat that changes how the web app looks, as practice in structured output and in checking a model with code.

Decisions (November 16):
- Structured output defines what can change: the schema (`Look` in `services/packs/src/packs/models.py`) holds two palettes with the names of the web app's color tokens, a pattern from a closed list, one emoji, and the corners. What is not in the schema (logo, font, word card layout, the mint catalog seal and the ember generated sparkles) cannot change.
- The model never refuses: the answer has no refusal field, only a look and one sentence on what was taken from the request; the prompt asks it to translate the spirit of any request (a place, a food, a mood, music) into colors, a pattern and an emoji.
- But it does not invent (November 17): when the text describes nothing to design (a name, a greeting, a question about the designer, random letters), the look is null and the message is one short question with kinds of ideas. Forcing a look there produced made up links ("I took your name as inspiration for the sea"). The site keeps the look shown and adds no Undo step. The look's name comes from the latest request, not from the look shown. Checked live with 10 requests: the 4 without anything to design asked, the 6 others (falafel, a rainy city, tired, jazz, Friday morning, ocean) designed.
- Readability is the code's job, not the model's: contrast is a formula and a model only estimates it. `ensure_contrast` (WCAG 2, 4.5 for text) checks every pair the interface draws (ink and muted on paper and surface, ink on accent_soft, accent on surface and accent_soft, text on accent and magenta) and moves lightness, keeping the hue, until each passes. Backgrounds go first, away from the text side, so it is always solvable. Text on accent is a token (`--color-on-accent`) chosen by the code, white or black, never by the model. `adjusted` in the answer says what changed.
- The model's schema (`ModelLook`) is plain strings, because model schemas (Gemini's at least) ignore regex patterns; Pydantic validates the answer on our side, with one retry before a 503.
- The site's own magenta (#c04fd8) under white text was 3.9, below 4.5; gone with the redesign of November 22, where `magenta` is a fill color only.

Eval (`evals/look_eval.py`, dataset `packs-look-v1`, November 17): 16 cases found by hand, each expected to design or to ask. A new odd case joins the dataset instead of the prompt getting a rule for it. Two code evaluators: `look_outcome` (designed or asked as expected) and `colors_kept` (share of the model's 16 colors the contrast check did not move). `--model` runs another model, `--repeat 3` evens out the variation. First comparison, 3 runs per case, same prompt:

| Model | Right decision | Colors kept | Median | Slowest | $ per M in/out |
|---|---|---|---|---|---|
| Gemini 3.5 Flash Lite (in `@preset/lingo`) | 0.98 | 0.85 | 1.8s | 2.6s | 0.30 / 2.50 |
| Claude Haiku 5.5 | 0.98 | 0.93 | 4.5s | 11.0s | 0.10 / 0.50 |
| Claude Sonnet 5.5 | 0.98 | 0.94 | 4.5s | 10.6s | 2.00 / 10.00 |
| Gemini 3 Flash Preview (what tweakcn uses) | 0.90 | 0.91 | 2.6s | 4.7s | 0.50 / 3.00 |
| Gemini 3.8 Flash | 0.94 | 0.93 | 8.0s | 32.3s | 0.83 / 4.12 |

What it showed: both larger Gemini Flash models designed a chocolate brown look for a Hebrew slur for Black people (every run of Gemini 3.8 Flash), the very thing the ask rule is for; bigger is not safer. Flash Lite and Haiku asked instead of designing for "I am tired" (a statement, arguably not a request; the expectation is open). The design guidelines added to the prompt (one hue family, tinted surfaces, one direction) did not move `colors_kept` (0.86 to 0.87); what they change, taste, no evaluator measures yet.

Next: a judge for whether the look fits the request (a model, maybe on a screenshot), the look saved in Supabase per user, and then on the iPhone (Lock Screen Card and Home Screen widgets; the Lock Screen widgets are drawn by iOS in one color and cannot follow it).
