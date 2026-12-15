import type { EventEnvelope } from "@ig/core/domain";
import type { AnyEffect, Beat } from "../director/beat.ts";
import type { Director } from "../director/director.ts";
import type { DirectorStage } from "../director/interfaces.ts";
import type { ModulePresentation } from "../modules/presentation.ts";
import type { Overlay } from "./overlay.ts";

/**
 * Bridges the Director's stage calls to the shared overlay without modifying `director/`: forwards each played
 * effect, tracks the active beat's `cinematic` flag, and syncs committed state into the module overlay.
 */

export interface OverlayBridge {
  /** Stage proxy to hand to `createDirector`. */
  readonly stage: DirectorStage;
  /** Syncs the module overlay whenever the Director's committed state has advanced. */
  sync(): void;
  /** Clears beat-tracking state (e.g. after a seek or reset). */
  reset(): void;
}

/** Wraps `stage` so every beat's effects, `cinematic` flag, and committed state reach `overlay`. */
export function bridgeOverlay<S>({
  presentation,
  stage,
  overlay,
  getDirector,
}: {
  readonly presentation: Pick<ModulePresentation<S, AnyEffect>, "present">;
  readonly stage: DirectorStage;
  readonly overlay: Pick<Overlay, "state" | "effect" | "cinematic">;
  readonly getDirector: () => Director<S> | undefined;
}): OverlayBridge {
  let lastState: unknown = Symbol("uninitialised");
  let cachedEnvelope: EventEnvelope | null = null;
  let cachedBeats: readonly Beat<AnyEffect>[] = [];
  let beatIndex = 0;

  function syncState(): boolean {
    const director = getDirector();
    if (!director || director.state === lastState) return false;
    lastState = director.state;
    cachedEnvelope = null;
    cachedBeats = [];
    beatIndex = 0;
    overlay.state(lastState);
    return true;
  }

  function sync(): void {
    syncState();
  }

  function nextBeat(): Beat<AnyEffect> | undefined {
    const director = getDirector();
    if (!director) return undefined;
    const envelope = director.received[director.presented.length];
    if (!envelope) return undefined;
    if (envelope !== cachedEnvelope) {
      cachedEnvelope = envelope;
      cachedBeats = presentation.present(envelope, director.state);
      beatIndex = 0;
    }
    return cachedBeats[beatIndex++];
  }

  const proxy: DirectorStage = {
    get place() {
      return stage.place;
    },
    arrange(place, effects) {
      stage.arrange(place, effects);
    },
    get arranged() {
      return stage.arranged;
    },
    show(place) {
      stage.show(place);
      if (syncState()) overlay.cinematic(false);
    },
    frame(shot, beat) {
      return stage.frame(shot, beat);
    },
    play(effect) {
      sync();
      overlay.effect(effect);
      return stage.play(effect);
    },
    focus(focus) {
      sync();
      stage.focus?.(focus);
      const beat = nextBeat();
      overlay.cinematic(!!beat?.cinematic);
    },
    set(effects) {
      stage.set(effects);
      cachedEnvelope = null;
      cachedBeats = [];
      beatIndex = 0;
      const director = getDirector();
      if (director) {
        lastState = director.state;
        overlay.state(lastState);
      }
      overlay.cinematic(false);
    },
  };

  return {
    stage: proxy,
    sync,
    reset() {
      cachedEnvelope = null;
      cachedBeats = [];
      beatIndex = 0;
      const director = getDirector();
      if (director) {
        lastState = director.state;
        overlay.state(lastState);
      }
      overlay.cinematic(false);
    },
  };
}
