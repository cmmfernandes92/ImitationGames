// Plays an outside game for one seat from screenshots (ADR 30, Proposed): Claude Opus plays Disco Elysium.
// Built as a prototype on 7 December 2026, moved into the repo on 8 December.
//
//   node src/play.ts [--game disco-elysium] [--model opus|haiku] [--budget 5] [--turns 0] [--effort medium] [--max-side 1568] [--history 5]
//                    [--notebook-db data/memory.db] [--match-db data/match.db]  (paths from the repo root)
//                    [--speak auto|page|mac|off]
//                    [--owner <regex>] [--save-every 25] [--settle 1500] [--port 7341] [--dry]
//                    [--guard-mouse]  pause when the pointer moves between moves (off: games move it too)
//                    [--continue]  start from the last run's log, so the contestant remembers it
//                    [--continues <episode-id>]  record which earlier episode this run carries on from
//                    [--no-remote] [--remote-port 7343]  the Dark's console on the home network (a link with a secret), on by default
//                    [--fold-at 80000] [--keep-last 10]  fold the log into the contestant's own summary past this many characters
//                    [--no-mind]  leave the contestant's mind (mind.md) out of the prompt
//                    [--no-voice] [--quiet 700] [--voice-max 30000]  moves wait for spoken lines to end
//
// The game must be running in a window. The harness acts only while the game is in front: click
// anywhere else and it waits; click the game again and it carries on.
//
// Type in this terminal to speak as the Dark: the line goes into the model's log before its next
// screenshot, and the game comes back to the front. Commands:
//   /pause  /resume  /stop  /status  /save  /budget <dollars>

import { createProviders } from "@ig/adapters/providers";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteNotebookReader } from "@ig/adapters/sqlite-memory-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { everyone, privateTo, type Audience, type CoreEvent, type Ending, type EventPosition, type ModelEffort, type Seat } from "@ig/core/domain";
import type { ModelProvider, ModelReply, ModelRequest } from "@ig/core/ports";
import {
  DISCO_ELYSIUM_MODULE_ID,
  DISCO_ELYSIUM_RULESET_VERSION,
  describeMove,
  roundOf,
  type DiscoElysiumEvent,
  type Move,
} from "@ig/disco-elysium";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gameFor } from "./games/index.ts";
import { activate, appPathOf, capture, findGameWindow, mac, shrink, type GameWindow, type Point } from "./mac.ts";
import { modelFor } from "./models.ts";
import { buildFoldRequest, buildRequest, logEntry, parseAnswer, promptText } from "./prompt.ts";
import { lanAddresses, loadToken, startDarkServer } from "./dark-server.ts";
import { startOverlayServer } from "./stream.ts";
import { makeClip, playOnMac } from "./tts.ts";
import { listenTo } from "./voice.ts";

const HERE = fileURLToPath(new URL("../", import.meta.url));
const REPO = fileURLToPath(new URL("../../../", import.meta.url));

const { values: opt } = parseArgs({
  allowNegative: true,
  options: {
    game: { type: "string", default: "disco-elysium" },
    "notebook-db": { type: "string", default: "data/memory.db" },
    "match-db": { type: "string", default: "data/match.db" },
    budget: { type: "string", default: "5" },
    turns: { type: "string", default: "0" },
    effort: { type: "string", default: "medium" },
    model: { type: "string", default: "opus" },
    "max-side": { type: "string", default: "1568" },
    history: { type: "string", default: "5" },
    speak: { type: "string", default: "auto" },
    owner: { type: "string" },
    "save-every": { type: "string", default: "25" },
    settle: { type: "string", default: "1500" },
    port: { type: "string", default: "7341" },
    dry: { type: "boolean", default: false },
    "guard-mouse": { type: "boolean", default: false },
    continue: { type: "boolean", default: false },
    continues: { type: "string" },
    remote: { type: "boolean", default: true },
    "remote-port": { type: "string", default: "7343" },
    "fold-at": { type: "string", default: "80000" },
    "keep-last": { type: "string", default: "10" },
    mind: { type: "boolean", default: true },
    "no-voice": { type: "boolean", default: false },
    quiet: { type: "string", default: "700" },
    "voice-max": { type: "string", default: "30000" },
  },
});

const MAX_TURNS = Number(opt.turns);
const MAX_SIDE = Number(opt["max-side"]);
/** Recent half-size screenshots sent before this turn's (0 turns history off). 5 small screenshots add about 2,300 uncached tokens to each turn. */
const HISTORY = Math.max(0, Number(opt.history));
const SAVE_EVERY = Number(opt["save-every"]);
/** Everything specific to the game being played: keys, window, saves, rules (the loop knows no game). */
const GAME = gameFor(opt.game!);
const SETTLE_MS = Number(opt.settle);
const OWNER = opt.owner ? new RegExp(opt.owner, "i") : GAME.windowOwner;
const EFFORT = opt.effort as ModelEffort;
const MODEL = modelFor(opt.model!);
/** Where spoken lines play: "auto" (the orb page if one is open, else the Mac), "page", "mac" or "off". */
const SPEAK = opt.speak as "auto" | "page" | "mac" | "off";
/** A move waits until the game's voice has been quiet this long (ms), and never longer than VOICE_MAX_MS. */
const QUIET_MS = Number(opt.quiet);
const VOICE_MAX_MS = Number(opt["voice-max"]);
const SPEECH_THRESHOLD = 0.4;
/** Past this many characters (~4 a token) the log is folded into the contestant's own summary; the last entries stay. */
const FOLD_AT = Number(opt["fold-at"]);
const KEEP_LAST = Number(opt["keep-last"]);

type PauseReason = "you paused" | "the mouse moved" | "stuck" | "refusal" | "error";

const state = {
  budget: Number(opt.budget),
  spent: 0,
  turn: 0,
  firstTurn: 0,
  paused: null as null | { reason: PauseReason; detail: string },
  stopping: false,
  /** Bumped by every pause, wait for focus and message; a move decided before a bump is dropped. */
  interruptions: 0,
  /** Where the harness last put the pointer; if it is elsewhere, someone moved the mouse. */
  lastPointer: null as Point | null,
  appPath: undefined as string | undefined,
  log: [] as string[],
  /** Last `HISTORY` small screenshots from turns whose model call was made, oldest first. Starts empty on `--continue`. */
  history: [] as { readonly turn: number; readonly base64: string }[],
  dark: [] as string[],
  recentMoves: [] as string[],
  lastMove: "",
  lastSaid: "",
  /** The turn the game was last saved at; a failed save (mid-conversation) is retried each turn. */
  lastSavedTurn: 0,
  saveWaiting: false,
  /** A failed fold is tried again from this turn. */
  nextFoldTurn: 0,
  unusable: 0,
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pad = (n: number) => String(n).padStart(4, "0");
const cents = (usd: number) => `${(usd * 100).toFixed(1)}¢`;

// ---- the terminal: progress above, the Dark's line below -------------------------------------

const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "the Dark › " });

function say(message: string): void {
  process.stdout.write(`\r\x1b[2K${message}\n`);
  rl.prompt(true);
}

function pause(reason: PauseReason, detail = "", recordEvent = true): void {
  state.paused = { reason, detail };
  state.interruptions++;
  overlay.send({ type: "state", state: "paused" });
  say(`⏸  paused: ${reason}${detail ? ` (${detail})` : ""}. Type /resume to carry on.`);
  if (recordEvent) {
    const turn = Math.max(state.firstTurn + 1, state.turn);
    episodeLog?.write({ type: "paused", turn, reason: detail ? `${reason} (${detail})` : reason }, everyone, turn);
  }
}

async function resume(): Promise<void> {
  const wasPaused = state.paused !== null;
  state.paused = null;
  state.interruptions++;
  if (wasPaused) {
    const turn = Math.max(state.firstTurn + 1, state.turn);
    episodeLog?.write({ type: "resumed", turn }, everyone, turn);
  }
  if (state.appPath) await activate(state.appPath).catch(() => {});
  await sleep(300);
  state.lastPointer = await mac.mouse().catch(() => null);
}

rl.on("line", (line) => {
  void (async () => {
    const text = line.trim();
    if (!text) return rl.prompt();
    if (!text.startsWith("/")) {
      state.dark.push(text);
      say(`[The Dark] will be in the log before turn ${state.turn + 1}.`);
      return resume();
    }
    const [cmd, arg] = text.split(/\s+/);
    switch (cmd) {
      case "/pause": return pause("you paused");
      case "/resume": say("▶  resuming"); return resume();
      case "/stop": state.stopping = true; return say("stopping after this turn");
      case "/budget": state.budget = Number(arg) || state.budget; return say(`budget $${state.budget.toFixed(2)}`);
      case "/save": savePending = true; return say("will quick-save before the next turn");
      case "/status":
        return say(`turn ${state.turn} · spent $${state.spent.toFixed(2)} of $${state.budget.toFixed(2)} · ${state.paused ? `paused: ${state.paused.reason}` : "playing"}`);
      default: return say(`unknown command ${cmd}`);
    }
  })().finally(() => rl.prompt());
});

let stopRequests = 0;
rl.on("SIGINT", () => {
  if (++stopRequests > 1) {
    episodeLog?.finish({ kind: "closed", reason: "stopped by the operator" });
    episodeLog?.close();
    telemetry.close();
    process.exit(130);
  }
  state.stopping = true;
  say("stopping after this turn (Ctrl+C again to quit now)");
});

let savePending = false;

// ---- run files --------------------------------------------------------------------------------

const RUN = join(HERE, "runs", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
const SHOTS = join(RUN, "shots");
const VOICE_DIR = join(RUN, "voice");
/** Writes still in flight; the harness waits for them before it exits, so the last lines land. */
const pendingWrites = new Set<Promise<void>>();
const writeLine = (file: string, value: unknown): Promise<void> => {
  const p = appendFile(join(RUN, file), `${typeof value === "string" ? value : JSON.stringify(value)}\n`);
  pendingWrites.add(p);
  void p.catch(() => {}).finally(() => pendingWrites.delete(p));
  return p;
};

/** log.txt is the log as the contestant reads it (rewritten when folded; --continue starts from it); log-full.txt keeps every entry. */
function addLog(entry: string): void {
  state.log.push(entry);
  void writeLine("log.txt", entry);
  void writeLine("log-full.txt", entry);
}

const logChars = (): number => state.log.reduce((n, e) => n + e.length, 0);

// ---- the overlay feed for the orb -------------------------------------------------------------

const overlay = startOverlayServer(Number(opt.port), VOICE_DIR);

// ---- waiting until it is safe to act ----------------------------------------------------------

/** Waits until play isn't paused, the game is in front and nobody touched the mouse. */
async function ready(pid: number): Promise<void> {
  let waited = false;
  let lostFocus = false;
  for (;;) {
    if (state.stopping) return;
    if (state.paused) {
      waited = true;
      await sleep(300);
      continue;
    }
    const front = await mac.front();
    if (front.pid !== pid) {
      if (!lostFocus) {
        say("…  the game isn't in front: waiting. Click the game to carry on.");
        overlay.send({ type: "state", state: "paused" });
      }
      waited = lostFocus = true;
      await sleep(400);
      continue;
    }
    if (lostFocus) {
      // You clicked the game to bring it back, so the pointer is yours to have moved.
      state.lastPointer = await mac.mouse();
      lostFocus = false;
    }
    if (opt["guard-mouse"] && state.lastPointer) {
      const m = await mac.mouse();
      if (Math.hypot(m.x - state.lastPointer.x, m.y - state.lastPointer.y) > 12) {
        pause("the mouse moved");
        continue;
      }
    }
    break;
  }
  if (waited) state.interruptions++;
}

// ---- making a move ----------------------------------------------------------------------------

/**
 * Where a numbered dialogue option sits in the screenshot, found by reading the screen's text:
 * the line that starts "N." or "N)". Used only to turn the orb; the key press doesn't depend on it.
 */
async function optionLine(file: string, n: string): Promise<{ x: number; y: number } | undefined> {
  const lines = await mac.ocr(file).catch(() => []);
  const hit = lines.find((l) => new RegExp(`^\\s*${n}\\s*[.)]`).test(l.text));
  return hit ? { x: hit.x + Math.min(hit.w, 0.15) / 2, y: hit.y + hit.h / 2 } : undefined;
}

async function act(move: Move, win: GameWindow, shot: { width: number; height: number; file: string }): Promise<void> {
  if (move.kind === "wait") return sleep(1500);
  if (move.kind === "key") {
    const at = /^[1-9]$/.test(move.key) ? await optionLine(shot.file, move.key) : undefined;
    if (at) {
      overlay.send({ type: "look", x: at.x, y: at.y });
      await sleep(450);
    }
    // Some keys show something only while held (the game's highlight key): hold those until the next screenshot is taken.
    if (GAME.heldKeys.has(move.key)) void mac.key(GAME.keys[move.key]!, SETTLE_MS + 2500);
    else await mac.key(GAME.keys[move.key]!);
    return;
  }
  const point = { x: win.x + move.x * (win.w / shot.width), y: win.y + move.y * (win.h / shot.height) };
  overlay.send({ type: "look", x: move.x / shot.width, y: move.y / shot.height });
  await sleep(450); // let the orb turn before the click lands
  await mac.click(point, move.kind === "double-click" ? 2 : 1);
  state.lastPointer = point;
}

function moveKey(move: Move): string {
  if (move.kind === "click" || move.kind === "double-click") return `${move.kind}:${Math.round(move.x / 20)}:${Math.round(move.y / 20)}`;
  return move.kind === "key" ? `key:${move.key}` : "wait";
}


/** The log of the most recent earlier run that has one, entry by entry, with its run folder name. */
async function lastRunLog(): Promise<{ readonly entries: string[]; readonly runName: string } | undefined> {
  const runs = (await readdir(join(HERE, "runs"), { withFileTypes: true }))
    .filter((d) => d.isDirectory() && join(HERE, "runs", d.name) !== RUN)
    .map((d) => d.name)
    .sort()
    .reverse();
  for (const name of runs) {
    const text = await readFile(join(HERE, "runs", name, "log.txt"), "utf8").catch(() => "");
    const entries = text.split("\n").filter(Boolean);
    if (entries.length > 1) return { entries, runName: name };
  }
  return undefined;
}

/** When the newest quick save was written (ms) and its file name, or 0 if there is none. */
async function latestQuickSave(): Promise<{ readonly mtimeMs: number; readonly file?: string }> {
  let newest = 0;
  let newestFile: string | undefined;
  const { folder, filePrefix } = GAME.quickSave;
  for (const name of await readdir(folder).catch(() => [] as string[])) {
    if (!name.startsWith(filePrefix)) continue;
    const mtimeMs = (await stat(join(folder, name))).mtimeMs;
    if (mtimeMs > newest) {
      newest = mtimeMs;
      newestFile = name;
    }
  }
  return newestFile ? { mtimeMs: newest, file: newestFile } : { mtimeMs: newest };
}

/**
 * Presses the game's quick-save key and waits for a new save file, which is the only proof it saved.
 * Keys go to the app in front, so the game is brought forward first.
 */
async function quickSave(
  pid: number,
): Promise<{ readonly status: "saved"; readonly file?: string } | { readonly status: "not in front" | "no save file" }> {
  const before = (await latestQuickSave()).mtimeMs;
  if ((await mac.front()).pid !== pid) {
    if (state.appPath) await activate(state.appPath).catch(() => {});
    await sleep(600);
    if ((await mac.front()).pid !== pid) return { status: "not in front" };
  }
  await mac.key(GAME.quickSave.key);
  for (let i = 0; i < 12; i++) {
    await sleep(300);
    const latest = await latestQuickSave();
    if (latest.mtimeMs > before) return latest.file ? { status: "saved", file: latest.file } : { status: "saved" };
  }
  return { status: "no save file" };
}

/** Where the game's last save is, in words for the log and the terminal. */
function lastSaveWords(firstTurn: number): string {
  return state.lastSavedTurn > firstTurn ? `from turn ${state.lastSavedTurn}` : "from before this run";
}

/** The contestant's mind as the Memory DB holds it now, through the NotebookReader port (read-only). */
function readMind(contestant: string): { text: string; revision: number } | undefined {
  const reader = createSqliteNotebookReader(join(REPO, opt["notebook-db"]!));
  try {
    return reader.exists ? reader.mind(contestant) : undefined;
  } finally {
    reader.close();
  }
}

// ---- telemetry & event log: both go into the Match DB ------------------------------------------

const MATCH_DB = resolve(REPO, opt["match-db"]!);
const telemetry = createSqliteTelemetry(MATCH_DB);
const EPISODE_ID = `outside-${GAME.id}-${basename(RUN)}`;
const SEAT_ID = MODEL.contestant ?? MODEL.id;

interface EpisodeLog {
  write(event: CoreEvent | DiscoElysiumEvent, audience: Audience, turn: number): void;
  finish(ending: Ending): void;
  close(): void;
}

let episodeLog: EpisodeLog | undefined;

function startEpisodeLog(options: {
  readonly firstTurn: number;
  readonly earlierRunName?: string | undefined;
  readonly notebookRevision?: number | undefined;
}): EpisodeLog | undefined {
  const store = createSqliteEventStore(MATCH_DB);
  const earlierEpisodeId = options.earlierRunName ? `outside-${GAME.id}-${options.earlierRunName}` : undefined;
  const continues =
    opt.continues ?? (earlierEpisodeId && store.getEpisode(earlierEpisodeId) ? earlierEpisodeId : undefined);
  const seat: Seat = {
    seatId: SEAT_ID,
    contestantId: SEAT_ID,
    displayName: MODEL.name,
    agentKind: "ai",
    binding: { provider: MODEL.provider, model: MODEL.id, effort: EFFORT },
    ...(options.notebookRevision !== undefined ? { notebookRevision: options.notebookRevision } : {}),
  };

  let seq = 0;
  let currentRound = 0;
  let ended = false;
  let lastPos: EventPosition = { round: 0, phase: "setup" };

  function appendRaw(event: CoreEvent | DiscoElysiumEvent, audience: Audience, at: EventPosition): boolean {
    if (ended) return false;
    try {
      const nextSeq = seq + 1;
      store.append({
        id: `${EPISODE_ID}:${nextSeq}`,
        episodeId: EPISODE_ID,
        seq: nextSeq,
        at,
        audience,
        event,
      });
      seq = nextSeq;
      lastPos = at;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      say(`⚠  event log write failed: ${msg}`);
      pause("error", `event log write failed: ${msg}`, false);
      return false;
    }
  }

  try {
    store.createEpisode({
      episodeId: EPISODE_ID,
      moduleId: DISCO_ELYSIUM_MODULE_ID,
      rulesetVersion: DISCO_ELYSIUM_RULESET_VERSION,
      seed: "",
      config: { game: GAME.id, ...(continues ? { continues } : {}) },
      seats: [seat],
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    say(`⚠  event log start failed: ${msg}`);
    pause("error", `event log start failed: ${msg}`, false);
    store.close();
    return undefined;
  }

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
      game: GAME.id,
      firstTurn: options.firstTurn + 1,
      ...(continues ? { continues } : {}),
    },
    everyone,
    { round: 0, phase: "setup" },
  );

  return {
    write(event, audience, turn) {
      const round = roundOf(turn);
      if (round > currentRound) {
        if (appendRaw({ type: "phase_started", round, phase: "play" }, everyone, { round, phase: "play" })) {
          currentRound = round;
        }
      }
      appendRaw(event, audience, { round, phase: "play" });
    },
    finish(ending) {
      if (ended) return;
      appendRaw({ type: "episode_ended", ending }, everyone, lastPos);
      ended = true;
      try {
        store.finishEpisode(EPISODE_ID, ending, new Date().toISOString());
      } catch (err) {
        say(`⚠  event log finish failed: ${err instanceof Error ? err.message : err}`);
      }
    },
    close() {
      try {
        store.close();
      } catch {
        // best effort on exit
      }
    },
  };
}

function recordCall(
  kind: "move" | "fold",
  request: ModelRequest,
  reply: ModelReply,
  extra: { screenshot?: string; historyTurns?: readonly number[]; error?: string } = {},
): void {
  telemetry.recordModelCall({
    episodeId: EPISODE_ID,
    requestId: `${kind}-${pad(state.turn)}`,
    seat: "player",
    contestantId: MODEL.contestant ?? MODEL.id,
    attempt: 1,
    kind,
    provider: MODEL.provider,
    model: reply.model,
    prompt: promptText(request, extra.screenshot, extra.historyTurns),
    outputSchema: JSON.stringify(request.output.schema),
    reply: reply.text,
    stopReason: reply.stopReason,
    ...(reply.thinkingSummary ? { thinking: reply.thinkingSummary } : {}),
    usage: reply.usage,
    costUsd: reply.costUsd,
    latencyMs: reply.latencyMs,
    ...(extra.error ? { error: extra.error } : {}),
  });
}

/** The contestant folds its log into its own summary; the last KEEP_LAST entries stay as they are. */
async function fold(provider: ModelProvider, mind: string | undefined): Promise<void> {
  const before = logChars();
  say(`📝 the log is ${before} characters: ${MODEL.name} is writing its summary of the run`);
  try {
    const request = buildFoldRequest({ game: GAME, model: MODEL, effort: EFFORT, log: state.log, turn: state.turn + 1, keep: KEEP_LAST, mind });
    const m = await provider.complete(request);
    recordCall("fold", request, m);
    const cost = m.costUsd;
    state.spent += cost;
    if (m.stopReason === "refusal") throw new Error("the model declined");
    const text = m.text;
    // Fold uses the turn's answer form so the prefix hits the cache; read only `summary` and ignore `move`, `say` and `remember`.
    const rawSummary = (JSON.parse(text) as { summary?: unknown }).summary;
    const summary = typeof rawSummary === "string" ? rawSummary.replace(/\s*\n+\s*/g, " ").trim() : "";
    if (!summary) throw new Error("the summary was empty");
    state.log = [`Your summary of this run up to turn ${state.turn}, which replaces the earlier log: ${summary}`, ...state.log.slice(-KEEP_LAST)];
    await Promise.allSettled([...pendingWrites]);
    await writeFile(join(RUN, "log.txt"), `${state.log.join("\n")}\n`);
    void writeLine("log-full.txt", `(folded here: ${state.log[0]})`);
    const after = logChars();
    void writeLine("folds.jsonl", { turn: state.turn, before, after, summary, usage: m.usage, cost });
    episodeLog?.write(
      { type: "log_folded", turn: state.turn, summary, before, after },
      privateTo(SEAT_ID),
      Math.max(state.firstTurn + 1, state.turn),
    );
    say(`📝 folded: ${before} → ${after} characters · ${cents(cost)}`);
  } catch (err) {
    state.nextFoldTurn = state.turn + 20;
    say(`⚠  the fold failed (${err instanceof Error ? err.message : err}); trying again in 20 turns`);
  }
}

// ---- the loop ---------------------------------------------------------------------------------

async function main(): Promise<void> {
  process.loadEnvFile(join(REPO, ".env"));
  await mkdir(SHOTS, { recursive: true });
  await mkdir(VOICE_DIR, { recursive: true });

  const perms = await mac.permissions();
  if (!perms.screen || (!opt.dry && !perms.accessibility)) {
    say(`macOS hasn't allowed this terminal yet: screen recording ${perms.screen ? "✓" : "✗"}, accessibility ${perms.accessibility ? "✓" : "✗"}.`);
    await mac.askPermissions().catch(() => {});
    say("Allow this terminal app under System Settings › Privacy & Security (Screen & System Audio Recording, and Accessibility), quit the terminal app, reopen it and run again.");
    process.exit(1);
  }

  let win = await findGameWindow(OWNER);
  while (!win) {
    if (state.stopping) process.exit(0);
    say(`waiting for a window owned by /${OWNER.source}/ … is the game running?`);
    await sleep(3000);
    win = await findGameWindow(OWNER);
  }
  state.appPath = await appPathOf(win.pid);
  const voice = opt["no-voice"] ? undefined : listenTo(win.pid, SPEECH_THRESHOLD, (m) => say(`⚠  ${m}; moves no longer wait for the voice`));
  say(`game: ${win.owner} · window ${win.w}×${win.h} pt at (${win.x}, ${win.y}) · run files in ${RUN}`);
  say(`${MODEL.name} (${MODEL.id}) · effort ${EFFORT} · budget $${state.budget.toFixed(2)} · speaks: ${SPEAK}${opt.dry ? " · DRY (no model calls)" : ""}`);
  say(`overlay on http://127.0.0.1:${opt.port}/ (feed /events)`);
  const elevenKey = process.env.ELEVENLABS_API_KEY;
  if (SPEAK !== "off" && !elevenKey) say("⚠  no ELEVENLABS_API_KEY in .env: spoken lines will only be logged");

  // The Dark's remote console, so the Dark can speak without touching this Mac's keyboard.
  let remote: { close: () => void } | undefined;
  if (opt.remote) {
    const port = Number(opt["remote-port"]);
    const token = await loadToken(join(HERE, "dark-token.txt"));
    remote = startDarkServer(port, token, {
      status: () => ({
        model: MODEL.name,
        turn: state.turn,
        spent: state.spent,
        budget: state.budget,
        state: state.paused ? `paused: ${state.paused.reason}` : state.stopping ? "stopping" : "playing",
        lastMove: state.lastMove,
        lastSaid: state.lastSaid,
        queued: state.dark.length,
      }),
      speak: (words) => {
        state.dark.push(words);
        say(`[The Dark, remote] will be in the log before turn ${state.turn + 1}.`);
      },
      command: (name) => {
        if (name === "pause") pause("you paused");
        else if (name === "resume") {
          say("▶  resuming");
          void resume();
        } else if (name === "stop") {
          state.stopping = true;
          say("stopping after this turn");
        } else savePending = true;
      },
    });
    for (const ip of lanAddresses()) say(`the Dark's console: http://${ip}:${port}/?t=${token}`);
  }

  // The contestant's mind (mind.md), as every game prompt carries it, right after the rules.
  const mindRead = opt.mind && MODEL.contestant ? readMind(MODEL.contestant) : undefined;
  const mind = mindRead?.text;
  say(mindRead ? `mind: ${MODEL.contestant}'s mind.md, revision ${mindRead.revision}, ${mindRead.text.length} characters` : `mind: none${MODEL.contestant ? "" : ` (${MODEL.name} isn't a contestant)`}`);

  // Model calls go through the ModelProvider port (ADR 21), with the screenshot as an image block (ADR 30, Proposed).
  const provider = createProviders([MODEL.provider])[MODEL.provider]!;
  const earlierRun = opt.continue ? await lastRunLog() : undefined;
  const earlier = earlierRun?.entries ?? [];
  for (const entry of earlier) addLog(entry);
  // Turn numbers carry on from the last run, so the log never has two turn 1s.
  state.turn = Math.max(0, ...earlier.map((e) => Number(/^Turn (\d+)/.exec(e)?.[1] ?? 0)));
  const firstTurn = state.turn;
  state.firstTurn = firstTurn;
  state.lastSavedTurn = firstTurn;
  addLog(earlier.length ? `The run continues, ${new Date().toDateString()}.` : `The run begins, ${new Date().toDateString()}.`);
  if (opt.continue) say(earlier.length ? `continuing: ${earlier.length} log entries from the last run` : "nothing to continue: starting a new log");
  if (!opt.dry) {
    episodeLog = startEpisodeLog({
      firstTurn,
      earlierRunName: earlierRun?.runName,
      notebookRevision: mindRead?.revision,
    });
  }
  if (state.appPath) await activate(state.appPath).catch(() => {});
  await sleep(500);

  let stopReason = "stopped by the operator";
  let fatalError: unknown;
  try {
    while (!state.stopping) {
      if (MAX_TURNS > 0 && state.turn - firstTurn >= MAX_TURNS) {
        stopReason = "turn cap reached";
        break;
      }
      if (state.spent >= state.budget) {
        stopReason = "budget reached";
        say(`budget reached: $${state.spent.toFixed(2)} of $${state.budget.toFixed(2)}`);
        break;
      }
      if (!opt.dry && logChars() > FOLD_AT && state.turn >= state.nextFoldTurn) await fold(provider, mind);

      await ready(win.pid);
      if (state.stopping) break;

      try {
        const found = await findGameWindow(OWNER);
        if (!found) {
          pause("error", "the game window is gone");
          continue;
        }
        win = found;

        if (!opt.dry && (savePending || (SAVE_EVERY > 0 && state.turn - state.lastSavedTurn >= SAVE_EVERY))) {
          const saved = await quickSave(win.pid);
          if (saved.status === "saved") {
            savePending = false;
            state.saveWaiting = false;
            state.lastSavedTurn = state.turn;
            episodeLog?.write(
              { type: "game_saved", turn: state.turn, ...(saved.file ? { file: saved.file } : {}) },
              everyone,
              Math.max(firstTurn + 1, state.turn),
            );
            say(`💾 saved at turn ${state.turn}`);
          } else if (!state.saveWaiting) {
            // The game doesn't save mid-conversation: keep trying each turn until it does.
            state.saveWaiting = true;
            savePending = true;
            say("💾 the game didn't save (probably mid-conversation): trying again each turn");
          }
        }

        state.turn++;
        for (const words of state.dark.splice(0)) {
          addLog(`[The Dark] ${words}`);
          episodeLog?.write({ type: "host_message", text: words }, privateTo(SEAT_ID), state.turn);
        }
        const mark = state.interruptions;

        overlay.send({ type: "state", state: "looking" });
        const shotFile = join(SHOTS, `turn-${pad(state.turn)}.jpg`);
        const shot = { ...(await capture(win, shotFile, MAX_SIDE)), file: shotFile };
        // What the screen says, as a fingerprint: a repeated move only counts as stuck if this stays the same.
        const screenText = (await mac.ocr(shotFile).catch(() => [])).map((l) => l.text).join("\n");
        const screenPrint = createHash("sha1").update(screenText).digest("hex").slice(0, 12);
        if (opt.dry) {
          say(`turn ${state.turn}: captured ${shot.width}×${shot.height} (dry run, no model call)`);
          await sleep(2000);
          continue;
        }
        episodeLog?.write(
          { type: "screen_shown", turn: state.turn, file: basename(shotFile), width: shot.width, height: shot.height },
          privateTo(SEAT_ID),
          state.turn,
        );

        overlay.send({ type: "state", state: "deciding" });
        const smallBase64 = HISTORY > 0 ? await shrink(shotFile, join(SHOTS, `turn-${pad(state.turn)}-small.jpg`), Math.round(MAX_SIDE / 2)) : undefined;
        const history = state.history;
        const started = performance.now();
        const request = buildRequest({ game: GAME, model: MODEL, effort: EFFORT, log: state.log, shot, history, turn: state.turn, mind });
        const message = await provider.complete(request);
        if (smallBase64 !== undefined) state.history = [...state.history, { turn: state.turn, base64: smallBase64 }].slice(-HISTORY);
        const seconds = (performance.now() - started) / 1000;
        const cost = message.costUsd;
        state.spent += cost;
        const u = message.usage;
        say(
          `turn ${state.turn} · ${seconds.toFixed(1)} s · in ${u.input} · cache read ${u.cacheRead} · write ${u.cacheWrite} · out ${u.output} · ${cents(cost)} · total $${state.spent.toFixed(2)}`,
        );
        if (message.thinkingSummary) void writeLine("thinking.jsonl", { turn: state.turn, summary: message.thinkingSummary });
        const record = { turn: state.turn, at: new Date().toISOString(), seconds, usage: u, cost, stop: message.stopReason } as Record<string, unknown>;
        const answer = parseAnswer(message.text, shot.width, shot.height, GAME);
        recordCall("move", request, message, {
          screenshot: basename(shotFile),
          historyTurns: history.map((h) => h.turn),
          ...(typeof answer === "string" ? { error: answer } : {}),
        });

        if (state.turn === firstTurn + 2 && u.cacheRead === 0) {
          void writeLine("turns.jsonl", record);
          episodeLog?.write({ type: "move_dropped", turn: state.turn, why: "no cache reads on turn 2" }, privateTo(SEAT_ID), state.turn);
          pause("error", "no cache reads on turn 2: the prompt prefix changed; fix before playing on");
          continue;
        }
        if (message.stopReason === "refusal") {
          void writeLine("turns.jsonl", { ...record, refusal: true });
          episodeLog?.write({ type: "move_dropped", turn: state.turn, why: "the model declined this turn" }, privateTo(SEAT_ID), state.turn);
          pause("refusal", "the model declined this turn");
          continue;
        }

        if (typeof answer === "string") {
          void writeLine("turns.jsonl", { ...record, unusable: answer, text: message.text });
          addLog(`Turn ${state.turn}: your answer couldn't be used (${answer}). Nothing happened.`);
          episodeLog?.write(
            { type: "move_dropped", turn: state.turn, why: `your answer couldn't be used (${answer})` },
            privateTo(SEAT_ID),
            state.turn,
          );
          if (++state.unusable >= 3) pause("error", "three unusable answers in a row");
          continue;
        }
        state.unusable = 0;
        void writeLine("turns.jsonl", { ...record, remember: answer.remember, say: answer.say, move: answer.move });
        episodeLog?.write({ type: "note_written", turn: state.turn, text: answer.remember }, privateTo(SEAT_ID), state.turn);
        say(`   ${describeMove(answer.move)} — ${answer.remember}`);
        if (answer.say) say(`   🗣  "${answer.say}"`);
        state.lastMove = describeMove(answer.move);
        if (answer.say) state.lastSaid = answer.say;

        // The clip is made while the game's own line finishes, so it is usually ready in time.
        const clipFile = join(VOICE_DIR, `turn-${pad(state.turn)}.mp3`);
        const clip =
          answer.say && SPEAK !== "off" && elevenKey
            ? makeClip({ apiKey: elevenKey, voice: MODEL.voice, text: answer.say, file: clipFile }).catch((err) => {
                say(`⚠  no voice for this line: ${err instanceof Error ? err.message : err}`);
                return undefined;
              })
            : undefined;

        // Never cut a spoken line short: the model decides while the line plays; the move waits for its end.
        if (voice && answer.move.kind !== "wait") {
          const waited = await voice.finished({ quietMs: QUIET_MS, maxMs: VOICE_MAX_MS, stop: () => state.stopping || state.paused !== null });
          if (waited > 300) say(`   …let the voice finish (${(waited / 1000).toFixed(1)} s)`);
          void writeLine("voice.jsonl", { turn: state.turn, waitedMs: waited });
        }

        // Then the contestant's own line, if it has one: game line, its line, then the move.
        const spoken = clip ? await clip : undefined;
        if (spoken && !state.paused && !state.stopping) {
          const onPage = SPEAK === "page" || (SPEAK === "auto" && overlay.listeners() > 0);
          if (onPage) overlay.send({ type: "say", url: `/audio/turn-${pad(state.turn)}.mp3`, text: answer.say, seconds: spoken.seconds, captions: spoken.captions });
          else void playOnMac(clipFile);
          void writeLine("voice.jsonl", { turn: state.turn, said: answer.say, seconds: spoken.seconds, on: onPage ? "page" : "mac" });
          episodeLog?.write(
            { type: "line_spoken", turn: state.turn, text: answer.say, clip: basename(clipFile), seconds: spoken.seconds },
            everyone,
            state.turn,
          );
          await sleep(spoken.seconds * 1000 + 300);
        } else if (answer.say) {
          episodeLog?.write({ type: "line_spoken", turn: state.turn, text: answer.say }, everyone, state.turn);
        }

        await ready(win.pid);
        if (state.stopping) {
          episodeLog?.write({ type: "move_dropped", turn: state.turn, why: "play stopped before your move" }, privateTo(SEAT_ID), state.turn);
          break;
        }
        if (state.interruptions !== mark) {
          addLog(`Turn ${state.turn}. You noted: ${answer.remember}${answer.say ? ` You said aloud: "${answer.say}"` : ""} Play paused before your move, so it wasn't made.`);
          episodeLog?.write({ type: "move_dropped", turn: state.turn, why: "play paused before your move" }, privateTo(SEAT_ID), state.turn);
          continue;
        }

        overlay.send({ type: "state", state: "acting" });
        await act(answer.move, win, shot);
        addLog(logEntry(state.turn, answer));
        episodeLog?.write({ type: "move_made", turn: state.turn, move: answer.move }, everyone, state.turn);
        overlay.send({ type: "rest" });

        state.recentMoves = [...state.recentMoves, `${moveKey(answer.move)}|${screenPrint}`].slice(-6);
        if (state.recentMoves.length === 6 && new Set(state.recentMoves).size === 1) {
          pause("stuck", `the same move six times on an unchanged screen: ${describeMove(answer.move)}`);
          state.recentMoves = [];
        }
        await sleep(SETTLE_MS);
      } catch (err) {
        pause("error", err instanceof Error ? err.message : String(err));
      }
    }

    // Save where the run stops, so the next --continue starts where the contestant's memory ends.
    if (!opt.dry && state.turn > firstTurn) {
      const result = await quickSave(win.pid).catch(() => ({ status: "no save file" as const }));
      if (result.status === "saved") {
        state.lastSavedTurn = state.turn;
        episodeLog?.write(
          { type: "game_saved", turn: state.turn, ...(result.file ? { file: result.file } : {}) },
          everyone,
          state.turn,
        );
        say(`💾 saved at turn ${state.turn}`);
      } else {
        const note = `(The game couldn't be saved here. Its last save is ${lastSaveWords(firstTurn)}, so next time you may find yourself back there.)`;
        addLog(note);
        const why = result.status === "not in front" ? "the game couldn't be brought to the front" : "the game wrote no save, probably mid-conversation";
        episodeLog?.write({ type: "game_saved", turn: state.turn, error: why, note }, everyone, state.turn);
        say(`⚠  not saved: ${why}. Its last save is ${lastSaveWords(firstTurn)}; the log says so for next time`);
      }
    }
  } catch (err) {
    fatalError = err;
  } finally {
    const ending: Ending =
      fatalError !== undefined
        ? { kind: "aborted", reason: fatalError instanceof Error ? fatalError.message : String(fatalError) }
        : { kind: "closed", reason: stopReason };
    episodeLog?.finish(ending);
    episodeLog?.close();
    overlay.send({ type: "state", state: "stopped" });
    say(`stopped after ${state.turn} turns · $${state.spent.toFixed(2)} · run files in ${RUN}`);
    rl.close();
    voice?.close();
    remote?.close();
    overlay.close();
    telemetry.close();
    await Promise.allSettled([...pendingWrites]);
  }
  if (fatalError !== undefined) throw fatalError;
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
