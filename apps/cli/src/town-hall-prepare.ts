// Preparing a town hall (ADR 28): everything that needs the cast, consent, canon checks, minds or another episode's
// record, done here in the CLI, where that knowledge lives. The Game Server runs `town-hall prepare --json` and
// hosts what comes back; `town-hall run` and `--aftermath` use it in-process. Every failure is a named problem.
import type { ModelBinding, ModelEffort, Seat } from "@ig/core/domain";
import type { EventStore, PreparationProblem, PreparedEpisode } from "@ig/core/ports";
import { missingKeys } from "@ig/adapters/providers";
import { parseConfig, townHall } from "@ig/town-hall";
import { recordText } from "./archive.ts";
import { townHallCastNote } from "./cast-note.ts";
import { hasConsent } from "./consents.ts";
import { canonProblems, databasesMode, loadMinds, MODULES } from "./memory-setup.ts";
import { BODIES, EFFORTS, SEAT_MODELS } from "./seat-models.ts";

/** The host's name and the place, as the town hall's prompts say them. Worldbuilding, not software (ADR 28). */
export const HOST_NAME = "The Dark";
export const PLACE = "The Dark's space: a vast hall that keeps rebuilding itself, arcades and then shattered slabs, on a wet black floor, each of you in your orb, in a shallow half circle";

export interface TownHallRequest {
  readonly kind: "gathering" | "aftermath";
  /** A gathering: contestant ids, in the order they sit and speak. */
  readonly cast?: readonly string[];
  /** An aftermath: the match it follows. */
  readonly after?: string;
  /** An aftermath: seat ids to leave out entirely (no seat, no mind, no record, no orb words). */
  readonly without?: readonly string[];
  /** An aftermath: `<seat id>=<effort>` for seats that shouldn't keep their match's effort (ADR 25). */
  readonly efforts?: readonly string[];
  /** On the Game Server: every human seat is a listening seat (no seat channel yet, ADR 19). */
  readonly listenHumans?: boolean;
  readonly floor?: "moderated" | "in-turn";
  /** In turn: switch to moderated once everyone has spoken (the Game Server's aftermath default). */
  readonly thenModerated?: boolean;
  readonly opening?: string;
  /** How many turns of speech before it closes (the turn budget, stated in the prompts). */
  readonly turns?: number;
  /** A gathering: count it for memory from the start. An aftermath follows its match's flag (ADR 11). */
  readonly canon?: boolean;
  /** Scripted speakers instead of models: no keys, no consent, no cost. */
  readonly scripted?: boolean;
  readonly db: string;
  readonly notebookDb: string;
  /** A playtest override (--minds): each seat's mind from `<dir>/<seat id>.md` instead of the Memory DB. Never canon. */
  readonly mindsDir?: string;
}

/** The model a contestant plays as: the first seat model with that contestant id. */
function modelOf(contestantId: string): string | undefined {
  return Object.entries(SEAT_MODELS).find(([, m]) => m.contestantId === contestantId)?.[0];
}

function castSeats(cast: readonly string[], scripted: boolean, problems: PreparationProblem[]): Seat[] {
  const seen = new Set<string>();
  return cast.flatMap((contestantId): Seat[] => {
    if (seen.has(contestantId)) {
      problems.push({ check: "cast", who: contestantId, message: `${contestantId} is listed twice: each contestant has one seat` });
      return [];
    }
    seen.add(contestantId);
    const model = modelOf(contestantId);
    if (!model) {
      problems.push({ check: "cast", who: contestantId, message: `no model plays as ${contestantId} (known: ${[...new Set(Object.values(SEAT_MODELS).map((m) => m.contestantId))].join(", ")})` });
      return [];
    }
    const m = SEAT_MODELS[model]!;
    if (scripted) return [{ seatId: contestantId, contestantId, displayName: m.alias, agentKind: "scripted" }];
    const binding: ModelBinding = { provider: m.provider, model, ...(m.effort ? { effort: m.effort } : {}) };
    return [{ seatId: contestantId, contestantId, displayName: m.alias, agentKind: "ai", binding }];
  });
}

/** An aftermath's seats with the efforts --effort gives them; the others keep their match's. */
function withEfforts(seats: readonly Seat[], efforts: readonly string[], problems: PreparationProblem[]): Seat[] {
  const chosen = new Map<string, ModelEffort>();
  for (const pair of efforts) {
    const [seatId = "", effort = "", ...rest] = pair.split("=").map((s) => s.trim());
    const seat = seats.find((s) => s.seatId === seatId);
    if (rest.length || !EFFORTS.includes(effort as ModelEffort)) problems.push({ check: "cast", who: seatId || pair, message: `--effort ${pair}: use <seat id>=<effort>, where effort is one of ${EFFORTS.join(", ")}` });
    else if (!seat) problems.push({ check: "cast", who: seatId, message: `--effort: no seat ${seatId} in this aftermath (seats: ${seats.map((s) => s.seatId).join(", ")})` });
    else if (seat.agentKind === "human") problems.push({ check: "cast", who: seatId, message: `--effort: ${seatId} is a person, not a model` });
    else chosen.set(seatId, effort as ModelEffort);
  }
  return seats.map((s) => {
    const effort = chosen.get(s.seatId);
    return effort && s.binding ? { ...s, binding: { ...s.binding, effort } } : s;
  });
}

/** Prepares a town hall, or says exactly why it can't be: which check, about whom, and why. */
export function prepareTownHall(store: EventStore, request: TownHallRequest): PreparedEpisode {
  const problems: PreparationProblem[] = [];
  let seats: Seat[] = [];
  let match: { episodeId: string; game: string; records: Record<string, string> } | undefined;
  let canon = false;
  let linkedTo: string | undefined;

  if (request.kind === "gathering") {
    if (request.after) problems.push({ check: "config", message: "a gathering follows no match: drop --after" });
    if (request.without?.length) problems.push({ check: "config", message: "--without is for an aftermath: only an aftermath has seats from a match" });
    if (request.efforts?.length) problems.push({ check: "config", message: "--effort is for an aftermath: a gathering's cast plays at each model's default" });
    if (!request.cast?.length) problems.push({ check: "cast", message: "a gathering needs a cast: --cast fable,opus,…" });
    seats = castSeats(request.cast ?? [], request.scripted === true, problems);
    canon = request.canon === true;
  } else {
    const matchId = request.after;
    if (request.cast?.length) problems.push({ check: "config", message: "an aftermath's cast is its match's: drop --cast" });
    const episode = matchId ? store.getEpisode(matchId) : undefined;
    const module = episode ? MODULES[episode.moduleId] : undefined;
    if (!matchId) problems.push({ check: "match", message: "an aftermath needs its match: --after <match id>" });
    else if (!episode) problems.push({ check: "match", who: matchId, message: `no episode ${matchId} in ${request.db}` });
    else if (episode.linkedTo || episode.moduleId === townHall.id) problems.push({ check: "match", who: matchId, message: `${matchId} isn't a match: an aftermath follows a game` });
    else if (episode.status !== "ended") problems.push({ check: "match", who: matchId, message: `${matchId} hasn't ended` });
    else if (episode.ending?.kind === "aborted") problems.push({ check: "match", who: matchId, message: `${matchId} was aborted (${episode.ending.reason}): there is no whole match to talk about` });
    else if (!module) problems.push({ check: "match", who: matchId, message: `the CLI doesn't know module ${episode.moduleId}` });
    else if (module.beforeAdr27.includes(episode.rulesetVersion)) problems.push({ check: "match", who: matchId, message: `${matchId} was played on ${episode.rulesetVersion}, before ADR 27: its labels promised its private moves stay private, so its record can't be opened` });
    else if (store.listEpisodes().some((e) => e.linkedTo === matchId && !(e.status === "ended" && e.ending?.kind === "aborted"))) {
      problems.push({ check: "match", who: matchId, message: `${matchId} already has an aftermath; a new one is allowed only when the earlier ones were cut short` });
    }
    else {
      // Everyone who played, a human seat included, unless left out with --without.
      const without = [...new Set((request.without ?? []).map((s) => s.trim()).filter(Boolean))];
      const matchSeatIds = new Set(episode.seats.map((s) => s.seatId));
      for (const id of without) {
        if (!matchSeatIds.has(id)) {
          problems.push({ check: "cast", who: id, message: `--without: no seat ${id} in ${matchId} (seats: ${episode.seats.map((s) => s.seatId).join(", ")})` });
        }
      }
      const excluded = new Set(without);
      const kept = episode.seats.filter((s) => !excluded.has(s.seatId));
      if (!kept.length) problems.push({ check: "cast", message: "--without leaves nobody in the aftermath" });
      seats = kept.map((s) => (request.scripted && s.agentKind !== "human" ? { seatId: s.seatId, contestantId: s.contestantId, displayName: s.displayName, agentKind: "scripted" } : { ...s }));
      seats = withEfforts(seats, request.efforts ?? [], problems);
      const records: Record<string, string> = {};
      for (const seat of seats) {
        const text = recordText(store, episode, seat.seatId);
        if (text) records[seat.seatId] = text;
        else problems.push({ check: "match", who: seat.seatId, message: `no record of ${matchId} for ${seat.seatId}` });
      }
      match = { episodeId: matchId, game: module.game, records };
      canon = episode.canon === true;
      linkedTo = matchId;
    }
  }

  const ai = seats.filter((s) => s.agentKind === "ai");
  for (const { provider, variable } of missingKeys(ai.flatMap((s) => (s.binding ? [s.binding.provider] : [])))) {
    problems.push({ check: "keys", who: variable, message: `${variable} is not set, and ${provider} plays a seat (put it in .env at the repo root)` });
  }
  // Consent is checked whenever the real databases are used, canon or not; scratch databases are the testing exemption.
  if (databasesMode([request.db, request.notebookDb]) !== "scratch") {
    for (const seat of ai) {
      if (seat.binding && !hasConsent(seat.contestantId, seat.binding.model)) problems.push({ check: "consent", who: seat.contestantId, message: `${seat.contestantId} has no recorded consent for ${seat.binding.model}` });
    }
  }
  if (canon && request.mindsDir) problems.push({ check: "canon", message: "minds were loaded from files (--minds), not the Memory DB" });
  if (canon && seats.length) {
    for (const message of canonProblems({ moduleId: townHall.id, rulesetVersion: townHall.rulesetVersion, seats, databases: [request.db, request.notebookDb] })) {
      if (message.includes("consent")) continue; // said above
      const who = seats.find((s) => message.startsWith(`${s.contestantId} `) || message.startsWith(`${s.seatId} `) || message.startsWith(`${s.seatId}'s `));
      problems.push({ check: "canon", ...(who ? { who: who.contestantId } : {}), message });
    }
  }

  const listening = request.listenHumans ? seats.filter((s) => s.agentKind === "human").map((s) => s.seatId) : [];
  const bodies = Object.fromEntries(seats.flatMap((s) => (BODIES[s.contestantId] ? [[s.seatId, BODIES[s.contestantId]!]] : [])));
  const configInput = {
    kind: request.kind,
    hostName: HOST_NAME,
    place: PLACE,
    ...(request.opening ? { opening: request.opening } : {}),
    ...(request.floor ? { floor: request.floor } : {}),
    ...(request.thenModerated ? { then: "moderated" } : {}),
    ...(listening.length ? { listening } : {}),
    ...(request.turns ? { budget: request.turns } : {}),
    bodies,
    ...(match ? { match } : {}),
  };
  let config: unknown;
  try {
    config = parseConfig(configInput);
  } catch (error) {
    if (!problems.some((p) => p.check === "match")) problems.push({ check: "config", message: error instanceof Error ? error.message : String(error) });
  }

  let minds: Record<string, { text: string; revision: number }> = {};
  if (!problems.length && ai.length) {
    try {
      const loaded = loadMinds(seats, { notebookDb: request.notebookDb, mindsDir: request.mindsDir });
      seats = [...loaded.seats];
      minds = Object.fromEntries(seats.flatMap((s) => (loaded.minds[s.seatId] !== undefined ? [[s.seatId, { text: loaded.minds[s.seatId]!, revision: s.notebookRevision ?? 0 }]] : [])));
    } catch (error) {
      problems.push({ check: "minds", who: request.notebookDb, message: `the Memory DB can't be read: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    moduleId: townHall.id,
    config,
    seats,
    minds,
    contestantNames: Object.fromEntries(ai.map((s) => [s.seatId, (s.binding && SEAT_MODELS[s.binding.model]?.name) ?? s.displayName])),
    castNote: townHallCastNote(seats, listening),
    canon,
    ...(linkedTo ? { linkedTo } : {}),
  };
}

/** Problems as lines a person can act on: the check, whom it concerns, and why. */
export function problemLines(problems: readonly PreparationProblem[]): string[] {
  return problems.map((p) => `${p.check}${p.who ? ` (${p.who})` : ""}: ${p.message}`);
}
