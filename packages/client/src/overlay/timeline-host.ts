import type { AnyEffect } from "../director/beat.ts";
import type { Director } from "../director/director.ts";
import type { DirectorStage } from "../director/interfaces.ts";
import { createTimeline, type Timeline } from "../director/timeline.ts";
import type { ModulePresentation } from "../modules/presentation.ts";

/**
 * Temporary preview timeline host (`?timeline`): wires `director/timeline.ts` with keyboard shortcuts
 * (Space pause, ← → step, R restart, F fast) using only the Director's public interface.
 */

export interface MountedTimeline {
  update(): void;
  dispose(): void;
}

const FAST_SPEED = 3;

/** Mounts the preview timeline strip and its keyboard shortcuts for `director`. */
export function mountTimeline<S>({
  director,
  presentation,
  stage,
  parent = document.body,
  onSeek,
}: {
  readonly director: Director<S>;
  readonly presentation: Pick<ModulePresentation<S, AnyEffect>, "initialState" | "apply" | "present">;
  readonly stage: Pick<DirectorStage, "focus"> & { speed: number };
  readonly parent?: HTMLElement;
  readonly onSeek?: () => void;
}): MountedTimeline {
  const baseSpeed = director.speed || 1;
  let fastOn = baseSpeed > 1;
  let timeline: Timeline | undefined;

  const setPace = (pace: number): void => {
    if (timeline?.paused) timeline.pause(false);
    director.speed = pace;
    stage.speed = pace;
    fastOn = pace > 1;
    timeline?.strip.refresh();
  };

  const toggleFast = (): void => {
    setPace(fastOn ? 1 : FAST_SPEED);
  };

  const seek = (index: number): void => {
    timeline?.seek(index);
    onSeek?.();
  };

  timeline = createTimeline({
    director,
    presentation,
    stage,
    parent,
    buttons: [
      {
        key: "F",
        label: "fast",
        title: "three times the pace",
        run: toggleFast,
        pressed: () => fastOn,
      },
    ],
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const key = e.key === " " ? " " : e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === " ") {
      timeline?.pause();
    } else if (key === "ArrowRight") {
      seek(timeline?.strip.step(1) ?? 0);
    } else if (key === "ArrowLeft") {
      seek(timeline?.strip.step(-1) ?? 0);
    } else if (key === "r") {
      seek(0);
    } else if (key === "f") {
      toggleFast();
    } else {
      return;
    }
    e.preventDefault();
    timeline?.strip.refresh();
  };

  document.body.classList.add("has-timeline");
  window.addEventListener("keydown", onKeyDown);

  return {
    update() {
      timeline?.update();
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("has-timeline");
      timeline?.dispose();
    },
  };
}
