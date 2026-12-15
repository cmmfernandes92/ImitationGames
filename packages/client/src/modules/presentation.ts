import type { EventEnvelope, Seat, SeatId } from "@ig/core/domain";
import type { ComponentChild } from "preact";
import type { AnyEffect, Beat, Effect, Line, Shot, Title } from "../director/beat.ts";
import type { CastSeat, PlaceFactory } from "../stage/place.ts";
import type { ScreenStageFactory, StageCameraView } from "../stage/screen-stage.ts";

/** Snapshot of the stage's current camera view for module overlays (such as maps or radars). */
export interface StageView extends StageCameraView {
  /** Id of the place currently shown on the stage, if any. */
  readonly place?: string;
}

/** Props handed by the shared overlay to a module's subtitle component. */
export interface ModuleSubtitleProps {
  /** The line currently on screen (never a card: cards stay in the shared overlay). */
  readonly line: Line;
  /** Who a seat's lines are signed with. */
  nameOf(seat: string): string;
  /** The episode's cast (seats and Looks, for per-seat accents). */
  readonly cast: readonly CastSeat[];
}

/** A module's own Preact subtitle component mounted by the shared overlay. */
export type ModuleSubtitle = (props: ModuleSubtitleProps) => ComponentChild;

/** Props handed by the shared overlay to a module's own overlay component. */
export interface ModuleOverlayProps<S = unknown, E extends AnyEffect = Effect> {
  /** The presented state as last committed by the Director. */
  readonly state: S;
  /** Effects played during the current beat (since the last committed state). */
  readonly effects: readonly E[];
  /** The line currently on screen, if any. */
  readonly line: Line | null;
  /** True during a camera moment: standing parts (cards, labels) step aside. */
  readonly cinematic: boolean;
  /** The episode's cast (seats and Looks). */
  readonly cast: readonly CastSeat[];
  /** Each seat's portrait PNG data URL, once photographed by the stage. */
  readonly portraits: Readonly<Record<SeatId, string>>;
  /** Reads the stage's current camera view on demand, or `null` when unavailable. */
  readonly view?: () => StageView | null;
}

/** A module's own Preact overlay component mounted by the shared overlay over the picture. */
export type ModuleOverlay<S = unknown, E extends AnyEffect = Effect> = (props: ModuleOverlayProps<S, E>) => ComponentChild;

/** How the Director paces beats for one game. */
export interface DirectorPacing {
  /** Seconds a focused beat is held after the camera arrives, so the focus is seen. */
  readonly focusHold: number;
  /** Pause (s) after a camera move on a beat with no line. */
  readonly settle: number;
  /** Share of a camera move (up to `moveCap`) that a beat waits for. */
  readonly moveShare: number;
  /** Maximum move seconds multiplied by `moveShare` when pacing a beat. */
  readonly moveCap: number;
}

interface ModulePresentationBase<S = unknown, E extends AnyEffect = Effect, Sh extends Shot = Shot> {
  readonly moduleId: string;
  /** The presented state before any event. */
  initialState(): S;
  /** Folds one presented event into the state. Pure. */
  apply(state: S, envelope: EventEnvelope): S;
  /** One event as beats, given everything presented before it. Pure: no clock, no renderer. */
  present(envelope: EventEnvelope, state: S): readonly Beat<E, Sh>[];
  /** The module's places, by id. Each is built the first time a beat names it. */
  readonly places: Readonly<Record<string, PlaceFactory<E, Sh>>>;
  /** The module's own standing UI over the picture (a Preact component), mounted by the shared overlay. */
  overlay?(props: ModuleOverlayProps<S, E>): ComponentChild;
  /** The module's own subtitle component (a Preact component), mounted by the shared overlay for non-card lines. */
  subtitle(props: ModuleSubtitleProps): ComponentChild;
  /** The place shown before the episode is started on screen, if the module has an opening. */
  readonly opening?: string;
  /** Every title the module has drawn for a nameplate, for look development: stand-in seats take them in turn. */
  readonly titles?: readonly Title[];
  /** The seats, once the presented state knows them: the stage casts their orbs from this. */
  seats(state: S): readonly Seat[];
  /** How the Director paces this game's beats. */
  readonly pacing: DirectorPacing;
  /** Confirmation prompt shown when the host clicks Close (for modules that use the host page). */
  readonly hostCloseConfirm?: string;
}

/**
 * What a module hands the client (ADR 24): how its events fold into what has been presented,
 * how each event becomes beats, and the places those beats play in. The shared client code sees
 * a module only through this. `E` and `Sh`: the module's own effects and shots, if it has any.
 *
 * A module that plays on the shared stage must provide `settle` so every place can be arranged
 * whole out of sight before it is shown (ADR 34); only a module that brings its own `stage` (ADR 29)
 * may leave `settle` out.
 */
export type ModulePresentation<S = unknown, E extends AnyEffect = Effect, Sh extends Shot = Shot> =
  | (ModulePresentationBase<S, E, Sh> & {
      /**
       * A place's whole state, as effects that put it there at once: arranged out of sight before a place is
       * shown, and set on a seek, reconnect or skip. Required on the shared stage.
       */
      settle(state: S, place: string): readonly E[];
      /**
       * A stage of the module's own, with its own renderer and post stack (ADR 29). Absent: the shared stage. Only a
       * social module's presentation may bring one.
       */
      readonly stage?: ScreenStageFactory;
    })
  | (ModulePresentationBase<S, E, Sh> & {
      /**
       * A place's whole state, as effects that put it there at once. Optional when the module brings its own stage;
       * absent: a skip arranges with the skipped effects of the place it ends in.
       */
      settle?(state: S, place: string): readonly E[];
      /**
       * A stage of the module's own, with its own renderer and post stack (ADR 29). Only a social module's
       * presentation may bring one.
       */
      readonly stage: ScreenStageFactory;
    });
