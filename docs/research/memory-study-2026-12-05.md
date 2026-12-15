# Memory study, 5 December 2026 (summary)

Input, never truth. This page keeps the findings the [memory design](../memory/design.md) and [ADR 26](../architecture/adr/0026-memory-sessions-use-native-tool-calling.md) rely on.

## Method

- **Models:** cheap ones on real APIs (Claude Haiku 5.5, Kimi K3.1 Pro at low effort, DeepSeek Flash), standing in for contestants. Then the cast's own models (Claude Opus and Fable, GPT Sol, Gemini Carbon, DeepSeek V4 Pro) for one session each.
- **Material:** two real matches, Werewolf `werewolf-a81a2e2c` and Hunger Games `six-1`, plus the first gathering.
- **Notebooks:** append-only edits folded into files, with the six notebook commands and archive tools.
- **Spend:** about $1.60 in all.

## Findings

**Tools**

| | Native tool calling | Loop of structured answers |
| --- | --- | --- |
| First call | All eleven cast models correct | – |
| Whole sessions | 18, 0 tool errors (Haiku, Opus, Fable, Sol, Carbon, Kimi, DeepSeek Flash and V4 Pro) | Haiku and Kimi fine, in fewer turns. DeepSeek Flash broke the format in 82 of 114 turns (its own tool markup as text; strict mode didn't reliably help). V4 Pro in 2 of 7. |
| Cost per session | Haiku about 0.3¢, DeepSeek about 0.5–1¢, Kimi about 4¢, Sol 5¢, Opus 9¢, Carbon 11¢, Fable 18¢ | similar |

**Notebooks**
- With only `pinned.md` (now `mind.md`) required, every model built the same shape: cross-game principles first and a section per game, plus a file per game or per match, and often a file on other players.
- Six spot-checked facts in the notes were all true.
- One session (Haiku, second run) finished without writing the always-loaded file. Hence the finish guard.
- After two matches the always-loaded file was 0.5–3.9k characters, growing about 270–1,250 per episode.
- Under a 1,500-character cap, each model trimmed its own file, moving detail into other files.

**In game prompts**
- Replayed decisions with and without the notes: no mention of past matches in 39 public lines. Nothing forbade it; the moments gave little to bring up. In social openings, models did talk from their notes.
- Notes sometimes changed play visibly. For example, with its notes, Haiku's villager voted the wolf 3 of 3 times; without them it abstained once and voted the real seer once.
- Cached models read the notes from cache.

**Social continuity**
- Notes alone bring back identity and promises, not the thread of a conversation. Models invent time passing when nothing in the notes says what happened.
- When the notes covered the games played since, they referred to them correctly.

**Caching**
- Gemini matches in `data/match.db`: 230 calls, 0 cache reads. Every game prompt changes at its end.
- But in multi-turn sessions Gemini did cache: Carbon read 5.6k, then 7.6k tokens in a native session, and Neon read 5k at the gathering.
- The gathering's draft chat code sent Claude no cache markers, and short caches expired between a member's turns.
