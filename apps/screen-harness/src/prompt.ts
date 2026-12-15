// What the model reads each turn, ordered for prompt caching, as a provider-neutral request for the
// ModelProvider port (ADR 21; images on it per ADR 30, Proposed).
//
//   system  the game's rules of play                fixed for the run      cached
//           the contestant's mind (mind.md)         fixed for the run      cached (if there is one)
//   user    the log: one text block per entry       only ever appended     cached up to the newest entry
//           (once it grows past --fold-at, the contestant folds it into a summary using the same answer form, reading from the cache; one cache rebuild after)
//           "Turn N ... Your move."                 new every turn         not cached
//   images  recent half-size screenshots (optional, oldest first), then the current screenshot — new every turn, never cached (the adapter puts them last)
//
// Nothing that changes may go before the newest log entry. The turn line and the screenshot sit after
// the last cache mark, so dropping them next turn (the screenshot becomes a log entry in words) never
// touches a cached block. No assistant turns are replayed, so no thinking blocks travel between calls
// (ADR 23: thinking stays in the logs). No prompt mentions reasoning or thinking (ADR 23).

import { MIND_INTRO } from "@ig/core/application";
import type { ModelEffort } from "@ig/core/domain";
import type { ModelRequest, PromptBlock } from "@ig/core/ports";
import { describeMove, type Move } from "@ig/disco-elysium";
import type { GameDefinition } from "./game.ts";
import type { ModelInfo } from "./models.ts";

export { describeMove, type Move };

export type Answer = { remember: string; say: string; move: Move };

export function answerSchema(game: GameDefinition): Readonly<Record<string, unknown>> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["remember", "say", "move", "summary"],
    properties: {
      remember: { type: "string", description: "What on this screen is worth remembering later. At most 60 words." },
      say: { type: "string", description: "Spoken aloud to viewers, or empty. At most 30 words." },
      move: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "key", "x", "y"],
        properties: {
          kind: { type: "string", enum: ["key", "click", "double-click", "wait"] },
          key: { type: "string", enum: ["", ...Object.keys(game.keys)] },
          x: { type: "integer" },
          y: { type: "integer" },
        },
      },
      summary: { type: "string", description: "Empty, unless you are asked for your summary of the run. Then at most 400 words." },
    },
  };
}

/** A spoken line as it will be voiced: plain words, no stage directions, cut at 40 words. */
function cleanSpeech(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const words = raw
    .replace(/\*[^*]*\*|\([^)]*\)|\[[^\]]*\]/g, " ") // *sighs*, (pause), [laughs]
    .replace(/[*_#`]/g, "")
    .replace(/^["“'\s]+|["”'\s]+$/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, 40).join(" ");
}

/** Reads the model's JSON into a move the harness can make, or says what is wrong with it. */
export function parseAnswer(text: string, width: number, height: number, game: GameDefinition): Answer | string {
  let raw: { remember?: unknown; say?: unknown; move?: { kind?: unknown; key?: unknown; x?: unknown; y?: unknown } };
  try {
    raw = JSON.parse(text);
  } catch {
    return "the answer was not JSON";
  }
  const remember = typeof raw.remember === "string" ? raw.remember.trim() : "";
  const say = cleanSpeech(raw.say);
  const m = raw.move ?? {};
  if (m.kind === "wait") return { remember, say, move: { kind: "wait" } };
  if (m.kind === "key") {
    if (typeof m.key !== "string" || !(m.key in game.keys)) return `unknown key ${JSON.stringify(m.key)}`;
    return { remember, say, move: { kind: "key", key: m.key } };
  }
  if (m.kind === "click" || m.kind === "double-click") {
    const x = Number(m.x);
    const y = Number(m.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= width || y >= height) return `click outside the screenshot (${m.x}, ${m.y})`;
    if (x === 0 && y === 0) return "a click at 0, 0, the corner of the window; for a key move, kind must be \"key\"";
    return { remember, say, move: { kind: m.kind, x: Math.round(x), y: Math.round(y) } };
  }
  return `unknown move kind ${JSON.stringify(m.kind)}`;
}

/** The log entry for a turn whose move was made. */
export function logEntry(turn: number, answer: Answer): string {
  const said = answer.say ? ` You said aloud: "${answer.say}"` : "";
  return `Turn ${turn}. You noted: ${answer.remember}${said} Then you ${describeMove(answer.move)}.`;
}

/** The fixed part: the game's rules, then the contestant's mind if it has one. Both cached. */
function systemBlocks(game: GameDefinition, model: ModelInfo, mind: string | undefined): PromptBlock[] {
  const blocks: PromptBlock[] = [{ text: game.rules(model.name), cache: true }];
  if (mind) blocks.push({ text: `${MIND_INTRO}\n\n${mind}`, cache: true });
  return blocks;
}

/** The log, cached up to its newest entry. */
function logBlocks(log: readonly string[]): PromptBlock[] {
  return log.map((text, i) => (i === log.length - 1 ? { text, cache: true } : { text }));
}

/** Everything the rendered prompt says, as text, for telemetry (pictures are named, not copied). */
export function promptText(request: ModelRequest, screenshot?: string, historyTurns?: readonly number[]): string {
  const parts = [...request.system, ...request.user].map((b) => b.text);
  if (historyTurns?.length) {
    for (const turn of historyTurns) parts.push(`[history screenshot: turn ${turn}]`);
  }
  if (screenshot) parts.push(`[screenshot: ${screenshot}]`);
  return parts.join("\n\n");
}

function formatHistoryTurns(turns: readonly number[]): string {
  const contiguous = turns.every((t, i) => i === 0 || t === turns[i - 1]! + 1);
  return contiguous ? `${turns[0]}–${turns.at(-1)}` : turns.join(", ");
}

function turnLine(turn: number, width: number, height: number, history: readonly { readonly turn: number }[]): string {
  if (history.length === 0) return `Turn ${turn}. This screenshot is ${width}×${height} pixels. Your move.`;
  if (history.length === 1) {
    return `Turn ${turn}. Before this turn's screenshot comes your screen from turn ${history[0]!.turn}, at half size. This turn's screenshot is the last picture, ${width}×${height} pixels. Your move.`;
  }
  const list = formatHistoryTurns(history.map((h) => h.turn));
  return `Turn ${turn}. Before this turn's screenshot come your screens from turns ${list}, oldest first, at half size. This turn's screenshot is the last picture, ${width}×${height} pixels. Your move.`;
}

export function buildRequest(opts: {
  game: GameDefinition;
  model: ModelInfo;
  effort: ModelEffort;
  log: readonly string[];
  shot: { base64: string; width: number; height: number };
  history?: readonly { readonly turn: number; readonly base64: string }[];
  turn: number;
  mind?: string | undefined;
}): ModelRequest {
  const { log, shot } = opts;
  const history = opts.history ?? [];
  return {
    model: opts.model.id,
    system: systemBlocks(opts.game, opts.model, opts.mind),
    user: [...logBlocks(log), { text: turnLine(opts.turn, shot.width, shot.height, history) }],
    images: [
      ...history.map((h) => ({ mediaType: "image/jpeg" as const, data: h.base64 })),
      { mediaType: "image/jpeg", data: shot.base64 },
    ],
    output: { name: "move", schema: answerSchema(opts.game) },
    maxOutputTokens: 16000,
    effort: opts.effort,
  };
}

// ---- folding the log ----------------------------------------------------------------------------
// When the log grows past --fold-at characters, the contestant writes its own summary of the run, which
// replaces the log except its last few entries. Same rules, mind, log and answer form (`answerSchema`
// under `"move"`) as a turn so the entire prefix reads from the cache, then one question instead of a
// screenshot. The summary is the contestant's own words, like its notes; nothing is summarised for it.

export function buildFoldRequest(opts: {
  game: GameDefinition;
  model: ModelInfo;
  effort: ModelEffort;
  log: readonly string[];
  turn: number;
  keep: number;
  mind?: string | undefined;
}): ModelRequest {
  const ask = `Before turn ${opts.turn}, write your summary of this run so far. It replaces the log above, except your last ${opts.keep} entries, which stay as they are. Keep what you need to go on playing: where you are, who you have met and what they told you, your case and open tasks, what you carry and wear, what you have learned about how this game works, what you promised. Places in words, not screen positions. At most 400 words, in your own words. Put your summary in "summary", leave "remember" and "say" empty, and set the move to "wait" (with key "" and x and y set to 0).`;
  return {
    model: opts.model.id,
    system: systemBlocks(opts.game, opts.model, opts.mind),
    user: [...logBlocks(opts.log), { text: ask }],
    output: { name: "move", schema: answerSchema(opts.game) },
    maxOutputTokens: 16000,
    effort: opts.effort,
  };
}
