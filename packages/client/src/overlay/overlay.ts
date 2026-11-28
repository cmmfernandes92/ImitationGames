import { signal } from "@preact/signals";
import { h, render } from "preact";
import type { DirectorScreen } from "../director/director.ts";
import type { Line } from "../director/beat.ts";

/**
 * The overlay: everything on screen that isn't 3D. It shows what the Director hands it (a line, the
 * veil over a change of place) and the one control there is: the button that starts the episode.
 */
export interface Overlay extends DirectorScreen {
  /** Who a seat's lines are signed with. */
  names(lookup: (seat: string) => string): void;
  /** Offers the start button (a label), or takes it away (null). */
  start(label: string | null, onStart?: () => void): void;
  /** A quiet status line in the corner, for development. */
  status(text: string): void;
}

export function createOverlay(root: HTMLElement): Overlay {
  const line = signal<Line | null>(null);
  const covered = signal(true);
  const startLabel = signal<string | null>(null);
  const status = signal("");
  let nameOf: (seat: string) => string = (seat) => seat;
  let onStart: (() => void) | undefined;

  function Subtitle() {
    const current = line.value;
    if (!current) return null;
    if (current.kind === "card") {
      return h("div", { class: "card" }, h("div", { class: "card-text" }, current.text), current.note ? h("div", { class: "card-note" }, current.note) : null);
    }
    const who = current.seat ? nameOf(current.seat) : null;
    return h(
      "div",
      { class: `line line-${current.kind}` },
      who ? h("div", { class: "who" }, who, current.note ? h("span", { class: "note" }, ` · ${current.note}`) : null) : null,
      h("div", { class: "text" }, current.kind === "said" ? `“${current.text}”` : current.text),
    );
  }

  function App() {
    return h(
      "div",
      { class: "overlay" },
      h("div", { class: `veil${covered.value ? " covered" : ""}` }),
      h(Subtitle, null),
      startLabel.value !== null ? h("button", { class: "start", onClick: () => onStart?.() }, startLabel.value) : null,
      h("div", { class: "status" }, status.value),
    );
  }
  render(h(App, null), root);

  return {
    line(next) {
      line.value = next;
    },
    veil(next) {
      covered.value = next;
    },
    names(lookup) {
      nameOf = lookup;
    },
    start(label, handler) {
      onStart = handler;
      startLabel.value = label;
    },
    status(text) {
      status.value = text;
    },
  };
}
