import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import type { Cinematographer } from "../../../../stage/kit/cinematographer/cinematographer.ts";
import type { CastSeat, Place, PlaceContext, PlaceFactory } from "../../../../stage/place.ts";
import type { HungerGamesEffect, HungerGamesShot, Spot } from "../../beats.ts";
import { HUNGER_GAMES_CAMERA } from "../../camera.ts";
import { createField } from "./field/field.ts";
import type { FieldLayoutSource } from "./field/layout.ts";
import { HUNGER_GAMES_DOME_FIELD } from "./field/layouts.ts";
import type { ArenaField, FieldOptions } from "./field/types.ts";
import { makeHeld } from "./held.ts";
import { makeLoot } from "./loot.ts";
import { makeMarks } from "./mark.ts";
import { makeArenaCamera } from "./place-camera.ts";
import { makeArenaEffects } from "./place-effects.ts";
import { rehearse, REHEARSAL_VIEW } from "./rehearsal.ts";
import { makeSpoils } from "./spoils.ts";
import { makeStrikes } from "./strike.ts";
import { makeTributes, type ArenaTributes } from "./tributes.ts";
import { makeArenaWorld, type ArenaWorld } from "./world.ts";

/**
 * The Hunger Games arena as a client `Place`: wraps the 37-hex field, tributes, held items, loot drops, spoils,
 * combat strikes, marked hexes, cinematographer coverage, warm-up, and named focus.
 */

/** Optional construction overrides for `createArenaPlace` (used by tests and look pages). */
export interface ArenaPlaceOptions {
  /** Pre-built arena field (if absent, `createField` builds `HUNGER_GAMES_DOME_FIELD` with `orbs: "none"`). */
  readonly field?: ArenaField;
  /** Override the field layout when building a fresh field. */
  readonly layout?: FieldLayoutSource;
  /** Extra options forwarded to `createField`. */
  readonly fieldOptions?: FieldOptions;
}

/** Client `Place` for the Hunger Games arena with read-only handles for testing and look development. */
export interface ArenaPlace extends Place<HungerGamesEffect, HungerGamesShot> {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly world: ArenaWorld;
  readonly cinematographer: Cinematographer;
  /** Current presented spot of every living tribute on the board. */
  spots(): Readonly<Record<SeatId, Spot>>;
  /** Total pods tracked per hex (board pods plus dead-tribute heaps). */
  podCounts(): Readonly<Record<string, number>>;
  /** Seat ids currently marked out. */
  outSeats(): readonly SeatId[];
  /** Sector closure nights currently set on the arena fog. */
  fogNights(): Readonly<Record<string, number>>;
}

/** Builds the Hunger Games arena `Place` for the episode's `cast`. */
export function createArenaPlace(ctx: PlaceContext, cast: readonly CastSeat[], options: ArenaPlaceOptions = {}): ArenaPlace {
  const ownsField = !options.field;
  const field =
    options.field ??
    createField(ctx, options.layout ?? HUNGER_GAMES_DOME_FIELD, {
      cast,
      orbs: "none",
      ...options.fieldOptions,
    });

  const eye = field.home.position.clone();
  const cam = { fov: field.home.fov, aspect: 16 / 9 };
  const tributes = makeTributes({ field, cast, eye });
  const held = makeHeld({ parent: tributes.fx });
  const loot = makeLoot({ field, tributes, held, eye });
  const spoils = makeSpoils({ field, tributes, held, eye });
  const strikes = makeStrikes({ tributes, held });
  const marks = makeMarks({ field, parent: tributes.fx });

  field.swarms.onSting = (id, { from }) => tributes.flinch(id, from, 0.5);

  const lying = (): THREE.Vector3[] => [
    ...effects.state.lying,
    ...tributes.all().map((id) => loot.waiting(id)?.at).filter((p): p is THREE.Vector3 => Boolean(p)),
  ];
  const world = makeArenaWorld({ field, tributes, eye, lying });

  let resetCamera = (): void => {};
  const effects = makeArenaEffects({
    field,
    tributes,
    held,
    loot,
    spoils,
    strikes,
    marks,
    resetCamera: () => resetCamera(),
  });
  const cameraCtrl = makeArenaCamera({ field, tributes, world, cam, extra: effects.state.extra });
  resetCamera = cameraCtrl.reset;

  const syncCamera = (camera: THREE.Camera): void => {
    eye.copy(camera.position);
    if (camera instanceof THREE.PerspectiveCamera) {
      cam.fov = camera.fov;
      cam.aspect = camera.aspect;
    }
  };

  /** Moves on whatever the tributes and their things are doing. */
  const animate = (dt: number, camera: THREE.Camera, height: number): void => {
    tributes.update(dt, camera, height);
    held.update(dt);
    marks.update(dt);
    loot.update(dt);
    spoils.update(dt);
  };

  return {
    field,
    tributes,
    world,
    cinematographer: cameraCtrl.cinematographer,
    scene: field.scene,
    home: { position: field.home.position, target: field.home.target, fov: field.home.fov },
    post: field.post,
    camera: HUNGER_GAMES_CAMERA,
    frame(shot, beat) {
      if (beat?.camera) syncCamera(beat.camera);
      return cameraCtrl.frame(shot, beat);
    },
    play: effects.play,
    set: effects.set,
    focusOn({ seats, at }) {
      const subjects = seats.filter((id) => tributes.has(id)).map((id) => tributes.middle(id));
      const places = (at ?? []).map((hex) => world.subject({ hex })?.at).filter((p): p is THREE.Vector3 => Boolean(p));
      return [...subjects, ...places].slice(0, 2);
    },
    async warm(draw) {
      await field.preload();
      field.swarms.warm();
      world.warm();
      const prevTime = field.time ?? field.layout.time;
      const prevNights = field.closure.nights;
      field.closure.set({ N: 1 });
      const hidden: THREE.Object3D[] = [];
      field.swarms.group.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
      try {
        for (const { name: hour } of field.times) {
          field.setTime(hour);
          await draw();
        }
        const watching = new THREE.PerspectiveCamera(cam.fov, cam.aspect);
        watching.position.copy(REHEARSAL_VIEW.position);
        watching.lookAt(REHEARSAL_VIEW.target);
        watching.updateMatrixWorld();
        eye.copy(watching.position);
        await rehearse({
          seats: cast.map((c) => c.seat.seatId),
          play: effects.play,
          set: effects.set,
          step: (dt) => animate(dt, watching, 1),
          draw: () => draw(REHEARSAL_VIEW),
        });
      } finally {
        field.setTime(prevTime);
        field.closure.set(prevNights);
        for (const o of hidden) o.visible = false;
      }
    },
    update({ dt, time, camera, height }) {
      syncCamera(camera);
      field.update({ dt, time, camera, height });
      animate(dt, camera, height);
    },
    spots() {
      const out: Record<SeatId, Spot> = {};
      for (const id of tributes.all()) {
        const t = tributes.seat(id)!;
        out[id as SeatId] = { hex: t.hex, slot: t.slot };
      }
      return out;
    },
    podCounts() {
      const out: Record<string, number> = {};
      for (const [hex, count] of Object.entries(effects.state.pods)) {
        if (count > 0) out[hex] = count;
      }
      return out;
    },
    outSeats: () => [...effects.state.outSeats].sort(),
    fogNights: () => ({ ...field.closure.nights }),
    dispose() {
      marks.dispose();
      loot.dispose();
      spoils.dispose();
      held.dispose();
      tributes.dispose();
      if (ownsField) field.dispose();
    },
  };
}

/** Client `PlaceFactory` for the Hunger Games arena. */
export const arenaPlace: PlaceFactory<HungerGamesEffect, HungerGamesShot> = (ctx, cast) => createArenaPlace(ctx, cast);
