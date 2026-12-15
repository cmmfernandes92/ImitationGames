import type { SeatId } from "@ig/core/domain";
import { batch, signal } from "@preact/signals";
import { h, render } from "preact";
import type { AnyEffect, Line } from "../director/beat.ts";
import type { DirectorScreen } from "../director/director.ts";
import type { ModuleOverlay, ModuleSubtitle, StageView } from "../modules/presentation.ts";
import type { CastSeat } from "../stage/place.ts";

/**
 * The shared overlay: everything on screen that isn't 3D. It owns lines, the veil over a change of place,
 * the start button, and the status line, and mounts a module's own overlay component without knowing any game.
 */
export interface Overlay extends DirectorScreen {
  /** Who a seat's lines are signed with. */
  names(lookup: (seat: string) => string): void;
  /** Offers the start button (a label), or takes it away (null). */
  start(label: string | null, onStart?: () => void): void;
  /** A persistent full-screen card that subtitles cannot overwrite (for example a lost WebGL context). */
  fault(text: string | null): void;
  /** A quiet status line in the corner, for development. */
  status(text: string): void;
  /** Mounts a module's overlay and subtitle components for this episode, or clears them (`null`). */
  module(
    component: ModuleOverlay<unknown, AnyEffect> | null,
    info?: {
      readonly state?: unknown;
      readonly cast?: readonly CastSeat[];
      readonly portraits?: Readonly<Record<SeatId, string>>;
      readonly subtitle?: ModuleSubtitle | null;
      readonly view?: () => StageView | null;
    },
  ): void;
  /** Hands the latest committed state to the mounted module overlay and clears mid-beat effects. */
  state(next: unknown): void;
  /** Hands a played beat effect to the mounted module overlay. */
  effect(next: AnyEffect): void;
  /** Marks whether the current beat is a camera moment (standing overlay parts step aside). */
  cinematic(on: boolean): void;
  /** Hands photographed seat portraits to the mounted module overlay. */
  portraits(next: Readonly<Record<SeatId, string>>): void;
  /** Unmounts the overlay from its root element. */
  dispose(): void;
}

const EMPTY_PORTRAITS: Readonly<Record<SeatId, string>> = {};

export function createOverlay(root: HTMLElement): Overlay {
  const line = signal<Line | null>(null);
  const covered = signal(true);
  const startLabel = signal<string | null>(null);
  const faultText = signal<string | null>(null);
  const status = signal("");
  const moduleView = signal<ModuleOverlay<unknown, AnyEffect> | null>(null);
  const subtitleView = signal<ModuleSubtitle | null>(null);
  const moduleState = signal<unknown>(undefined);
  const effects = signal<readonly AnyEffect[]>([]);
  const cinematic = signal(false);
  const cast = signal<readonly CastSeat[]>([]);
  const portraits = signal<Readonly<Record<SeatId, string>>>(EMPTY_PORTRAITS);
  const nameOf = signal<(seat: string) => string>((seat) => seat);
  let readView: () => StageView | null = () => null;
  const getView = (): StageView | null => readView();
  let onStart: (() => void) | undefined;

  function Subtitle() {
    const current = line.value;
    if (!current) return null;
    if (current.kind === "card") {
      return h("div", { class: "card" }, h("div", { class: "card-text" }, current.text), current.note ? h("div", { class: "card-note" }, current.note) : null);
    }
    const View = subtitleView.value;
    if (!View) return null;
    return h(View, { line: current, nameOf: nameOf.value, cast: cast.value });
  }

  function ModuleSlot() {
    const View = moduleView.value;
    if (!View) return null;
    return h(
      "div",
      { class: cinematic.value ? "overlay-module away" : "overlay-module", "aria-hidden": cinematic.value ? "true" : undefined },
      h(View, {
        state: moduleState.value,
        effects: effects.value,
        line: line.value,
        cinematic: cinematic.value,
        cast: cast.value,
        portraits: portraits.value,
        view: getView,
      }),
    );
  }

  function App() {
    return h(
      "div",
      { class: cinematic.value ? "overlay cinematic" : "overlay" },
      h("div", { class: `veil${covered.value ? " covered" : ""}` }),
      h(ModuleSlot, null),
      faultText.value !== null ? h("div", { class: "card" }, h("div", { class: "card-text" }, faultText.value)) : h(Subtitle, null),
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
      nameOf.value = lookup;
    },
    start(label, handler) {
      onStart = handler;
      startLabel.value = label;
    },
    fault(text) {
      faultText.value = text;
    },
    status(text) {
      status.value = text;
    },
    module(component, info) {
      readView = info?.view ?? (() => null);
      batch(() => {
        moduleView.value = component;
        subtitleView.value = info?.subtitle ?? null;
        moduleState.value = info?.state;
        effects.value = [];
        cinematic.value = false;
        cast.value = info?.cast ?? [];
        portraits.value = info?.portraits ?? EMPTY_PORTRAITS;
      });
    },
    state(next) {
      batch(() => {
        moduleState.value = next;
        effects.value = [];
      });
    },
    effect(next) {
      effects.value = [...effects.value, next];
    },
    cinematic(on) {
      cinematic.value = on;
    },
    portraits(next) {
      portraits.value = next;
    },
    dispose() {
      render(null, root);
    },
  };
}
