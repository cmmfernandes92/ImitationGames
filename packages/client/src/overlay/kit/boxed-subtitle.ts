import { h, type ComponentChild } from "preact";
import type { ModuleSubtitleProps } from "../../modules/presentation.ts";
import "./boxed-subtitle.css";

/**
 * Reusable boxed subtitle kit: dark translucent box, monospace text, and a coloured left border per line kind.
 * Voiced captions follow the film-subtitle rule (no quote marks, narrower balanced box).
 */
export function BoxedSubtitle({ line, nameOf }: ModuleSubtitleProps): ComponentChild {
  const who = line.seat ? nameOf(line.seat) : (line.speaker ?? null);
  // a caption of a voiced line is a film subtitle: no quote marks, at most two lines
  const quoted = !line.caption && (line.kind === "said" || line.kind === "host" || line.kind === "whisper");
  const note = line.to ? `to ${nameOf(line.to)}` : line.note;
  return h(
    "div",
    { class: `line line-${line.kind}${line.caption ? " caption" : ""}` },
    who ? h("div", { class: "who" }, who, note ? h("span", { class: "note" }, ` · ${note}`) : null) : null,
    h("div", { class: "text" }, quoted ? `“${line.text}”` : line.text),
  );
}
