/**
 * The Game Server's town hall (ADR 28): the CLI prepares it (cast, consent and canon checks, minds, an aftermath's
 * records) and prints the setup as JSON; the server checks it and hosts the episode, with the operator as host on
 * the host channel. The server never opens the Memory DB.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { PreparationProblem, PreparedEpisode } from "@ig/core/ports";

const CLI = fileURLToPath(new URL("../../cli/src/town-hall.ts", import.meta.url));

export interface TownHallArgs {
  readonly kind: "gathering" | "aftermath";
  readonly cast?: string;
  readonly after?: string;
  readonly without?: readonly string[];
  readonly efforts?: readonly string[];
  readonly floor?: "moderated" | "in-turn";
  readonly canon: boolean;
  readonly opening?: string;
  readonly turns?: number;
  readonly scripted: boolean;
  readonly db: string;
  readonly notebookDb?: string;
}

/** The CLI's arguments for `town-hall prepare`. An aftermath on the server runs in turn, then the host carries on. */
export function prepareArgs(args: TownHallArgs): string[] {
  return [
    CLI,
    "prepare",
    "--json",
    "--kind",
    args.kind,
    ...(args.cast ? ["--cast", args.cast] : []),
    ...(args.after ? ["--after", args.after] : []),
    ...(args.without ?? []).flatMap((s) => ["--without", s]),
    ...(args.efforts ?? []).flatMap((e) => ["--effort", e]),
    "--listen-humans",
    ...(args.floor ? ["--floor", args.floor] : []),
    ...(args.kind === "aftermath" && args.floor !== "moderated" ? ["--then-moderated"] : []),
    ...(args.canon ? ["--canon"] : []),
    ...(args.opening ? ["--opening", args.opening] : []),
    ...(args.turns ? ["--turns", String(args.turns)] : []),
    ...(args.scripted ? ["--scripted"] : []),
    "--db",
    args.db,
    ...(args.notebookDb ? ["--notebook-db", args.notebookDb] : []),
  ];
}

/** Checks the shape the CLI printed, so a broken or old CLI fails here, by name, not later in the run. */
export function checkPrepared(value: unknown): PreparedEpisode {
  const v = value as Partial<{ ok: boolean; problems: unknown; moduleId: unknown; seats: unknown; minds: unknown; contestantNames: unknown; canon: unknown }> | null;
  if (!v || typeof v !== "object" || typeof v.ok !== "boolean") throw new Error("town-hall prepare printed something that isn't a prepared episode");
  if (!v.ok) {
    if (!Array.isArray(v.problems)) throw new Error("town-hall prepare failed without saying why");
    return value as PreparedEpisode;
  }
  if (v.moduleId !== "town-hall" || !Array.isArray(v.seats) || typeof v.minds !== "object" || typeof v.contestantNames !== "object" || typeof v.canon !== "boolean") {
    throw new Error("town-hall prepare printed a setup with missing fields (moduleId, seats, minds, contestantNames, canon)");
  }
  return value as PreparedEpisode;
}

/** Runs `town-hall prepare` in a child process and reads the one JSON object it prints. */
export function prepareTownHall(args: TownHallArgs): Promise<PreparedEpisode> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, prepareArgs(args), { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", () => {
      const line = out.trim().split("\n").at(-1);
      if (!line) return reject(new Error(`town-hall prepare printed nothing${err.trim() ? `: ${err.trim()}` : ""}`));
      try {
        resolve(checkPrepared(JSON.parse(line)));
      } catch (error) {
        reject(error instanceof SyntaxError ? new Error(`town-hall prepare printed something that isn't JSON: ${line.slice(0, 200)}`) : error);
      }
    });
  });
}

/** Problems as lines the operator can act on. */
export const problemLines = (problems: readonly PreparationProblem[]): string[] => problems.map((p) => `${p.check}${p.who ? ` (${p.who})` : ""}: ${p.message}`);
