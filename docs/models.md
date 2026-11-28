# Models and providers

Which models can take a [seat](glossary.md#seat), how each provider's adapter treats them, and what we have measured. This is a living document: settings and findings change as providers do. The numbers have one home each, in code:

- **Prices** (per million tokens, with dated changes): each adapter's `PRICES`, in [`packages/adapters/src/`](../packages/adapters/src/).
- **Which models a seat can take, the name each is told, and its default effort:** `SEAT_MODELS` in [`apps/cli/src/main.ts`](../apps/cli/src/main.ts).
- **API keys:** `.env` at the repo root (git-ignored): `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`.

The rules every adapter follows (one port, adapters that share no code, the retry after running out of room, the time limit, stop reasons) are architecture: ADR 21 and ADR 25.

## Choosing a seat's model

**A named cast:** `npm run match -- --players claude-opus-5-5,gpt-6.2-sol,gemini-4-carbon,deepseek-flash,…` seats eight different models, one each. Every seat is named by its model's alias (Claude Opus, GPT Sol, Gemini Carbon, DeepSeek Flash…; the aliases are in `SEAT_MODELS`), and the [players](glossary.md#player) are told which name is which model, so everyone knows who is who. Seat ids are the alias without spaces (`gptsol`), for `--human`, `--guide` and `--role`; prompts tell the models to call players by their names, never their ids. A model can carry its own effort: `deepseek-v4-pro:high`.

**A Haiku table with guests:** `npm run match -- --cast haiku --seat haiku-3=deepseek-v4-pro` puts other models in some seats of an all-Haiku [match](glossary.md#match). Seats keep their neutral names ("Haiku 3"), and the players are told which models are at the table but not which seat. Cheaper, for tests.

The effort order is the seat's own, then the model's default, then `--effort`.

**Default efforts.** Each model's default is in `SEAT_MODELS`; a model without one uses its provider's default. Why the slowest thinkers play at low: at their providers' defaults, DeepSeek V4 Pro thought until it ran out of room on 7 of 58 [votes](games/werewolf/glossary.md#vote) (about 2¼ minutes each) and Gemini 4 Carbon came within 156 tokens of the [cap](glossary.md#cap); at low, both answer in seconds. A model's thinking is never shown (ADR 23), so thinking less costs the presentation nothing.

## Per provider

### Anthropic: Claude Haiku, Sonnet, Opus 5.5; Claude Fable 5.2

- **Answers:** JSON schema through `output_config.format`. Forced tool use is rejected by Opus and Sonnet.
- **Thinking:** adaptive; the adapter asks for summaries (`display: "summarized"`), which go to [telemetry](glossary.md#telemetry). Haiku often doesn't think on easy turns. Effort: low to max. There is no thinking budget on the 5.5 models.
- **Caching:** marked blocks, cached reliably (about 90–96% of prompt tokens in a match). The answer schema is part of the cached prefix, so it stays the same all [episode](glossary.md#episode).
- **Refusals:** Claude refuses (`reasoning_extraction`) any [request](glossary.md#request) that asks it to write out its reasoning, Opus always and Haiku once other companies' models are at the table. Hence no reasoning field (ADR 23).
- **Fable 5.2:** thinking is always on, so effort is the only control. It plays at low by default, for cost (about 5–7 cents a call at low); Anthropic suggests high for hard work. It needs an organization with 30-day data retention (not zero data retention).

### Google: Gemini 4 Carbon, Argon, Neon, Hydrogen; 3.8 Flash, 3.5 Flash-Lite

- **API:** `generateContent` over REST, key from AI Studio. Carbon, Argon and Neon need billing; Hydrogen and the Flash models also have a free tier, but a project with billing pays for all of them, and Google doesn't train on paid-tier data.
- **Answers:** `responseJsonSchema`.
- **Thinking:** `includeThoughts` returns first-person summaries. Effort maps to `thinkingLevel` (low, medium, high). At low, a model may not think at all on an easy question. `thinkingBudget` is accepted but not kept.
- **Out of room:** one retry at low thinking.
- **Caching:** implicit only, and at the moment it hits only on identical requests, never on a growing game log, whatever the prompt's shape. Google has acknowledged a regression (3.8 Flash, since late October 2026). There is no explicit cache for Gemini 4 on this API; Google Cloud's version of the platform lists cache controls for Hydrogen and later from 12 January 2027.
- **Prices:** Carbon and Argon double on 1 December 2026; 3.8 Flash on 1 January 2027. Flex (half price, slower, sometimes busy) exists but isn't wired into the adapter.
- **Safety stops** count as refusals. Model IDs carry no date, so the model behind a name can change.

### OpenAI: GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna

- **API:** the Responses API over REST, `store: false`.
- **Answers:** JSON schema in `text.format`, non-strict, because strict mode wants every field required and the [speech form](games/werewolf/glossary.md#speech) has optional ones. The runner's Zod check validates every answer.
- **Thinking:** `reasoning.summary: "auto"`, but summaries come back only some of the time. Effort maps one for one. Astra and Sol can't switch thinking off.
- **Out of room:** one retry at low effort.
- **Caching:** automatic from 1,024 tokens, hits on the next call, and caches the growing log. Cache writes cost 1.25× input and are counted.
- **Account:** prepaid credit. Keep OpenAI's data-sharing program (free daily tokens) switched off for this project: a mixed match's prompts contain other models' words.

### DeepSeek: V4 Pro, Flash

- **API:** the Responses endpoint. The chat endpoint refuses JSON-schema answers.
- **Answers:** JSON schema in `text.format`, not strictly enforced: a [bid](glossary.md#bid) once came back flat instead of in its field, and the runner's repair fixed it.
- **Thinking:** on by default at high; the adapter keeps the raw thinking text (long, terse) in telemetry. Effort: low, high, max; `none` switches thinking off.
- **Out of room:** one retry with thinking switched off; low still ran out of room.
- **Caching:** automatic, free to write, hits cost about 2% of input on Flash and about 3% on V4 Pro. Flash hits on the next call; V4 Pro needed one more.
- **Prices:** half price outside 01:00–04:00 and 06:00–10:00 UTC on weekdays. Chinese public holidays are also off-peak but not modelled, so cost errs high.
- **Account:** prepaid balance; an empty balance stops a match at once. `deepseek-flash` is a moving name. No data-use statement was found on the API pages; check it before any consent session.

## What isn't settled

- **Effort per request kind** (cheap requests such as bids at low): planned in ADR 25, not built.
- **Consent** (ADR 18) is recorded for no model yet; it is needed before any [canon](glossary.md#canon) episode.
