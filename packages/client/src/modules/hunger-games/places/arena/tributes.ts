import * as THREE from "three";
import type { CastSeat } from "../../../../stage/place.ts";
import { centreOf, DIRS, key, parse } from "../../board/geometry.ts";
import type { SlotIndex } from "../../board/recipes/slots.ts";
import { makeTags } from "../../tags/tags.ts";
import type { ArenaField } from "./field/types.ts";
import type { ItemHolder } from "./held.ts";
import { makeTributeActs } from "./tributes-acts.ts";
import {
  softDot,
  type ArenaAct,
  type ArenaTributes,
  type GazeTarget,
  type LiveTribute,
  type TributeSpotSpec,
} from "./tributes-fx.ts";

/**
 * Tribute orbs in the arena: placement, gaze, speaking lift, whispers, tags, and per-frame act updates.
 */

export type { ArenaTributes, GazeTarget, LiveTribute, TributeSpotSpec } from "./tributes-fx.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const LIFT = 0.1;

/** Creates the arena tribute controller using `cast` for names, Looks, and eye-colour accents. */
export function makeTributes({
  field,
  cast,
  eye,
}: {
  readonly field: ArenaField;
  readonly cast: readonly CastSeat[];
  readonly eye: THREE.Vector3;
}): ArenaTributes {
  const S = field.layout.hex.size;
  const R = field.layout.orb.radius;
  const scene = field.scene;
  const castById = new Map(cast.map((c) => [c.seat.seatId, c]));
  const accentOf = (id: string): string => castById.get(id)?.look.eyes.color ?? "#e6b455";
  const nameOf = (id: string): string => castById.get(id)?.seat.displayName ?? id;
  const orbSpec = (t: { readonly id: string; readonly hex: string; readonly slot: SlotIndex }) => {
    const look = castById.get(t.id)?.look;
    return { id: t.id, hex: t.hex, slot: t.slot, ...(look ? { look } : {}) };
  };

  const fx = new THREE.Group();
  fx.name = "tributes-fx";
  scene.add(fx);
  const tags = makeTags({ parent: fx });
  const who = new Map<string, LiveTribute>();
  let acts: ArenaAct[] = [];
  let speaker: string | null = null;
  const run = (act: ArenaAct): void => {
    acts.push(act);
  };

  const motions = makeTributeActs({ field, fx, tags, who, radius: R, hexSize: S, accentOf, orbSpec, run });

  const hexCentre = (k: string): THREE.Vector3 => {
    const [x, z] = centreOf(k, S);
    return V(x, field.heightAt(x, z), z);
  };
  const rest = V(0, R * 1.6 + field.plinth.height, 0);

  function set(list: readonly TributeSpotSpec[]): void {
    for (const a of acts) a.dispose?.();
    acts = [];
    speaker = null;
    field.setOrbs(list.map(orbSpec));
    for (const id of [...who.keys()]) {
      if (!list.some((t) => t.id === id)) {
        tags.remove(id);
        who.delete(id);
      }
    }
    for (const n of list) {
      const o = field.orbs.get(n.id);
      if (!o) continue;
      let t = who.get(n.id);
      if (!t) {
        t = {
          id: n.id,
          orb: o.orb,
          hex: n.hex,
          slot: n.slot,
          ground: V(0, 0, 0),
          middle: V(0, 0, 0),
          push: V(0, 0, 0),
          lift: 0,
          lean: V(0, 0, 0),
          gaze: null,
          away: false,
        };
        who.set(n.id, t);
        tags.add(n.id, nameOf(n.id), accentOf(n.id));
      }
      t.orb = o.orb;
      t.hex = n.hex;
      t.slot = n.slot;
      t.ground.copy(o.orb.group.position);
      t.push.set(0, 0, 0);
      t.lean.set(0, 0, 0);
      t.lift = 0;
      t.gaze = null;
      t.away = false;
      o.orb.group.visible = true;
      o.orb.group.quaternion.identity();
      t.middle.copy(t.ground).setY(t.ground.y + R + 0.1);
      tags.hide(n.id, false);
      tags.calm(n.id);
    }
  }

  const _q = new THREE.Quaternion();
  const _f = new THREE.Vector3();
  const _axis = new THREE.Vector3();
  const facing = (t: LiveTribute): number => {
    _f.set(0, 0, 1).applyQuaternion(t.orb.hover.getWorldQuaternion(_q));
    return Math.atan2(_f.x, _f.z);
  };
  const holder = (id: string): ItemHolder => {
    const t = who.get(id)!;
    return { middle: t.middle, radius: R, facing: () => facing(t) };
  };

  function resolve(t: LiveTribute, at: GazeTarget): THREE.Vector3 | null {
    if (at == null) return null;
    if (at === "camera") return eye;
    if (at instanceof THREE.Vector3) return at;
    if (typeof at === "string") return who.get(at)?.middle ?? null;
    if (at.toward) {
      const d = DIRS.find((x) => x.name === at.toward);
      const h = parse(t.hex);
      return d ? hexCentre(key(h.q + d.dq, h.r + d.dr)).setY(t.ground.y + R) : null;
    }
    return null;
  }
  const look = (id: string, at: GazeTarget): void => {
    const t = who.get(id);
    if (t) t.gaze = resolve(t, at);
  };

  function speak(id: string | null, listeners: readonly string[] = []): void {
    speaker = id;
    if (!id) {
      for (const t of who.values()) t.gaze = null;
      return;
    }
    const s = who.get(id);
    if (!s) return;
    const mid = V(0, 0, 0);
    let n = 0;
    for (const l of listeners) {
      const t = who.get(l);
      if (t) {
        t.gaze = s.middle;
        mid.add(t.middle);
        n++;
      }
    }
    s.gaze = n ? mid.multiplyScalar(1 / n) : null;
  }

  function whisper(id: string, to: string): number {
    const a = who.get(id);
    const b = who.get(to);
    if (!a || !b) return 0;
    speaker = id;
    a.gaze = b.middle;
    b.gaze = a.middle;
    const mote = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: softDot(),
        color: new THREE.Color(accentOf(id)).multiplyScalar(6),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    mote.renderOrder = 6;
    fx.add(mote);
    let t = -0.5;
    const CROSS = 1.5;
    const EVERY = 3.2;
    run({
      whisper: true,
      update(dt) {
        t += dt;
        const k = (((t % EVERY) + EVERY) % EVERY) / CROSS;
        mote.visible = t >= 0 && k <= 1;
        if (mote.visible) {
          const e = ease(k);
          mote.position.lerpVectors(a.middle, b.middle, e);
          mote.position.y += Math.sin(Math.PI * e) * 0.5;
          mote.scale.setScalar(R * (0.9 + 0.9 * Math.sin(Math.PI * k)));
        }
        return false;
      },
      dispose() {
        fx.remove(mote);
        mote.material.dispose();
      },
    });
    return CROSS;
  }

  const hush = (): void => {
    acts = acts.filter((a) => {
      if (a.whisper) a.dispose?.();
      return !a.whisper;
    });
  };

  function beside(id: string, metres = 1): THREE.Vector3 {
    const t = who.get(id)!;
    const c = hexCentre(t.hex);
    let dx = c.x - t.ground.x;
    let dz = c.z - t.ground.z;
    if (Math.hypot(dx, dz) < 0.1) {
      dx = -t.ground.x;
      dz = -t.ground.z;
    }
    const l = Math.hypot(dx, dz) || 1;
    const x = t.ground.x + ((-dz / l) * 0.8 + (dx / l) * 0.6) * metres;
    const z = t.ground.z + ((dx / l) * 0.8 + (dz / l) * 0.6) * metres;
    return V(x, field.heightAt(x, z), z);
  }

  return {
    fx,
    set,
    has: (id) => who.has(id) && !who.get(id)!.away,
    ground: (id) => who.get(id)!.ground,
    middle: (id) => who.get(id)!.middle,
    holder,
    seat: (id) => who.get(id),
    all: () => [...who.keys()].filter((id) => !who.get(id)!.away),
    accent: accentOf,
    look,
    lookAll(at) {
      for (const t of who.values()) t.gaze = resolve(t, at);
    },
    speak,
    whisper,
    hush,
    travel: motions.travel,
    dash: motions.dash,
    flinch: motions.flinch,
    die: motions.die,
    beside,
    hurt: (id, hearts) => tags.hurt(id, hearts),
    run,
    update(dt, camera, height) {
      const running = acts;
      acts = [];
      for (const a of running) {
        if (a.update(dt)) a.dispose?.();
        else acts.push(a);
      }
      for (const t of who.values()) {
        const want = t.id === speaker ? LIFT : 0;
        t.lift += (want - t.lift) * (1 - Math.exp(-dt * 4));
        const g = t.orb.group;
        g.position.copy(t.ground).add(t.push);
        g.position.y += t.lift;
        const lean = t.lean.length();
        if (lean > 1e-4) g.quaternion.setFromAxisAngle(_axis.copy(t.lean).multiplyScalar(1 / lean), lean);
        else g.quaternion.identity();
        t.orb.lookAt(t.gaze ?? rest);
        t.orb.hover.getWorldPosition(t.middle);
        tags.place(t.id, t.middle, R);
      }
      tags.update(dt, camera, height);
    },
    dispose() {
      for (const a of acts) a.dispose?.();
      tags.dispose();
      scene.remove(fx);
    },
  };
}
