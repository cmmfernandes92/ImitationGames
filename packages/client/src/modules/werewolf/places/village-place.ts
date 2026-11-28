import * as THREE from "three";
import type { SeatId } from "@ig/core/domain";
import type { Effect } from "../../../director/beat.ts";
import type { Framing, PlaceFactory } from "../../../stage/place.ts";
import { AMBIENCE } from "../ambience.ts";
import { createVillage } from "./village/place.ts";
import { ELIMINATION_SECONDS } from "./village/seats.ts";

/* ------------------------------------------------------------------ *
 * The village as a place: every seat has its altar in the ring round
 * the well, and the beats of the day play there.
 *
 *   shots     home (down the main street, the whole ring in view), or a
 *             seat: the camera stands over the well and turns to it;
 *             a seat, near: the same angle, pushed slowly in on that
 *             one orb
 *   speak     everyone turns to whoever has the floor; the speaker
 *             looks at the camera
 *   look      one seat turns to another (a vote), or to the camera
 *   out       the seat's orb bursts and its memorial drops onto the altar
 *   light     day or night: the light turns slowly, with the whole
 *             village in view, and the beat holds on the result
 *   present   the seats still in the game; the rest already have their
 *             memorials
 * ------------------------------------------------------------------ */

/** Where the camera stands for a seat: over the well, at about an orb's height. */
const EYE = new THREE.Vector3(0, 2.9, 0);
/** After the light has turned, the village is held as it now is for this long before anything else happens. */
const TURN_HOLD = 3;
/** While the light turns the camera takes this long to come back to the home shot: a slow pull back, not a cut. */
const TURN_GLIDE = 9;
/**
 * Turning from one seat to another: the turn takes as long as it needs at `turn` degrees a second, and
 * never less than `least` seconds. Brisker than the wolves' circle: the day is a debate.
 */
const PAN = { turn: 75, least: 1.5 };
/** Coming in close on one seat: how far from its orb the camera stops, how far above it, and how long it takes. */
const NEAR = { distance: 4.6, lift: 0.35, seconds: 6 };

export const villagePlace: PlaceFactory = (ctx, cast) => {
  const index = new Map<SeatId, number>(cast.map((c, i) => [c.seat.seatId, i]));
  const alive = cast.map(() => true);
  const specs = () => cast.map((c, i) => ({ look: c.look, alive: alive[i] ?? true }));
  const village = createVillage(ctx, { light: "night", seats: specs() });
  const ring = village.ring;

  let speaker: number | null = null;
  /** Who is turned to whom, where a beat has said so. */
  const looks = new Map<number, number | "camera">();
  /** Where the camera is and which way it looks, as of the last frame: a turn is paced from there. */
  const eye = new THREE.Vector3(), heading = new THREE.Vector3(0, 0, -1);

  function apply(effect: Effect, instant: boolean): number {
    switch (effect.type) {
      case "present": {
        let changed = false;
        cast.forEach((c, i) => {
          const here = effect.seats.includes(c.seat.seatId);
          // nobody comes back; a seat that is leaving just now plays its leaving out
          if (!here && alive[i]) {
            alive[i] = false;
            changed = true;
          }
        });
        if (changed) ring.set(specs());
        return 0;
      }
      case "speak":
        speaker = effect.seat === null ? null : (index.get(effect.seat) ?? null);
        looks.clear();
        return 0;
      case "look": {
        const who = index.get(effect.seat), at = effect.at === "camera" ? "camera" : index.get(effect.at);
        if (who !== undefined && at !== undefined) looks.set(who, at);
        return 0;
      }
      case "out": {
        const i = index.get(effect.seat);
        if (i === undefined || !alive[i]) return 0;
        alive[i] = false;
        if (speaker === i) speaker = null;
        if (instant) {
          ring.set(specs());
          return 0;
        }
        ring.eliminate(i);
        return ELIMINATION_SECONDS + 0.6;
      }
      case "light": {
        const to = effect.name === "night" ? "night" : "day";
        if (instant) {
          village.setLight(to);
          return 0;
        }
        const turn = village.turnTo(to);
        return turn > 0 ? turn + TURN_HOLD : 0;
      }
      case "wake":
        return 0;
    }
  }

  return {
    scene: village.scene,
    home: village.home,
    get post() {
      return village.post;
    },
    ambience: AMBIENCE.village,
    frame(shot): Framing | undefined {
      // home is a long way from the well, between the houses: the camera goes there straight up the main street
      if ("name" in shot) return shot.name === "home" ? { ...village.home, time: village.turning ? TURN_GLIDE : 1.6, straight: true } : undefined;
      const i = index.get(shot.seat);
      if (i === undefined) return undefined;
      const target = ring.focus(i);
      if (shot.near) {
        // the same angle as the usual shot of a seat, from the well, only closer and a little above the orb:
        // whatever comes down on it comes down in view, seen head-on
        const back = EYE.clone().sub(target).setY(0).setLength(NEAR.distance);
        return { position: target.clone().add(back).setY(target.y + NEAR.lift), target, time: NEAR.seconds, straight: true };
      }
      // a step back from the middle, on the far side, so the turn reads as a pan from the well
      const position = EYE.clone().sub(target.clone().setY(EYE.y)).setLength(0.6).add(EYE);
      const turn = THREE.MathUtils.radToDeg(heading.angleTo(target.clone().sub(position)));
      return { position, target, time: Math.max(PAN.least, turn / PAN.turn) };
    },
    play: (effect) => apply(effect, false),
    set(effects) {
      for (const effect of effects) apply(effect, true);
    },
    update({ dt, camera }) {
      camera.getWorldPosition(eye);
      camera.getWorldDirection(heading);
      for (let i = 0; i < cast.length; i++) {
        const orb = ring.seat(i)?.orb;
        if (!orb || !alive[i]) continue;
        const at = looks.get(i);
        if (at === "camera" || (at === undefined && i === speaker)) orb.lookAt(eye);
        else if (at !== undefined) orb.lookAt(ring.focus(at));
        else if (speaker !== null) orb.lookAt(ring.focus(speaker));
        else orb.lookAt(ring.middle);
      }
      village.update({ dt });
    },
    dispose: () => village.dispose(),
  };
};
