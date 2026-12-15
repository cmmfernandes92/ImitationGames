// What every episode command shares about memory (docs/memory/design.md): loading each contestant's mind, the canon
// checks (run whenever canon is switched on), and which modules the CLI knows, so memory code never imports a game.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { PromptKit } from "@ig/core/application";
import type { Seat, SeatId } from "@ig/core/domain";
import type { EpisodeSetup, EventStore, NotebookReader } from "@ig/core/ports";
import { createSqliteNotebookReader } from "@ig/adapters/sqlite-memory-store";
import { discoElysiumRecordKit } from "@ig/disco-elysium";
import { hungerGamesPromptKit } from "@ig/hunger-games/prompt";
import { parseConfig as parseTownHallConfig } from "@ig/town-hall";
import { townHallPromptKit } from "@ig/town-hall/prompt";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { hasConsent } from "./consents.ts";
import { PEOPLE } from "./people.ts";

export const DEFAULT_NOTEBOOK_DB = "data/memory.db";

/** The modules the CLI can rebuild a record kit for, from a stored episode's config and seats. */
export const MODULES: Readonly<
  Record<
    string,
    {
      readonly game: string;
      readonly kit: (config: unknown, seats: readonly SeatId[]) => Pick<PromptKit, "describe" | "resultLine">;
      readonly beforeAdr27: readonly string[];
    }
  >
> = {
  // Rulesets played before ADR 27: their labels promised privacy with no time limit, so their episodes can never be
  // canon. Every later version can (a refusal list, so a future version bump locks nothing out).
  werewolf: { game: "Werewolf", kit: (config, seats) => werewolfPromptKit(config as never, seats), beforeAdr27: ["werewolf-v1", "werewolf-v2"] },
  "hunger-games": { game: "Hunger Games", kit: (config) => hungerGamesPromptKit(config as never), beforeAdr27: ["hunger-games-v1"] },
  // The social module (ADR 28): everything in it is public, so no ruleset of it ever promised privacy.
  "town-hall": { game: "Town hall", kit: (config, seats) => townHallPromptKit(parseTownHallConfig(config), seats), beforeAdr27: [] },
  // Outside game played through the screen harness (ADR 30): record-only, no engine.
  "disco-elysium": { game: "Disco Elysium", kit: () => discoElysiumRecordKit(), beforeAdr27: [] },
};

export interface LoadedMinds {
  /** The seats, each AI seat with the notebook revision whose mind it loaded (ADR 17). */
  readonly seats: readonly Seat[];
  readonly minds: Readonly<Record<SeatId, string>>;
  /** Minds came from files (--minds), not the Memory DB: a playtest override. */
  readonly override: boolean;
  /** The Memory DB file doesn't exist (yet), so nobody has a mind: said in the match's opening line. */
  readonly noNotebookDb?: string;
}

/**
 * Each AI seat's mind: from the Memory DB by contestant (read-only), or with `--minds <dir>` from `<dir>/<seat id>.md`
 * as a playtest override.
 */
export function loadMinds(seats: readonly Seat[], options: { readonly notebookDb: string; readonly mindsDir?: string | undefined }): LoadedMinds {
  if (options.mindsDir) {
    if (!existsSync(options.mindsDir)) throw new Error(`--minds: no folder ${options.mindsDir}`);
    const minds: Record<SeatId, string> = {};
    for (const seat of seats) {
      const file = join(options.mindsDir, `${seat.seatId}.md`);
      if (existsSync(file)) minds[seat.seatId] = readFileSync(file, "utf8").trim();
    }
    return { seats, minds, override: true };
  }
  const reader = createSqliteNotebookReader(options.notebookDb);
  try {
    return { ...readMinds(seats, reader), override: false, ...(reader.exists ? {} : { noNotebookDb: options.notebookDb }) };
  } finally {
    reader.close();
  }
}

export function readMinds(seats: readonly Seat[], reader: NotebookReader): { seats: Seat[]; minds: Record<SeatId, string> } {
  const minds: Record<SeatId, string> = {};
  const withRevisions = seats.map((seat) => {
    if (seat.agentKind !== "ai") return seat;
    const mind = reader.mind(seat.contestantId);
    if (!mind) return seat;
    minds[seat.seatId] = mind.text;
    return { ...seat, notebookRevision: mind.revision };
  });
  return { seats: withRevisions, minds };
}

/** A path with links resolved, even when the file doesn't exist yet (its folder is resolved instead). */
function real(path: string): string {
  const full = resolve(path);
  try {
    return realpathSync(full);
  } catch {
    try {
      return join(realpathSync(dirname(full)), basename(full));
    } catch {
      return full;
    }
  }
}

/**
 * Whether a path is a scratch file, outside the project's `data/` folder (where the real databases live). Links are
 * resolved and case is ignored, as the Mac's disk ignores it: `Data/match.db` is the real database.
 */
export function isScratch(path: string): boolean {
  if (path === ":memory:") return true;
  const rel = relative(real("data").toLowerCase(), real(path).toLowerCase());
  return rel.startsWith("..") || isAbsolute(rel);
}

/** Whether a run's databases are all scratch, all real, or a mix (refused for canon: a test match could write real notebooks). */
export function databasesMode(paths: readonly string[]): "scratch" | "real" | "mixed" {
  const scratch = paths.filter(isScratch).length;
  return scratch === paths.length ? "scratch" : scratch === 0 ? "real" : "mixed";
}

/**
 * Why an episode can't be canon (docs/memory/design.md). The same checks run when canon is set at the start and
 * when it is switched on later. Unconsented models pass only when every database is a scratch file (test runs).
 */
export function canonProblems(input: {
  readonly moduleId: string;
  readonly rulesetVersion: string;
  readonly seats: readonly Seat[];
  readonly setup?: EpisodeSetup | undefined;
  /** The Match DB and Memory DB paths: all scratch, or none. */
  readonly databases: readonly string[];
}): string[] {
  const problems: string[] = [];
  const mode = databasesMode(input.databases);
  if (mode === "mixed") problems.push(`the databases mix scratch and real files (${input.databases.join(", ")}): use both under data/ or neither`);
  const scratch = mode === "scratch";
  const module = MODULES[input.moduleId];
  if (!module) problems.push(`no module ${input.moduleId} in the CLI`);
  else if (module.beforeAdr27.includes(input.rulesetVersion)) problems.push(`ruleset ${input.rulesetVersion} was played before ADR 27: its labels promised privacy with no time limit`);
  const counts = new Map<string, number>();
  for (const seat of input.seats) counts.set(seat.contestantId, (counts.get(seat.contestantId) ?? 0) + 1);
  for (const [contestant, n] of counts) if (n > 1) problems.push(`${contestant} has ${n} seats; a canon episode gives each contestant one`);
  for (const seat of input.seats) {
    if (seat.agentKind === "ai") {
      if (!seat.binding) problems.push(`${seat.seatId} has no model binding`);
      else if (!hasConsent(seat.contestantId, seat.binding.model) && !scratch) problems.push(`${seat.contestantId} has no recorded consent for ${seat.binding.model}`);
    } else if (seat.agentKind === "human") {
      const person = PEOPLE[seat.contestantId];
      if (!person) problems.push(`${seat.contestantId} is not a known person in the cast table`);
      else if (person.test && !scratch) problems.push(`${seat.contestantId} is a test person and can't be canon on the real databases`);
    }
    if (seat.puppetmaster !== undefined) {
      const puppetmaster = PEOPLE[seat.puppetmaster];
      if (!puppetmaster) problems.push(`${seat.seatId}'s puppetmaster ${seat.puppetmaster} is not a known person in the cast table`);
      else if (puppetmaster.test && !scratch) problems.push(`${seat.seatId}'s puppetmaster ${seat.puppetmaster} is a test person and can't be canon on the real databases`);
    }
  }
  if (input.setup?.mindsOverride) problems.push("minds were loaded from files (--minds), not the Memory DB");
  return problems;
}

/** Throws with every problem when an episode can't be canon. */
export function assertCanon(input: Parameters<typeof canonProblems>[0]): void {
  const problems = canonProblems(input);
  if (problems.length) throw new Error(`can't be canon:\n- ${problems.join("\n- ")}`);
}

/** Switches canon on or off for an ended episode, running the canon checks before switching it on (ADR 11). */
export function setCanonChecked(store: EventStore, episodeId: string, on: boolean, databases: readonly string[]): void {
  const episode = store.getEpisode(episodeId);
  if (!episode) throw new Error(`no episode ${episodeId}`);
  if (episode.linkedTo) throw new Error(`${episodeId} follows the canon flag of its match (ADR 11): npm run canon -- ${episode.linkedTo} ${on ? "on" : "off"}`);
  if (on) {
    if (episode.status !== "ended") throw new Error(`${episodeId} hasn't ended; set canon at the start with --canon`);
    assertCanon({ moduleId: episode.moduleId, rulesetVersion: episode.rulesetVersion, seats: episode.seats, setup: episode.setup, databases });
    // Its aftermath comes with it (ADR 11, ADR 28), so it must pass the same checks.
    for (const linked of store.listEpisodes().filter((e) => e.linkedTo === episodeId)) {
      const problems = canonProblems({ moduleId: linked.moduleId, rulesetVersion: linked.rulesetVersion, seats: linked.seats, setup: linked.setup, databases });
      if (problems.length) throw new Error(`can't be canon: its aftermath ${linked.episodeId} fails:\n- ${problems.join("\n- ")}`);
    }
  }
  store.setCanon(episodeId, on);
}
