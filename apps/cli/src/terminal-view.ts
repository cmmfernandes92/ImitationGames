// Terminal output for a live match: start line and per-event filtering so a human player or
// puppetmaster at the terminal never sees another seat's role before roles_revealed (ADR 22, ADR 33).
import { isVisibleTo, matchLogLine, seatNames, type EventDescriber, type PromptKit, type SeatNames } from "@ig/core/application";
import type { EventEnvelope, ModelEffort, SeatId } from "@ig/core/domain";

export interface StartLineOptions {
  readonly episodeId: string;
  readonly who: string;
  readonly mixBase: string;
  readonly seatPins: Readonly<Record<SeatId, string>>;
  readonly effort: ModelEffort | undefined;
  readonly memory: string;
  readonly seed: string;
  readonly cap: string;
  /** The seat watched at this terminal (human player or guided seat), if any. */
  readonly viewer?: SeatId;
}

/**
 * Formats the match's opening line(s). When a human or puppetmaster is at the terminal (`viewer`),
 * other seats' fixed role pins are omitted so no role leaks; only `viewer`'s own pin is shown if set.
 */
export function formatStartLines(options: StartLineOptions): string[] {
  const { episodeId, who, mixBase, seatPins, effort, memory, seed, cap, viewer } = options;
  let pinsNote = "";
  if (viewer) {
    const ownPin = seatPins[viewer];
    if (ownPin) pinsNote = `, your role is fixed: ${ownPin}`;
  } else if (Object.keys(seatPins).length) {
    pinsNote = `, fixed roles: ${Object.entries(seatPins).map(([s, r]) => `${s}=${r}`).join(" ")}`;
  }
  const mix = `${mixBase}${pinsNote}`;
  const lines = [`${episodeId}: ${who}, ${mix}, effort ${effort ?? "default"}, ${memory}, seed ${seed}, ${cap}\n`];
  if (viewer) lines.push(`You see exactly what ${viewer} sees. The full log is written to data/logs when the match ends.\n`);
  return lines;
}

export interface TerminalViewOptions {
  /** The seat watched at this terminal (human player or guided seat), if any. */
  readonly viewer?: SeatId;
  readonly kit: PromptKit;
  readonly describe: EventDescriber;
  readonly quiet?: boolean;
  readonly print?: (line: string) => void;
}

/**
 * Builds the `onEvent` handler for the CLI terminal. When `viewer` is set, only events visible to
 * that seat are printed (in the AI players' own `kit.describe` wording), plus the end-of-match
 * reveal and ending once the match is over.
 */
export function createTerminalView(options: TerminalViewOptions): { readonly onEvent: (envelope: EventEnvelope) => void } {
  const { viewer, kit, describe, quiet = false } = options;
  const print = options.print ?? console.log;
  let names: SeatNames | undefined;

  return {
    onEvent(envelope: EventEnvelope): void {
      if (!names) names = seatNames([envelope]);
      const event = envelope.event as { type: string };
      if (viewer) {
        // A human or a puppetmaster sees exactly what their seat sees, in the words the AI players read.
        const line = isVisibleTo(envelope, { kind: "seat", seat: viewer }) ? kit.describe(envelope, viewer, names) : undefined;
        if (line !== undefined) print(line);
        // The end of the match in the match log's words, unless the seat's own wording already said it.
        else if (["roles_revealed", "episode_ended"].includes(event.type)) {
          const endLine = matchLogLine(envelope, describe, names);
          if (endLine !== undefined) print(endLine);
        }
        return;
      }
      if (quiet) return;
      const line = matchLogLine(envelope, describe, names);
      if (line !== undefined) print(line);
    },
  };
}
