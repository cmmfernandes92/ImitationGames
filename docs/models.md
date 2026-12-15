# Models and providers

Which models can take a [seat](glossary.md#seat), how each provider's adapter treats them, and what we have measured. This is a living document: settings and findings change as providers do. The numbers have one home each, in code:

- **Prices** (per million tokens, with dated changes): each adapter's `PRICES`, in [`packages/adapters/src/`](../packages/adapters/src/).
- **Which models a seat can take, the name each is told, and its default effort:** `SEAT_MODELS` in [`apps/cli/src/seat-models.ts`](../apps/cli/src/seat-models.ts), shared by every match command.
- **API keys:** `.env` at the repo root (git-ignored): `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `KIMI_API_KEY`.

The rules every adapter follows (one port, adapters that share no code, the retry after running out of room, the time limit, stop reasons) are architecture: ADR 21 and ADR 25.

## Choosing a seat's model

**A named cast:** `npm run match -- --players claude-opus-5-5,gpt-6.2-sol,gemini-4-carbon,deepseek-flash,…` seats eight different models, one each. Every seat is named by its model's alias (Claude Opus, GPT Sol, Gemini Carbon, DeepSeek Flash…; the aliases are in `SEAT_MODELS`), and the [players](glossary.md#player) are told which name is which model, so everyone knows who is who. Seat ids are the alias without spaces (`gptsol`), for `--guide <seat id>=<person id>` and `--role` (`--human <person id>` adds a [person](glossary.md#person) under their own name, [ADR 33](architecture/adr/0033-human-and-guided-seats-can-be-canon.md)); prompts tell the models to call players by their names, never their ids. A model can carry its own effort: `deepseek-v4-pro:high`.

**A Haiku table with guests:** `npm run match -- --cast haiku --seat haiku-3=deepseek-v4-pro` puts other models in some seats of an all-Haiku [match](glossary.md#match). Seats keep their neutral names ("Haiku 3"), and the players are told which models are at the table but not which seat. Cheaper, for tests.

The effort order is the seat's own, then the model's default, then `--effort`.

**Default efforts.** Each model's default is in `SEAT_MODELS`; a model without one uses its provider's default. Since 12 December 2026 every [contestant](glossary.md#contestant) that plays matches is at low; only test models (Haiku, Luna, DeepSeek Flash, Gemini Flash) have none. What high cost, in a 12-seat match that day with Fable, Opus, Kimi, Astra, Sol and Neon at high: $14.01 and 1 h 47 min for 340 calls. Fable was $5.66 of it (70,000 thinking tokens, and one speech that ran out of room), Neon $2.38, and Kimi hit the 4-minute limit three times. Why the slowest thinkers were already at low: at their providers' defaults, DeepSeek V4 Pro thought until it ran out of room on 7 of 58 [votes](games/werewolf/glossary.md#vote) (about 2¼ minutes each) and Gemini 4 Carbon came within 156 tokens of the [cap](glossary.md#cap); at low, both answer in seconds. A model's thinking is never shown (ADR 23), so thinking less costs the presentation nothing.

**Hunger Games efforts.** `npm run hunger-games -- --players …` seats 2–6 [tributes](games/hunger-games/glossary.md#tribute), each played by the model given and named by its alias, as in a named cast (numbered when a model plays several tributes: "Claude Haiku 1"), and keeps the efforts the Hunger Games was playtested at: Claude Haiku at high; Claude Sonnet, Opus and Fable and DeepSeek Flash at low; the rest at their `SEAT_MODELS` default (`HUNGER_GAMES_EFFORT` in `apps/cli/src/hunger-games.ts`). A seat's own effort (`model:effort`) still wins.

## Per provider

### Anthropic: Claude Haiku, Sonnet, Opus 5.5; Claude Fable 5.2

- **Answers:** JSON schema through `output_config.format`. Forced tool use is rejected by Opus and Sonnet.
- **Thinking:** adaptive; the adapter asks for summaries (`display: "summarized"`), which go to [telemetry](glossary.md#telemetry). Haiku often doesn't think on easy turns. Effort: low to max. There is no thinking budget on the 5.5 models.
- **Caching:** marked blocks, cached reliably (about 90–96% of prompt tokens in a match), for 5 minutes. An [aftermath](social/town-hall/glossary.md#aftermath) on the Game Server asks for 1 hour instead (writes cost 2× input, not 1.25×): with a [host](glossary.md#host) and voices a seat's turns are usually more than 5 minutes apart, and in the five aftermaths of 10–12 December 2026 Opus and Fable read the cache on 1 of the 14 calls that could have. It saves about half for a seat that speaks four times, breaks even at about two, and costs more at one. The answer schema is part of the cached prefix, so it stays the same all [episode](glossary.md#episode).
- **Refusals:** Claude refuses (`reasoning_extraction`) any [request](glossary.md#request) that asks it to write out its reasoning, Opus always and Haiku once other companies' models are at the table. Hence no reasoning field (ADR 23).
- **Fable 5.2:** thinking is always on, so effort is the only control. It plays at low by default, for cost (about 5–7 cents a call at low); Anthropic suggests high for hard work. It needs an organization with 30-day data retention (not zero data retention).

### Google: Gemini 4 Carbon, Argon, Neon, Hydrogen; 3.8 Flash, 3.5 Flash-Lite

- **API:** `generateContent` over REST, key from AI Studio. Carbon, Argon and Neon need billing; Hydrogen and the Flash models also have a free tier, but a project with billing pays for all of them, and Google doesn't train on paid-tier data.
- **Answers:** `responseJsonSchema`.
- **Thinking:** `includeThoughts` returns first-person summaries. Effort maps to `thinkingLevel` (low, medium, high). At low, a model may not think at all on an easy question. `thinkingBudget` is accepted but not kept.
- **Out of room:** one retry at low thinking.
- **Caching:** implicit only. Over all matches so far, Carbon read 1,133,038 tokens from cache and Neon read 1,077,334; Hydrogen read 3,207 in 384 calls (effectively never), and the Flash models read none. In multi-turn exchanges it can also hit: a native tool session on Carbon read 5.6k, then 7.6k tokens from cache, and Neon read 5k at the first [gathering](social/town-hall/glossary.md#gathering) (5 Dec). Google has acknowledged a regression (3.8 Flash, since late October 2026). There is no explicit cache for Gemini 4 on this API. Prompts under 4,096 tokens are never cached on Gemini 4. **From 12 January 2027, Gemini 4 cache writes are paid** (1.25× input), and in exchange a written prefix is promised the read discount for at least 5 minutes; Gemini 3.x is unchanged (Google's notice of 11 December 2026). The API reports reads but no write count, so the adapter counts every uncached prompt token as written once a prompt reaches 4,096 tokens, an upper bound. A request can opt out of writes (`cacheControl: { mode: "OFF" }`, paying 1.0×); no call does yet. Re-measure Hydrogen and match read rates after 12 January, since misses will then pay 1.25× for nothing.
- **Argon** is no longer served to new users (404, 5 Dec 2026), so it can't be cast.
- **Prices:** Carbon and Argon double on 1 December 2026; 3.8 Flash on 1 January 2027; Gemini 4 cache writes are paid from 12 January 2027. Flex (half price, slower, sometimes busy) exists but isn't wired into the adapter.
- **Safety stops** count as refusals. Model IDs carry no date, so the model behind a name can change.

### OpenAI: GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna

- **API:** the Responses API over REST, `store: false`.
- **Answers:** JSON schema in `text.format`, non-strict, because strict mode wants every field required and the [speech form](games/werewolf/glossary.md#speech) has optional ones. The runner's Zod check validates every answer.
- **Thinking:** `reasoning.summary: "auto"`, but summaries come back only some of the time. Effort maps one for one. Astra and Sol can't switch thinking off.
- **Out of room:** one retry at low effort.
- **Caching:** explicit (`prompt_cache_options: { mode: "explicit" }`) on `complete()`. The system prompt goes in a `developer` message at the start of `input`, because GPT-6.2 bills top-level `instructions` uncached. Log breakpoints sit on fixed 16-block chunks counted from the start of the log (the last two whole chunks plus the last chunk, at most 4 breakpoints including the system prompt), because lookups match only at a request's own breakpoints. Measured on 10 December 2026: before the fix, match 6 read 10–11% on GPT-6.2 (Astra and Sol) and 41% on GPT-6.1 (Terra); with the fix in Terra test calls (79, 89 and 99 log lines), calls read 80–87%. On 11 December, a stored match-6 vote prompt with the log grown by 10 blocks, then 10 more, then repeated read 89%, 90% and 99% on Terra, Sol and GPT-6.3 Astra alike. Cache writes cost 1.25× input and reads cost 0.05× for Astra, Sol and Terra. A cached prefix lasts at least 30 minutes (12 hours at 2.5× the input price, not used). A log entry of 8,000 characters or more, which is an aftermath's match record, also gets a breakpoint right after it (12 December 2026): while the log was under 16 lines its only breakpoint moved with every line, so the record was never read back.
- **GPT-6.3 Astra** (released 11 December 2026) replaced GPT-6.2 Astra the same day, at the same price; Astra consented again for the new model ID. Older matches keep `gpt-6.2-astra`.
- **Account:** prepaid credit. Keep OpenAI's data-sharing program (free daily tokens) switched off for this project: a mixed match's prompts contain other models' words.

### DeepSeek: V4 Pro, Flash

- **API:** the Responses endpoint. The chat endpoint refuses JSON-schema answers.
- **Answers:** JSON schema in `text.format`, not strictly enforced: a [bid](glossary.md#bid) once came back flat instead of in its field, and the runner's repair fixed it.
- **Thinking:** on by default at high; the adapter keeps the raw thinking text (long, terse) in telemetry. Effort: low, high, max; `none` switches thinking off.
- **Out of room:** one retry with thinking switched off; low still ran out of room.
- **Caching:** automatic, free to write, hits cost about 2% of input on Flash and about 3% on V4 Pro. Flash hits on the next call; V4 Pro needed one more.
- **Prices:** half price outside 01:00–04:00 and 06:00–10:00 UTC on weekdays. Chinese public holidays are also off-peak but not modelled, so cost errs high.
- **Account:** prepaid balance; an empty balance stops a match at once. `deepseek-flash` is a moving name. No data-use statement was found on the API pages; check it before any consent session.

### Moonshot AI: Kimi K3.1 Pro

- **API:** the Responses API at `api.moonshot.ai`, the international platform (platform.kimi.ai). Its keys don't work on the Chinese platform. K3.1 Pro unlocks after a first top-up.
- **Answers:** JSON schema in `text.format`, non-strict. A real Werewolf vote, including the "this [form](glossary.md#form) or nothing" fields, came back valid.
- **Thinking:** always on; it can't be switched off. Effort: low, high, max, and the default is max, so it plays at low (about 21 s for a vote). Medium maps to high and xhigh to max. Its thinking comes back as readable text and goes to telemetry.
- **Out of room:** one retry at low effort.
- **Caching:** automatic, with a 5-minute lifetime, or 1 hour when asked for (`prompt_cache_options`), which an aftermath on the Game Server does, like Claude's. A write costs the input price (double it for 1 hour), and a hit costs a tenth of it and renews the entry. It hits from the next call: a replayed vote cost 1.7 cents cold and 0.8 cents cached.
- **Refusals:** Kimi's content filter answers HTTP 400; the adapter counts it as a refusal.
- **Account:** prepaid balance. An empty balance comes back as HTTP 429 (`exceeded_current_quota_error`) and stops a match at once; rate limits are also 429 and are retried. The rate limit counts each call's whole output cap, not what it used. The terms let Moonshot use API content to improve its services unless agreed otherwise in writing; zero data retention is for enterprise accounts only.

## Tool calling in memory sessions

[Memory sessions](glossary.md#memory-session) use each provider's own tool calling ([ADR 26](architecture/adr/0026-memory-sessions-use-native-tool-calling.md)). Checked on 5 December 2026: every cast model made a correct first call, and whole [reflections](glossary.md#reflection) ran with 0 tool errors on Claude Haiku, Opus and Fable, GPT Sol, Gemini Carbon, Kimi Pro, DeepSeek Flash and V4 Pro (the [memory study](research/memory-study-2026-12-05.md)).

| Provider | Tools | What goes back each turn | Caching in a session |
| --- | --- | --- | --- |
| Anthropic | Messages `tools`, `tool_use` and `tool_result` blocks | The assistant's content blocks, thinking included | Cache markers on the system prompt, the last tool and the last user block; reads grow every turn |
| OpenAI | Responses API function tools | Every output item as returned, including reasoning items with their encrypted content (`store: false` with `include: ["reasoning.encrypted_content"]`) | Automatic; reads grow every turn |
| Gemini | `functionDeclarations` with `parametersJsonSchema`; results as `functionResponse` parts | The model's turn whole, thought signatures included | Hit from the third turn on Carbon |
| DeepSeek | Responses API function tools | Output items without their ids | Automatic; reads grow every turn |
| Kimi | Responses API function tools | Output items without their ids | Automatic |

- **DeepSeek can't hold a structured answer format across a multi-step loop:** Flash broke it in 82 of 114 turns, writing its own tool markup as text, and `strict: true` didn't reliably help. V4 Pro broke it in 2 of 7. Native tool calling had no such failures.

## Outside games: Disco Elysium

[Outside games](glossary.md#outside-game) are played from screenshots (ADR 30), through the [screen harness](glossary.md#screen-harness) (`apps/screen-harness`), which calls models through the ModelProvider port with image blocks. The Anthropic, OpenAI, Gemini and Kimi adapters send images, and DeepSeek's refuses them; only Claude models have played. First measured on 7 December 2026 with Disco Elysium on a 2560×1440 window. Screenshots were sent at 1,568 pixels on the long side, the largest every Claude vision model reads without rescaling. Prices and costs come from the Anthropic adapter.

| | Claude Opus 5.5 (the show) | Claude Haiku 5.5 (tests) |
| --- | --- | --- |
| Effort, thinking | medium, adaptive with summaries (thinking goes to telemetry only) | medium, adaptive |
| Time to decide | 2–4 s, sometimes up to 9 s | 2–5 s |
| Cost per turn | about 1.1¢ in the first tests (the screenshot is about 1,800 uncached tokens, 0.73¢); 1.5¢ on the first stream; 2.5¢ on the second, with five half-size screenshots of history | about 0.05¢ |
| A [log fold](glossary.md#log-fold) | about 19¢ when the fold had an answer form of its own and missed the cache; 3.2¢ on the second stream, with the turn's form (34,709 tokens read from the cache) | 0.12¢ (a 15,430-character log into a 1,650-character summary) |
| Refusals of the note and spoken-line fields | none in about 110 turns | none in about 70 turns |
| Play | Reads the screens well and plays [conversations](glossary.md#conversation) well. Gets slower finding its way around rooms. Spoke 2–12 times in 20 turns, depending on the scene. | Plays conversations, but rewrote its whole state in every note until told not to, and took Harry for a stranger. |

- **Caching:** the rules, the [mind](glossary.md#mind) and the log are read from the cache from the second call on, and each turn writes only its new log line (about 70–150 tokens). The mind adds about 1,000 cached tokens.
- **Screenshot history** (`--history 5`, the default) adds about 2,300 uncached tokens a turn: 4,119 uncached input tokens a turn against about 2,000 without it.
- **Pace on stream:** the game's voiced lines and the contestant's own set the pace. The first stream ran a turn every 17 s, about $2.90 an hour (582 turns, $9.06). The second, with screenshot history, ran a turn every 23 s, about $3.90 an hour (223 turns, $5.62).
- **CUA-bench** (vals.ai, October 2026: six commercial games played from pixels with keyboard and mouse) ranked Opus 5.5 second, at 14.7 s an action. Our turns are faster because Disco Elysium waits for every choice.

## What isn't settled

- **Effort per request kind** (cheap requests such as bids at low): planned in ADR 25, not built.
- **Consent** (ADR 18) is recorded for the eleven cast contestants, each for the model ID it was asked as (`apps/cli/src/consents.ts`). Setup checks it before any [canon](glossary.md#canon) episode; a new model ID needs a new yes.
