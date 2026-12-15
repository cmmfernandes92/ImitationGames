import type { Clock, ToolCall, ToolSession, ToolSessionInput, ToolSessionProvider, ToolSessionStart, ToolTurn } from "@ig/core/ports";
import { foldNotebook, MIND_PATH, type Edit, type EditDraft } from "../src/domain/index.ts";
import type { MemorySessionRow, MemorySessions, NotebookStore, SessionResult } from "../src/ports/index.ts";
import { Archive, type ArchiveEpisode } from "../src/application/index.ts";

/** An in-memory Memory DB with the same rules as the SQLite one: append-only, one running session per contestant. */
export function memoryStore(): NotebookStore & MemorySessions & { rows: MemorySessionRow[] } {
  const edits = new Map<string, Edit[]>();
  const rows: MemorySessionRow[] = [];
  const all = (c: string) => edits.get(c) ?? [];
  return {
    rows,
    edits: all,
    revision: (c) => all(c).at(-1)?.seq ?? 0,
    mind(c) {
      const text = foldNotebook(all(c)).get(MIND_PATH);
      return text === undefined ? undefined : { text, revision: all(c).at(-1)?.seq ?? 0 };
    },
    append(c, sessionId, edit: EditDraft, at) {
      const seq = (all(c).at(-1)?.seq ?? 0) + 1;
      edits.set(c, [...all(c), { ...edit, seq, sessionId, at }]);
      return seq;
    },
    contestants: () => [...edits.keys()],
    start(row) {
      if (rows.some((r) => r.contestantId === row.contestantId && r.status === "running")) throw new Error(`${row.contestantId} already has a memory session running`);
      rows.unshift({ ...row, status: "running" });
    },
    finish(sessionId, result: SessionResult, at) {
      const i = rows.findIndex((r) => r.sessionId === sessionId);
      const row = rows[i] as MemorySessionRow;
      rows[i] = { ...row, ...result, endedAt: at };
    },
    completed: (c, e) => rows.some((r) => r.contestantId === c && (r.episodeId === e || r.covers?.includes(e)) && r.status === "completed"),
    history: (c, e) => rows.filter((r) => r.contestantId === c && r.episodeId === e),
    failStale(isAlive, at) {
      let n = 0;
      rows.forEach((r, i) => {
        if (r.status === "running" && !isAlive(r.pid)) {
          rows[i] = { ...r, status: "failed", error: "the process running it stopped", endedAt: at };
          n++;
        }
      });
      return n;
    },
  };
}

export const clock: Clock = { now: () => "2026-12-05T12:00:00.000Z" };

/** One scripted turn: tool calls (by name and args), or a stop. */
export type Step = { calls: [string, Record<string, unknown>][]; stop?: string } | { stop: string; text?: string } | { throws: string };

/** A model that plays a fixed script, and records every input it was sent. */
export function scriptedProvider(name: string, script: Step[]): ToolSessionProvider & { starts: ToolSessionStart[]; inputs: (ToolSessionInput | undefined)[] } {
  const starts: ToolSessionStart[] = [];
  const inputs: (ToolSessionInput | undefined)[] = [];
  return {
    name,
    starts,
    inputs,
    startToolSession(start): ToolSession {
      starts.push(start);
      let i = 0;
      return {
        async next(input) {
          inputs.push(input);
          const step = script[i++] ?? { stop: "end_turn" };
          if ("throws" in step) throw new Error(step.throws);
          const calls: ToolCall[] = "calls" in step ? step.calls.map(([n, args], j) => ({ id: `c${i}-${j}`, name: n, args })) : [];
          const turn: ToolTurn = {
            model: start.model,
            calls,
            text: "text" in step ? (step.text ?? "") : "",
            stopReason: step.stop ?? "tool_use",
            usage: { input: 100, output: 10, cacheRead: 0, cacheWrite: 0 },
            costUsd: 0.01,
            latencyMs: 5,
          };
          return turn;
        },
      };
    },
  };
}

export const episode: ArchiveEpisode = {
  episodeId: "werewolf-1",
  game: "Werewolf",
  date: "2026-12-05",
  seatName: "Claude Opus",
  players: ["Claude Opus", "GPT Sol"],
  result: "The village won. Your team won.",
  rounds: [
    { round: 0, lines: ["The match begins."] },
    { round: 1, lines: ["GPT Sol says: \"Hello.\"", "Roles: GPT Sol was a wolf."] },
  ],
};

export const archiveOf = (onRead?: (id: string) => boolean) => new Archive([episode], onRead);
