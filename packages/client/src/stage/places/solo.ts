import type * as THREE from "three";
import type { SeatId } from "@ig/core/domain";
import { LOOKS, type Look } from "../../cast/looks.ts";
import type { Effect } from "../../director/beat.ts";
import type { Ambience, CastSeat, Framing, PlaceContext, PlaceFactory, PlacePost } from "../place.ts";

/**
 * A set built for one resident: a court or a house from the kit. One orb lives there, whoever it
 * is; the set knows nothing of seats or effects.
 */
export interface SoloSet {
  readonly scene: THREE.Scene;
  readonly home: Framing & { readonly fov: number };
  readonly post: PlacePost;
  /** Its own shots by name: "resident" always, and whatever else the set offers ("instrument", "emblem", "moon"). */
  readonly shots: Readonly<Record<string, () => Framing>>;
  /** Someone else lives here now: their stone and eyes. */
  setLook(look: Look): void;
  /** The resident turns to the camera and stays with it (true), or goes back to its own business. */
  attend?(on: boolean): void;
  /** Starts or stops whatever is done at the set's instrument. `instant`: no animation. */
  act?(on: boolean, instant: boolean): void;
  update(frame: { readonly dt: number; readonly time: number; readonly camera: THREE.Camera }): void;
  dispose(): void;
}

/**
 * A solo set as a place. Whichever seat a beat makes present is the one who lives there: the set's
 * orb takes that seat's look, and a shot of that seat is the set's shot of its resident.
 * `build`: makes the set, given the look it starts with (the first present seat replaces it).
 * `ambience`: what is heard there.
 */
export function soloPlace(build: (ctx: PlaceContext, look: Look) => SoloSet, { ambience }: { readonly ambience?: Ambience } = {}): PlaceFactory {
  return (ctx, cast) => {
    const looks = new Map<SeatId, Look>(cast.map((c: CastSeat) => [c.seat.seatId, c.look]));
    const set = build(ctx, cast[0]?.look ?? LOOKS.pearl);
    let resident: SeatId | undefined;

    function apply(effect: Effect, instant: boolean): number {
      switch (effect.type) {
        case "present": {
          const seat = effect.seats[0];
          const look = seat ? looks.get(seat) : undefined;
          if (seat && look && seat !== resident) set.setLook(look);
          resident = seat;
          set.attend?.(false);
          return 0;
        }
        case "look":
          set.attend?.(effect.at === "camera");
          return 0;
        case "wake":
          set.attend?.(false);
          set.act?.(effect.on, instant);
          return 0;
        case "speak":
        case "out":
        case "light":
          return 0;
      }
    }

    return {
      scene: set.scene,
      home: set.home,
      post: set.post,
      ...(ambience && { ambience }),
      frame(shot) {
        if ("seat" in shot) return shot.seat === resident ? set.shots.resident?.() : undefined;
        // a shot of anything but the resident: it stops playing to the camera
        set.attend?.(false);
        return shot.name === "home" ? set.home : set.shots[shot.name]?.();
      },
      play: (effect) => apply(effect, false),
      set(effects) {
        for (const effect of effects) apply(effect, true);
      },
      update: (frame) => set.update(frame),
      dispose: () => set.dispose(),
    };
  };
}
