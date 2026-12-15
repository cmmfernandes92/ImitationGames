// A contestant's archive as reflection reads it (ADR 15): records built by the caller from the event log through
// the MatchRecord projection (ADR 27) and each module's wording. A match is read with its aftermath (ADR 28).
// Reading an episode reports it, so the caller can lock its canon flag (ADR 11).

type Rounds = readonly { readonly round: number; readonly lines: readonly string[] }[];

export interface ArchiveEpisode {
  readonly episodeId: string;
  /** The module's name for its game, as the record says it. */
  readonly game: string;
  readonly date: string;
  readonly seatName: string;
  readonly players: readonly string[];
  /** The module's own line on how it ended for this seat; absent when the module writes none. */
  readonly result?: string;
  readonly rounds: Rounds;
  /** A match's aftermath (ADR 28): read after the match's result, as one more round. `cutShort`: it didn't finish. */
  readonly after?: { readonly episodeId: string; readonly rounds: Rounds; readonly cutShort: boolean };
}

/** How long one `read_match` answer may get before it is cut, in characters. */
export const READ_CAP = 30_000;

/** One readable piece of a record: a round of the match, or its aftermath (numbered after the match's last round). */
interface Part {
  readonly round: number;
  readonly label: string;
  readonly lines: readonly string[];
}

const lastRound = (episode: ArchiveEpisode) => Math.max(0, ...episode.rounds.map((r) => r.round));

/** The aftermath's round number: one past the match's last, so a range of rounds reaches it. */
const afterRound = (episode: ArchiveEpisode) => lastRound(episode) + 1;

function partsOf(episode: ArchiveEpisode): Part[] {
  const parts: Part[] = episode.rounds.map((r) => ({ round: r.round, label: r.round === 0 ? "Setup" : `Round ${r.round}`, lines: r.lines }));
  const after = episode.after;
  if (after) {
    const lines = after.rounds.flatMap((r) => r.lines);
    parts.push({ round: afterRound(episode), label: `Aftermath (${after.episodeId})${after.cutShort ? ", cut short: it didn't finish" : ""}`, lines });
  }
  return parts;
}

/**
 * Reading an episode, even its line in the list, locks its canon flag (ADR 11). `onRead` returns false when the
 * episode is no longer canon (switched off since the archive was built): then it isn't shown.
 */
export class Archive {
  readonly episodes: readonly ArchiveEpisode[];
  private readonly onRead: (episodeId: string) => boolean;

  constructor(episodes: readonly ArchiveEpisode[], onRead: (episodeId: string) => boolean = () => true) {
    this.episodes = episodes;
    this.onRead = onRead;
  }

  listMatches(): string {
    const shown = this.episodes.filter((e) => this.onRead(e.episodeId));
    if (!shown.length) return "The archive has no episodes of yours yet.";
    return shown
      .map((e) => {
        const after = e.after ? ` With its aftermath (${e.after.episodeId}${e.after.cutShort ? ", cut short" : ""}), round ${afterRound(e)}.` : "";
        return `- ${e.episodeId}: ${e.game}, ${e.date}. You played ${e.seatName}. Players: ${e.players.join(", ")}.${e.result ? ` ${e.result}` : ""} Rounds 0–${lastRound(e)}.${after}`;
      })
      .join("\n");
  }

  readMatch(id: unknown, from?: unknown, to?: unknown, fromLine?: unknown, cap = READ_CAP): { output: string; error: boolean } {
    const episode = this.episodes.find((e) => e.episodeId === String(id ?? "").trim());
    if (!episode || !this.onRead(episode.episodeId)) return { output: `Error: no episode ${String(id)} in your archive.\n${this.listMatches()}`, error: true };
    const inRange = (round: number) => (typeof from === "number" ? round >= from : true) && (typeof to === "number" ? round <= to : true);
    const parts = partsOf(episode).filter((p) => inRange(p.round));
    const last = lastRound(episode);
    // The result follows the match's last round, before any aftermath.
    const result = episode.result ? `--- Result ---\n${episode.result}` : "";
    let out = "";
    const add = (text: string) => (out += (out ? "\n\n" : "") + text);
    for (const [index, part] of parts.entries()) {
      const skip = index === 0 && typeof fromLine === "number" && part.round === from ? Math.max(0, fromLine - 1) : 0;
      const lines = part.lines.slice(skip);
      const head = `--- ${part.label}${skip ? `, from line ${skip + 1}` : ""} ---`;
      const text = `${head}\n${lines.join("\n")}`;
      if (out && out.length + text.length > cap) return { output: `${out}\n\n[Cut here to keep it readable. Read on with from_round ${part.round}.]`, error: false };
      if (!out && text.length > cap) {
        // A part longer than one read (a gathering is one round) is cut at a line, and says where to go on.
        let kept = head;
        let n = 0;
        while (n < lines.length && kept.length + lines[n]!.length + 1 <= cap) kept += `\n${lines[n++]}`;
        n = Math.max(n, 1);
        if (n === 1 && kept === head) kept += `\n${lines[0]!.slice(0, cap - head.length - 1)}`;
        return { output: `${kept}\n\n[Cut here to keep it readable. Read on with from_round ${part.round}, from_line ${skip + n + 1}.]`, error: false };
      }
      add(text);
      if (part.round === last && result && (typeof to !== "number" || to >= last)) add(result);
    }
    if (!out) return { output: "No rounds in that range.", error: false };
    return { output: out, error: false };
  }
}
