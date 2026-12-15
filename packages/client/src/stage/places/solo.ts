import type * as THREE from "three";
import type { SeatId } from "@ig/core/domain";
import { LOOKS, type Look } from "../../cast/looks.ts";
import type { Effect, Title } from "../../director/beat.ts";
import { makeNameplate } from "../kit/nameplate.ts";
import type { Orb } from "../kit/orb.ts";
import type { Ambience, CastSeat, Framing, PlaceCamera, PlaceContext, PlaceFactory, PlacePost } from "../place.ts";

/**
 * A set built for one resident: a court or a house from the kit. One orb lives there, whoever it
 * is; the set knows nothing of seats or effects.
 */
export interface SoloSet {
  readonly scene: THREE.Scene;
  readonly home: Framing & { readonly fov: number };
  readonly post: PlacePost;
  /** The orb that lives there. */
  readonly resident: Orb;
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
 * The resident's nameplate, sized from its orb's radius: how tall the name is, the air over the orb, and the
 * distance (in radii) it is that size from. A solo set is shot from very near and from across the room: the
 * plate is small enough to fit over the orb in the close-up, and holds its size on screen from farther off.
 */
const PLATE = { size: 0.24, air: 0.12, hold: { at: 5.5, least: 0.8, most: 2.4 } };

/**
 * A solo set as a place. Whichever seat a beat makes present is the one who lives there: the set's
 * orb takes that seat's look, its nameplate that seat's name and title, and a shot of that seat is the
 * set's shot of its resident. Neither the orb nor its nameplate shows until a beat or a set has said who lives there
 * (ADR 34).
 * `build`: makes the set, given the look it starts with (the first present seat replaces it).
 * `ambience`: what is heard there. `camera`: the module's camera and focus style.
 */
export function soloPlace(
  build: (ctx: PlaceContext, look: Look) => SoloSet,
  { ambience, camera }: { readonly ambience?: Ambience; readonly camera: PlaceCamera },
): PlaceFactory {
  return (ctx, cast) => {
    const looks = new Map<SeatId, Look>(cast.map((c: CastSeat) => [c.seat.seatId, c.look]));
    const names = new Map<SeatId, string>(cast.map((c: CastSeat) => [c.seat.seatId, c.seat.displayName]));
    const titles = new Map<SeatId, Title | null>();
    const set = build(ctx, cast[0]?.look ?? LOOKS.pearl);
    let resident: SeatId | undefined;
    // the plate floats over the orb, whoever it is; nobody lives here until a beat says who, and until then neither shows
    const orb = set.resident;
    orb.setVisible(false);
    const plate = makeNameplate({ name: "", size: orb.radius * PLATE.size, rise: orb.radius * (1 + PLATE.air), hold: { ...PLATE.hold, at: orb.radius * PLATE.hold.at } });
    plate.object.position.y = orb.rest;
    plate.fade(0, true);
    orb.group.add(plate.object);
    /** The plate says who lives here now. It comes up with a newcomer (at once in a catch-up), and goes when the place is left empty. */
    const sign = (instant: boolean) => {
      if (resident) plate.write({ name: names.get(resident) ?? resident, title: titles.get(resident) ?? null });
      plate.fade(resident ? 1 : 0, instant);
    };

    function apply(effect: Effect, instant: boolean): number {
      switch (effect.type) {
        case "present": {
          const seat = effect.seats[0];
          const look = seat ? looks.get(seat) : undefined;
          if (seat && look && seat !== resident) set.setLook(look);
          const newcomer = seat !== resident;
          resident = seat;
          orb.setVisible(resident !== undefined);
          // someone else's plate never fades into this one's: the old one goes at once, the new one comes up
          if (newcomer) plate.fade(0, true);
          sign(instant);
          set.attend?.(false);
          return 0;
        }
        case "title":
          titles.set(effect.seat, effect.title);
          if (effect.seat === resident) sign(instant);
          return 0;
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
        case "host":
          return 0;
      }
    }

    return {
      scene: set.scene,
      home: set.home,
      post: set.post,
      camera,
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
      update(frame) {
        plate.update(frame.dt);
        set.update(frame);
      },
      dispose() {
        plate.dispose();
        set.dispose();
      },
    };
  };
}
