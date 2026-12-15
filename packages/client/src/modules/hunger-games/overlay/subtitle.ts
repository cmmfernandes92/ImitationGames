import { h, type ComponentChild } from "preact";
import { useRef } from "preact/hooks";
import type { Line } from "../../../director/beat.ts";
import type { ModuleSubtitleProps } from "../../presentation.ts";
import "./subtitle.css";

/**
 * The Hunger Games' broadcast subtitle (matching the sandbox): centred over a soft dark radial, Antonio
 * capitals with the tribute's accent diamond and gold note, Cormorant Garamond words (quoted for speech,
 * italic for asides and whispers, gold Antonio capitals for choices and narration), with a 0.45 s fade on
 * each new line. Voiced captions follow the film-subtitle rule (no quote marks).
 */

const DEFAULT_ACCENT = "#e6b455";

function noteFor(line: Line, nameOf: (seat: string) => string): string | undefined {
  if (line.note !== undefined) return line.note;
  if (line.kind === "aside") return "to the audience";
  if (line.kind === "whisper") return line.to ? `whispers to ${nameOf(line.to)}` : undefined;
  if (line.kind === "choice") return "orders";
  return undefined;
}

export function HungerGamesSubtitle({ line, nameOf, cast }: ModuleSubtitleProps): ComponentChild {
  const prev = useRef<Line | null>(null);
  const seq = useRef(0);
  if (prev.current !== line) {
    prev.current = line;
    seq.current += 1;
  }

  const who = line.seat ? nameOf(line.seat) : (line.speaker ?? null);
  const accent = line.seat
    ? (cast.find((c) => c.seat.seatId === line.seat)?.look.eyes.color ?? DEFAULT_ACCENT)
    : undefined;
  const note = who ? noteFor(line, nameOf) : undefined;
  const quoted = !line.caption && line.kind === "said";
  const classes = line.caption ? "show-line in caption" : "show-line in";

  return h(
    "div",
    { key: seq.current, class: classes, "data-kind": line.kind, "aria-live": "polite" },
    who
      ? h(
          "div",
          { class: "show-line-who" },
          accent ? h("i", { style: { background: accent } }) : null,
          h("b", null, who),
          note ? h("span", null, note) : null,
        )
      : null,
    h("div", { class: "show-line-text" }, quoted ? `“${line.text}”` : line.text),
  );
}
