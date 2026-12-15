// A contestant's archive for reflection (ADR 15): every ended canon episode it played, read through the MatchRecord
// projection (ADR 27) in its module's own words. A match carries its aftermath (ADR 28), which isn't listed on its
// own. Only the composition root knows the modules (ADR 2).
import { matchRecord, seatNames } from "@ig/core/application";
import type { EpisodeRecord, EventStore } from "@ig/core/ports";
import { Archive, type ArchiveEpisode } from "@ig/memory/application";
import { MODULES } from "./memory-setup.ts";

/** One seat's record of an episode: what it saw, plus what opened after it, in the module's words. */
function recordOfSeat(store: EventStore, e: EpisodeRecord, seatId: string): ArchiveEpisode | undefined {
  const module = MODULES[e.moduleId];
  const seat = e.seats.find((s) => s.seatId === seatId);
  if (!module || !seat) return undefined;
  const kit = module.kit(e.config, e.seats.map((s) => s.seatId));
  const events = store.readEvents(e.episodeId);
  const result = e.ending && kit.resultLine ? kit.resultLine(e.ending, seat.seatId, seatNames(events)) : undefined;
  return {
    episodeId: e.episodeId,
    game: module.game,
    date: e.createdAt.slice(0, 10),
    seatName: seat.displayName,
    players: e.seats.map((s) => s.displayName),
    ...(result ? { result } : {}),
    rounds: matchRecord(events, seat.seatId, (envelope, self, names, context) => kit.describe(envelope, self, names, context)),
  };
}

/** A contestant's record of an episode: its seat's (a canon episode gives each contestant one seat). */
function recordOf(store: EventStore, e: EpisodeRecord, contestantId: string): ArchiveEpisode | undefined {
  const seat = e.seats.find((s) => s.contestantId === contestantId);
  return seat ? recordOfSeat(store, e, seat.seatId) : undefined;
}

/**
 * The aftermath of a match that this contestant sat in (ADR 28): the latest one that finished, or, when every one
 * was cut short (a new one is allowed then), the latest of those.
 */
export function aftermathOf(episodes: readonly EpisodeRecord[], matchId: string, contestantId?: string): EpisodeRecord | undefined {
  const ended = episodes
    .filter((a) => a.linkedTo === matchId && a.status === "ended" && (!contestantId || a.seats.some((s) => s.contestantId === contestantId)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return ended.filter((a) => a.ending?.kind !== "aborted").at(-1) ?? ended.at(-1);
}

export function episodesOf(store: EventStore, contestantId: string): ArchiveEpisode[] {
  const all = store.listEpisodes();
  return all
    .filter((e) => e.canon && e.status === "ended" && !e.linkedTo && e.seats.some((s) => s.contestantId === contestantId))
    .flatMap((e): ArchiveEpisode[] => {
      const record = recordOf(store, e, contestantId);
      if (!record) return [];
      const linked = aftermathOf(all, e.episodeId, contestantId);
      const after = linked ? recordOf(store, linked, contestantId) : undefined;
      return [after && linked ? { ...record, after: { episodeId: linked.episodeId, rounds: after.rounds, cutShort: linked.ending?.kind === "aborted" } } : record];
    });
}

/** The archive a contestant's reflection reads; reading an episode locks its canon flag, and one no longer canon isn't shown (ADR 11). */
export function archiveFor(store: EventStore, contestantId: string, sessionId: string): Archive {
  return new Archive(episodesOf(store, contestantId), (episodeId) => store.lockCanon(episodeId, sessionId));
}

/**
 * One seat's whole record of an episode as text, round by round, with the module's result line: what an aftermath
 * copies in for that seat when it starts (ADR 28). Undefined when the CLI doesn't know the module or the seat.
 */
export function recordText(store: EventStore, episode: EpisodeRecord, seatId: string): string | undefined {
  // By seat, never by contestant: in a test table one contestant holds several seats, each with its own view (ADR 27).
  const record = recordOfSeat(store, episode, seatId);
  if (!record) return undefined;
  const rounds = record.rounds.map((r) => `--- ${r.round === 0 ? "Setup" : `Round ${r.round}`} ---\n${r.lines.join("\n")}`);
  return [...rounds, ...(record.result ? [`--- Result ---\n${record.result}`] : [])].join("\n\n");
}
