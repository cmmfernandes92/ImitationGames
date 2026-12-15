// Imports a played screen-harness run folder into the Match DB's event log (ADR 30).
//
//   node src/import-run.ts <run folder> [--continues <episode-id>] [--match-db data/match.db]
//                          [--game disco-elysium] [--model opus] [--effort medium]
//
// Builds the same events live play writes from turns.jsonl, voice.jsonl, folds.jsonl, shots/ and
// log-full.txt, and finishes the episode as closed ("the run was imported from its files").
// Never writes thinking events (ADR 23). Refuses an episode id that already exists.

import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { everyone, privateTo, type Audience, type CoreEvent, type Ending, type EventPosition, type ModelEffort, type Seat } from "@ig/core/domain";
import {
  DISCO_ELYSIUM_MODULE_ID,
  DISCO_ELYSIUM_RULESET_VERSION,
  roundOf,
  type DiscoElysiumEvent,
  type Move,
} from "@ig/disco-elysium";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { modelFor } from "./models.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const pad = (n: number) => String(n).padStart(4, "0");

interface TurnRecord {
  readonly turn: number;
  readonly at: string;
  readonly remember?: string;
  readonly say?: string;
  readonly move?: Move;
  readonly unusable?: string;
  readonly refusal?: boolean;
}

interface VoiceRecord {
  readonly turn: number;
  readonly said?: string;
  readonly seconds?: number;
}

interface FoldRecord {
  readonly turn: number;
  readonly before: number;
  readonly after: number;
  readonly summary: string;
}

type LogNote =
  | { readonly kind: "host"; readonly text: string }
  | { readonly kind: "save_failed"; readonly note: string };

export interface ImportRunOptions {
  readonly runDir: string;
  readonly matchDb: string;
  readonly continues?: string | undefined;
  readonly game?: string | undefined;
  readonly model?: string | undefined;
  readonly effort?: ModelEffort | undefined;
}

export interface ImportRunResult {
  readonly episodeId: string;
  readonly events: number;
  readonly turns: number;
  readonly firstTurn: number;
  readonly lastTurn: number;
}

/** Reads width and height directly from a JPEG or PNG file header without external tools. */
function imageDimensions(buf: Buffer): { readonly width: number; readonly height: number } | undefined {
  // PNG: 8-byte signature, then IHDR chunk length (4), "IHDR" (4), width (4), height (4).
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: 0xFF 0xD8 followed by segments until a Start of Frame (SOF) marker.
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      while (i < buf.length && buf[i] === 0xff) i++;
      if (i >= buf.length) break;
      const marker = buf[i++]!;
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (i + 2 > buf.length) break;
      const length = buf.readUInt16BE(i);
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && i + 7 <= buf.length) {
        return { height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5) };
      }
      if (length < 2) break;
      i += length;
    }
  }
  return undefined;
}

async function readJsonl<T>(filePath: string, optional: boolean): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (err) {
    if (optional && (err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);
}

/**
 * Slices `log-full.txt` to this run (skipping any carried log before `firstTurn`), then maps
 * `[The Dark]` host messages and failed-save notes to the turn they sit before (or after the last
 * turn), and records which turns were logged vs paused before their move.
 */
function parseLogFull(
  text: string,
  turns: readonly TurnRecord[],
): {
  readonly loggedTurns: ReadonlySet<number>;
  readonly pausedDropTurns: ReadonlySet<number>;
  readonly beforeTurn: ReadonlyMap<number, readonly LogNote[]>;
  readonly afterLastTurn: readonly LogNote[];
} {
  const lines = text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  const firstTurn = turns[0]!.turn;

  // Locate this run's first turn in log-full.txt.
  let firstTurnIdx = lines.findIndex((l) => new RegExp(`^Turn ${firstTurn}[.:]`).test(l));
  if (firstTurnIdx === -1) {
    firstTurnIdx = lines.findIndex((l) => {
      const m = /^Turn (\d+)[.:]/.exec(l);
      return m !== null && Number(m[1]) >= firstTurn;
    });
  }

  // Skip everything from a carried log: if a "The run begins/continues," banner sits before this
  // run's first turn, start right after the last such banner (keeping any host message typed before
  // turn 1); otherwise start at the first turn line of this run.
  let startIdx: number;
  if (firstTurnIdx >= 0) {
    let bannerIdx = -1;
    for (let i = firstTurnIdx - 1; i >= 0; i--) {
      if (/^The run (begins|continues),/.test(lines[i]!)) {
        bannerIdx = i;
        break;
      }
    }
    startIdx = bannerIdx >= 0 ? bannerIdx + 1 : firstTurnIdx;
  } else {
    let bannerIdx = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (/^The run (begins|continues),/.test(lines[i]!)) {
        bannerIdx = i;
        break;
      }
    }
    startIdx = bannerIdx >= 0 ? bannerIdx + 1 : lines.length;
  }

  const loggedTurns = new Set<number>();
  const pausedDropTurns = new Set<number>();
  const beforeTurn = new Map<number, LogNote[]>();
  const afterLastTurn: LogNote[] = [];
  let pending: LogNote[] = [];
  let lastLoggedTurn: number | undefined;

  const attachBefore = (turn: number, items: readonly LogNote[]) => {
    if (!items.length) return;
    const list = beforeTurn.get(turn) ?? [];
    list.push(...items);
    beforeTurn.set(turn, list);
  };

  for (const line of lines.slice(startIdx)) {
    const turnMatch = /^Turn (\d+)[.:]/.exec(line);
    if (turnMatch) {
      const t = Number(turnMatch[1]);
      loggedTurns.add(t);
      lastLoggedTurn = t;
      if (line.endsWith("Play paused before your move, so it wasn't made.")) {
        pausedDropTurns.add(t);
      }
      if (pending.length) {
        attachBefore(t, pending);
        pending = [];
      }
      continue;
    }
    if (line.startsWith("[The Dark]")) {
      pending.push({ kind: "host", text: line.slice("[The Dark]".length).trimStart() });
      continue;
    }
    if (line.startsWith("(The game couldn't be saved here.")) {
      pending.push({ kind: "save_failed", note: line });
      continue;
    }
  }

  // Anything after the last logged turn: failed-save notes belong at the very end (written on stop);
  // trailing host messages belong before the next unlogged turn if one exists, else at the end.
  const nextUnloggedTurn = turns.find((t) => lastLoggedTurn === undefined || t.turn > lastLoggedTurn)?.turn;
  for (const note of pending) {
    if (note.kind === "host" && nextUnloggedTurn !== undefined) {
      attachBefore(nextUnloggedTurn, [note]);
    } else {
      afterLastTurn.push(note);
    }
  }

  return { loggedTurns, pausedDropTurns, beforeTurn, afterLastTurn };
}

export async function importRun(options: ImportRunOptions): Promise<ImportRunResult> {
  const runDir = resolve(options.runDir);
  const game = options.game ?? DISCO_ELYSIUM_MODULE_ID;
  const model = modelFor(options.model ?? "opus");
  const effort: ModelEffort = options.effort ?? "medium";
  const episodeId = `outside-${game}-${basename(runDir)}`;

  const turns = await readJsonl<TurnRecord>(join(runDir, "turns.jsonl"), false);
  if (!turns.length) throw new Error(`no turns in ${join(runDir, "turns.jsonl")}`);
  const voiceRecords = await readJsonl<VoiceRecord>(join(runDir, "voice.jsonl"), true);
  const foldRecords = await readJsonl<FoldRecord>(join(runDir, "folds.jsonl"), true);
  const logFullText = await readFile(join(runDir, "log-full.txt"), "utf8").catch((err) => {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw err;
  });

  const voiceSecondsByTurn = new Map<number, number>();
  for (const v of voiceRecords) {
    if (typeof v.seconds === "number" && v.said !== undefined) voiceSecondsByTurn.set(v.turn, v.seconds);
  }
  const foldsByTurn = new Map<number, FoldRecord[]>();
  for (const f of foldRecords) {
    const list = foldsByTurn.get(f.turn) ?? [];
    list.push(f);
    foldsByTurn.set(f.turn, list);
  }
  const { loggedTurns, pausedDropTurns, beforeTurn, afterLastTurn } = parseLogFull(logFullText, turns);

  const firstTurn = turns[0]!.turn;
  const lastTurn = turns.at(-1)!.turn;
  const createdAt = turns[0]!.at;
  const endedAt = turns.at(-1)!.at;

  const seatId = model.contestant ?? model.id;
  const seat: Seat = {
    seatId,
    contestantId: seatId,
    displayName: model.name,
    agentKind: "ai",
    binding: { provider: model.provider, model: model.id, effort },
  };

  const store = createSqliteEventStore(options.matchDb);
  try {
    if (store.getEpisode(episodeId)) {
      throw new Error(`episode ${episodeId} already exists in ${options.matchDb}`);
    }

    store.createEpisode({
      episodeId,
      moduleId: DISCO_ELYSIUM_MODULE_ID,
      rulesetVersion: DISCO_ELYSIUM_RULESET_VERSION,
      seed: "",
      config: { game, ...(options.continues ? { continues: options.continues } : {}), imported: true },
      seats: [seat],
      createdAt,
    });

    let seq = 0;
    let currentRound = 0;
    let lastPos: EventPosition = { round: 0, phase: "setup" };

    const appendRaw = (event: CoreEvent | DiscoElysiumEvent, audience: Audience, at: EventPosition) => {
      seq++;
      store.append({ id: `${episodeId}:${seq}`, episodeId, seq, at, audience, event });
      lastPos = at;
    };

    const writeAtTurn = (event: CoreEvent | DiscoElysiumEvent, audience: Audience, turn: number) => {
      const round = roundOf(turn);
      if (round > currentRound) {
        appendRaw({ type: "phase_started", round, phase: "play" }, everyone, { round, phase: "play" });
        currentRound = round;
      }
      appendRaw(event, audience, { round, phase: "play" });
    };

    appendRaw(
      {
        type: "episode_started",
        moduleId: DISCO_ELYSIUM_MODULE_ID,
        rulesetVersion: DISCO_ELYSIUM_RULESET_VERSION,
        seed: "",
        seats: [seat],
      },
      everyone,
      { round: 0, phase: "setup" },
    );
    appendRaw(
      {
        type: "run_started",
        game,
        firstTurn,
        ...(options.continues ? { continues: options.continues } : {}),
        imported: true,
      },
      everyone,
      { round: 0, phase: "setup" },
    );

    for (const t of turns) {
      for (const note of beforeTurn.get(t.turn) ?? []) {
        if (note.kind === "host") {
          writeAtTurn({ type: "host_message", text: note.text }, privateTo(seatId), t.turn);
        } else {
          writeAtTurn({ type: "game_saved", turn: t.turn, error: "the game couldn't be saved", note: note.note }, everyone, t.turn);
        }
      }

      const shotName = `turn-${pad(t.turn)}.jpg`;
      const shotPath = join(runDir, "shots", shotName);
      if (existsSync(shotPath)) {
        const dims = imageDimensions(await readFile(shotPath));
        if (dims) {
          writeAtTurn({ type: "screen_shown", turn: t.turn, file: shotName, width: dims.width, height: dims.height }, privateTo(seatId), t.turn);
        }
      }

      if (t.refusal) {
        writeAtTurn({ type: "move_dropped", turn: t.turn, why: "the model declined this turn" }, privateTo(seatId), t.turn);
      } else if (typeof t.unusable === "string") {
        writeAtTurn({ type: "move_dropped", turn: t.turn, why: `your answer couldn't be used (${t.unusable})` }, privateTo(seatId), t.turn);
      } else {
        writeAtTurn({ type: "note_written", turn: t.turn, text: t.remember ?? "" }, privateTo(seatId), t.turn);
        if (t.say) {
          const seconds = voiceSecondsByTurn.get(t.turn);
          const clipName = `turn-${pad(t.turn)}.mp3`;
          const hasClip = seconds !== undefined || existsSync(join(runDir, "voice", clipName));
          writeAtTurn(
            {
              type: "line_spoken",
              turn: t.turn,
              text: t.say,
              ...(hasClip ? { clip: clipName } : {}),
              ...(seconds !== undefined ? { seconds } : {}),
            },
            everyone,
            t.turn,
          );
        }
        if (pausedDropTurns.has(t.turn)) {
          writeAtTurn({ type: "move_dropped", turn: t.turn, why: "play paused before your move" }, privateTo(seatId), t.turn);
        } else if (loggedTurns.size > 0 && !loggedTurns.has(t.turn)) {
          writeAtTurn({ type: "move_dropped", turn: t.turn, why: "play stopped before your move" }, privateTo(seatId), t.turn);
        } else if (t.move) {
          writeAtTurn({ type: "move_made", turn: t.turn, move: t.move }, everyone, t.turn);
        }
      }

      for (const fold of foldsByTurn.get(t.turn) ?? []) {
        writeAtTurn(
          { type: "log_folded", turn: fold.turn, summary: fold.summary, before: fold.before, after: fold.after },
          privateTo(seatId),
          t.turn,
        );
      }
    }

    for (const note of afterLastTurn) {
      if (note.kind === "host") {
        writeAtTurn({ type: "host_message", text: note.text }, privateTo(seatId), lastTurn);
      } else {
        writeAtTurn({ type: "game_saved", turn: lastTurn, error: "the game couldn't be saved", note: note.note }, everyone, lastTurn);
      }
    }

    const ending: Ending = { kind: "closed", reason: "the run was imported from its files" };
    appendRaw({ type: "episode_ended", ending }, everyone, lastPos);
    store.finishEpisode(episodeId, ending, endedAt);

    return { episodeId, events: seq, turns: turns.length, firstTurn, lastTurn };
  } finally {
    store.close();
  }
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      continues: { type: "string" },
      "match-db": { type: "string", default: "data/match.db" },
      game: { type: "string", default: DISCO_ELYSIUM_MODULE_ID },
      model: { type: "string", default: "opus" },
      effort: { type: "string", default: "medium" },
    },
  });
  const runDir = positionals[0];
  if (!runDir) {
    console.error("usage: node src/import-run.ts <run folder> [--continues <episode-id>] [--match-db data/match.db]");
    process.exit(1);
  }
  const result = await importRun({
    runDir,
    matchDb: resolve(REPO, values["match-db"]!),
    continues: values.continues,
    game: values.game,
    model: values.model,
    effort: values.effort as ModelEffort,
  });
  console.log(`${result.episodeId}: imported ${result.turns} turns (${result.firstTurn}–${result.lastTurn}), ${result.events} events`);
}
