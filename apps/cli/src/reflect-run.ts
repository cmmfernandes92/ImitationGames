// The reflect command's work, apart from argument parsing, so it can be tested with in-memory stores and a scripted
// model (docs/memory/design.md).
import type { ModelEffort } from "@ig/core/domain";
import type { Clock, EventStore, SessionTelemetry, ToolSessionProvider } from "@ig/core/ports";
import { reflectInParallel, type ReflectionJob, type ReflectionOutcome } from "@ig/memory/application";
import type { MemorySessions, NotebookStore } from "@ig/memory/ports";
import { aftermathOf, archiveFor } from "./archive.ts";
import { assertCanon } from "./memory-setup.ts";
import { SEAT_MODELS } from "./seat-models.ts";

export interface ReflectRun {
  readonly store: EventStore;
  readonly memory: NotebookStore & MemorySessions;
  /** The tool-session provider for a provider name; throws if its key is missing. Called before anything is locked. */
  readonly providerFor: (name: string) => unknown;
  readonly telemetry?: SessionTelemetry;
  readonly episodeId: string;
  /** The Match DB and Memory DB paths, for the canon checks. */
  readonly databases: readonly string[];
  readonly clock: Clock;
  readonly runId: string;
  readonly pid: number;
  readonly alive: (pid: number) => boolean;
  readonly costCapUsd: number;
  readonly maxTurns: number;
  /** One effort for every session of this run; absent, each contestant reflects at the effort it played the match with. */
  readonly effort?: ModelEffort;
  /** Where to say what the run decided (for example that an aftermath is reflected on with its match). */
  readonly log?: (line: string) => void;
}

export interface ReflectResult {
  readonly outcomes: readonly ReflectionOutcome[];
  /** Sessions left running by a stopped process, now marked failed. */
  readonly staleFailed: number;
  /** Contestants skipped because they already completed a reflection on this episode. */
  readonly done: readonly string[];
}

export async function reflectEpisode(asked: ReflectRun): Promise<ReflectResult> {
  const named = asked.store.getEpisode(asked.episodeId);
  if (!named) throw new Error(`no episode ${asked.episodeId}`);
  // A match and its aftermath are reflected on together (ADR 28): asked for either, the run is about the match.
  const matchId = named.linkedTo ?? named.episodeId;
  if (named.linkedTo) asked.log?.(`${asked.episodeId} is the aftermath of ${matchId}: reflecting on it with its match.`);
  const run = { ...asked, episodeId: matchId };
  const episode = run.store.getEpisode(matchId);
  if (!episode) throw new Error(`no episode ${matchId}`);
  const running = run.store.listEpisodes().find((e) => e.linkedTo === matchId && e.status === "running");
  if (running) throw new Error(`${running.episodeId}, the aftermath of ${matchId}, is still running: let it end, or close it with npm run episodes -- close ${running.episodeId}`);
  if (episode.status !== "ended") throw new Error(`${matchId} hasn't ended`);
  if (!episode.canon) throw new Error(`${matchId} isn't canon: npm run canon -- ${matchId} on`);
  assertCanon({ moduleId: episode.moduleId, rulesetVersion: episode.rulesetVersion, seats: episode.seats, setup: episode.setup, databases: run.databases });

  const staleFailed = run.memory.failStale(run.alive, run.clock.now());
  const episodes = run.store.listEpisodes();
  const ai = episode.seats.filter((s) => s.agentKind === "ai" && s.binding);
  // Decided per contestant: the match, its aftermath, or both still need a completed session (a session covers both).
  const need = new Map(
    ai.map((seat) => {
      const after = aftermathOf(episodes, matchId, seat.contestantId);
      const matchDone = run.memory.completed(seat.contestantId, matchId);
      const afterDone = !after || run.memory.completed(seat.contestantId, after.episodeId);
      return [seat.contestantId, matchDone && afterDone ? undefined : { onlyAftermath: matchDone && !afterDone }] as const;
    }),
  );
  const done = ai.filter((s) => !need.get(s.contestantId)).map((s) => s.contestantId);
  const seats = ai.filter((s) => need.get(s.contestantId));
  if (!seats.length) return { outcomes: [], staleFailed, done };

  // Everything that can fail before a model is called (keys, adapters, archives) happens before the lock.
  const jobs: ReflectionJob[] = seats.map((seat) => {
    const binding = seat.binding!;
    const effort = run.effort ?? binding.effort;
    const provider = run.providerFor(binding.provider) as Partial<ToolSessionProvider> & { name?: string };
    if (typeof provider?.startToolSession !== "function") throw new Error(`the ${binding.provider} adapter has no tool sessions`);
    const sessionId = `${run.runId}-${seat.contestantId}`;
    const archive = archiveFor(run.store, seat.contestantId, sessionId);
    const target = archive.episodes.find((e) => e.episodeId === matchId);
    if (!target) throw new Error(`${run.episodeId} is missing from ${seat.contestantId}'s archive`);
    return {
      sessionId,
      contestantId: seat.contestantId,
      contestantName: SEAT_MODELS[binding.model]?.alias ?? seat.displayName,
      episode: target,
      archive,
      provider: provider as ToolSessionProvider,
      model: binding.model,
      ...(effort ? { effort } : {}),
      ...(need.get(seat.contestantId)?.onlyAftermath ? { onlyAftermath: true } : {}),
    };
  });

  // The canon check and the lock happen once, just before the sessions start (ADR 11), naming a real session.
  if (!run.store.lockCanon(run.episodeId, jobs[0]!.sessionId)) throw new Error(`${run.episodeId} stopped being canon`);
  const outcomes = await reflectInParallel(jobs, {
    notebook: run.memory,
    sessions: run.memory,
    clock: run.clock,
    ...(run.telemetry ? { telemetry: run.telemetry } : {}),
    pid: run.pid,
    costCapUsd: run.costCapUsd,
    maxTurns: run.maxTurns,
  });
  return { outcomes, staleFailed, done };
}
