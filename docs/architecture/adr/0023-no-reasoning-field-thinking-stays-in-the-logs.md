# 23. No reasoning field; a model's thinking stays in the logs; a confessional is a request of its own

Date: 2026-11-24

## Status

Accepted

Amended by [ADR 26](0026-memory-sessions-use-native-tool-calling.md), for [memory sessions](../../glossary.md#memory-session), and [ADR 30](0030-outside-games-are-played-from-the-screen-through-a-harness.md), for [outside games](../../glossary.md#outside-game)

It amends two decisions:

- ADR 8: an AI [seat](../../glossary.md#seat)'s [form](../../glossary.md#form) has no reasoning field.
- ADR 7: an AI seat carries no private reasoning between turns; its thinking is read only by developers and analysts.

## Context

ADR 8 makes every [action](../../glossary.md#action) a form with up to three kinds of text, one of them **reasoning**: free text the model writes into its answer, seen by that seat in later turns and by developers and analysts (ADR 7). Claude refuses to fill it. The stop reason is `refusal`, category `reasoning_extraction`; the explanation names "reverse engineering or duplicating model outputs". Opus refused every game [request](../../glossary.md#request) with such a field, whatever it was called or whoever it was said to be for. Haiku refused most of them once the [cast note](../../glossary.md#cast-note) named other companies' models. With no field, both answered every time.

The providers' own rendering of a model's thinking (Anthropic and Gemini summaries, OpenAI summaries returned only some of the time, DeepSeek's raw text) is uneven, often long, and often about the answer format. It isn't fit to put in front of an audience.

## Decision

- **Answers carry no reasoning field,** and no prompt mentions reasoning or thinking.
- **A model's own thinking is never used in the game.** It may be kept in the logs.
- **A seat's private word to the audience is a [confessional](../../glossary.md#confessional):** a request of its own, answered with an ordinary form of one free-text field. When a seat may give one is the game's to decide.
- **Text that others read never talks about the answer format.** Every prompt tells the model not to mention JSON, schemas, fields or the form in anything other [players](../../glossary.md#player) or the audience will see.
- **Thinking goes to [telemetry](../../glossary.md#telemetry), never to the [event log](../../glossary.md#event-log).** The adapter returns the provider's thinking text; the [agent](../../glossary.md#agent) stores it on the model call (ADR 5's telemetry stream). It never becomes an [event](../../glossary.md#event), so no [projection](../../glossary.md#projection), seat or screen can show it.
- **A confessional is seen by that seat and the spectator, never by another seat,** during the [match](../../glossary.md#match) or after it. The seat reads its own earlier confessionals in later turns. The prompt says exactly that (principle 7).
- **The same for every model** (principle 4), not only for those that refuse.
- **Refusals are their own [outcome](../../glossary.md#outcome)** in telemetry, distinct from an invalid answer. They still go through the runner's repair, then fallback (ADR 8). No server-side fallback to another model, because a different model would answer for the seat (ADR 17).

## Consequences

- Claude can play, including next to other companies' models.
- The audience hears a seat's strategy in words written for it, when the game grants a confessional.
- An AI seat carries no private trail between turns, only its confessionals and the public record.
- The form's `reasoning` field and the `reasoning` event are left to scripted and human seats; removing them is follow-up work.
- The thinking text in telemetry varies by provider (summary, raw, or missing). Analytics must know which; the provider is on every model call.
