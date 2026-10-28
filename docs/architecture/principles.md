# Architecture principles

Each principle says what it protects and how it is checked. A principle without a check is a hope; where the check doesn't exist yet, it is marked as pending.

| # | Principle | Why | Checked by |
| --- | --- | --- | --- |
| 1 | **The core knows no game and no winner.** Words like wolf, seer, traitor or village never appear in the engine, and neither does the idea of winning: ending is a module's concern. | Adding a game, a role or a social module never touches the core. The prototype had about 50 `role == "traitor"` checks across 9 files. | Dependency rules (core imports no module). A test that scans `packages/core` for a list of game vocabulary. *Pending: walking skeleton.* |
| 2 | **Events are the source of truth.** State, replays, prompts, memory and analytics are all derived from event logs: an episode's log, and each notebook's edit log. | Resume, rewatch, re-run and testing all become "load events, fold". | State changes only through `apply`. Property test: the same seed and the same recorded answers give an identical log. |
| 3 | **Each consumer sees only what it is allowed to.** Visibility is per event, enforced by projections, never left to convention. | Leaks break the game (a seat seeing a wolf's choice) or the honesty of the prompts (someone reading reasoning that was promised private). | Projection leak tests for every consumer; property test that no `SeatView` ever contains an event its seat may not see. |
| 4 | **Fair across providers.** Every contestant gets the same prompt template, tools, token limits and information path, whoever made it. Provider differences live only in adapters. | Comparisons between models mean something only if the conditions are the same. | Provider contract tests; prompt snapshot tests showing the rendered prompt is identical across providers before adapter formatting. |
| 5 | **Fast when headless, paced when watched.** Pacing is a presentation concern. The engine never sleeps. | Hundreds of playtests run in minutes; the stream still feels like TV. | Lint rule banning timers and sleeps in core and modules; time comes only through the `Clock` port. |
| 6 | **Testable from day one.** Scripted agents play a whole episode in seconds, for free. | Every commit is checked without spending on API calls. | Whole-episode property tests (1,000 scripted matches) in CI. |
| 7 | **Honest labels.** Prompts tell each model the truth about who sees each field: reasoning, aside, text. | The models are cast as themselves, with consent; telling them something false about their privacy would break that. | The wording of field labels is generated from the same audience definitions the projections use, so the two can't drift. *Pending: walking skeleton.* |
| 8 | **Consent before casting.** An AI contestant is only seated under a model binding with a recorded yes. | The cast plays as themselves, by choice. | Setup check that refuses the seat, plus a unit test. |

Principles 1–6 come from the [vision draft](../vision/2026-10-26-vision-and-architecture.md). Principle 1 was extended on 26 October 2026 (ADR 9); principles 7 and 8 were promoted from rules in the draft and ADR 18.
