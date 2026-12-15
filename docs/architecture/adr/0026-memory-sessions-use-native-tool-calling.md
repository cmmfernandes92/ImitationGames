# 26. Memory sessions use native tool calling

Date: 2026-12-05

## Status

Accepted

Amends [ADR 6](0006-every-model-call-is-rendered-fresh.md), [ADR 21](0021-model-port-prompt-kits-and-structured-answers.md), [ADR 23](0023-no-reasoning-field-thinking-stays-in-the-logs.md) and [ADR 25](0025-model-effort-and-failed-calls.md), for [memory sessions](../../glossary.md#memory-session) only.

## Context

ADR 21 gives every model call one structured answer. A [reflection](../../glossary.md#reflection) is many steps: the [contestant](../../glossary.md#contestant) reads its record, then edits its [notebook](../../glossary.md#notebook), and each step depends on what the last one returned.

A memory study (5 December 2026) compared two ways of doing this, with the same tools and prompt.
- **A loop of structured answers:** each turn is one ADR 21 answer listing tool calls; the system runs them and renders the prompt again.
- **Each provider's own tool calling.**

Results:
- **Native tool calling:**
  - All eleven cast contestants made a correct first call.
  - 18 whole reflections had 0 tool errors: Claude Haiku, Opus and Fable; GPT Sol; Gemini Carbon; Kimi Pro; DeepSeek Flash and V4 Pro.
- **The structured loop:** DeepSeek couldn't hold the answer format. Flash broke it in 82 of 114 turns, writing its own tool markup as text, and strict mode didn't reliably help. V4 Pro broke it in 2 of 7.
- Summary: [docs/research/memory-study-2026-12-05.md](../../research/memory-study-2026-12-05.md).

## Decision

- **Memory sessions use each provider's native tool calling,** through a second model port: a tool session that takes tool results and returns the next turn. [Episodes](../../glossary.md#episode) keep ADR 21's one structured answer per call.
- **The tools are the same for every model** (principle 4). The tools are:
  - the archive tools;
  - the notebook commands;
  - `finish`.

  Their names, descriptions and JSON Schemas, and the code that runs them, live in the application ring. Adapters only translate them to their provider's wire format.
- **Each adapter implements its own session and shares no code with another adapter** (ADR 21's rule stands).
- **Each turn sends the whole session so far.** What the provider returned in earlier turns goes back as the provider requires: Anthropic content blocks, Responses API output items (with OpenAI's encrypted reasoning under `store: false`), Gemini model turns with their thought signatures.
- **Amendments, for memory sessions only:**
  - **ADR 6:** each turn is still sent whole, but a session is an exchange, not a fresh rendering of an [event log](../../glossary.md#event-log).
  - **ADR 21:** there is a second port, used only by memory sessions.
  - **ADR 23:** inside one memory session, the provider's own earlier output, including its thinking, is passed back because the provider requires it. It never enters a notebook, the [archive](../../glossary.md#archive), a game prompt or any wording, and prompts still never mention thinking.
  - **ADR 25:** the adapter's retry after running out of room ("fill in the [form](../../glossary.md#form)") doesn't apply to tool sessions. A turn that runs out of room ends the session as failed, and a later run retries it. Time limits and the shared stop reasons still apply.

## Consequences

- Each adapter gains a tool session, written and tested on its own, against recorded fixtures.
- A session's turns go to [telemetry](../../glossary.md#telemetry) under a session id, since memory sessions have no episode, [request](../../glossary.md#request) or [seat](../../glossary.md#seat).
- Prompt caching is checked per provider before real use: Anthropic needs cache markers; the others cache automatically.
- If a provider changes how its tools or thinking pass-back work, only that adapter changes.
