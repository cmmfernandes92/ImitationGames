import * as THREE from "three";
import { makeFlames, type Flames } from "./air.ts";

/* ------------------------------------------------------------------ *
 * What built pieces hand back, and the lights that come of it. Shared
 * by every place made of pieces.
 *
 * A piece builds in its own frame and returns
 *   { anchors: { name: [x, y, z] }, surface: { y, at: [x, z], … },
 *     emitters: [{ kind, at, flame?, mirror? }] }
 * makeCollector() carries those into world space; lightEmitters() gives
 * each emitter its point light (and flames, and a glow in the air);
 * waverEmitters() makes them flicker.
 * ------------------------------------------------------------------ */

type Triple = readonly [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const flick = (t: number) => 0.78 + 0.12 * Math.sin(t * 7.3) + 0.07 * Math.sin(t * 13.1 + 1.3) + 0.05 * Math.sin(t * 23.7 + 0.4);

export type EmitterKind = "fire" | "lantern" | "candle";

/** How each kind of emitter wavers, around 1. */
export const WAVER: Readonly<Record<EmitterKind, (t: number) => number>> = {
  fire: flick,
  lantern: (t) => 0.95 + 0.05 * Math.sin(t * 9.1),
  candle: (t) => 0.9 + 0.1 * Math.sin(t * 11.3 + 2) * Math.sin(t * 4.1),
};

/** What gives light, as a piece describes it in its own frame. */
export interface EmitterSpec {
  readonly kind: EmitterKind;
  readonly at: Triple;
  readonly flame?: { readonly at: Triple; readonly count: number; readonly width: number; readonly height: number };
  /** A bright pane for the environment map, where the fire would be reflected. */
  readonly mirror?: { readonly at: Triple; readonly size: readonly [number, number] };
}

/** Where things can stand on a piece. */
export interface SurfaceSpec {
  readonly y: number;
  readonly at: readonly [number, number];
  readonly half?: readonly [number, number];
  readonly radius?: number;
}

/** What a piece returns from building itself, all in its own frame. */
export interface Built {
  readonly anchors?: Readonly<Record<string, Triple>>;
  readonly emitters?: readonly EmitterSpec[];
  readonly surface?: SurfaceSpec;
  /** Its front face, where things can hang. */
  readonly face?: { readonly z: number };
  /** Every height it offers to stand on, lowest first. */
  readonly levels?: readonly number[];
}

/** What each kind of emitter gives: a layout's `light.fire`, `light.lantern`, `light.candle`. */
export interface EmitterLight {
  readonly color: string;
  readonly intensity: number;
  readonly shadow?: boolean;
  readonly air?: { readonly color: Triple; readonly radius: number };
}

/** What each kind gives unless a layout says otherwise. */
export const EMITTER_LIGHT: Readonly<Record<EmitterKind, EmitterLight>> = {
  fire: { color: "#ff8a40", intensity: 14, shadow: true, air: { color: [0.05, 0.016, 0.004], radius: 2.4 } },
  lantern: { color: "#ffb062", intensity: 3.5, air: { color: [0.006, 0.003, 0.001], radius: 0.8 } },
  candle: { color: "#ffa860", intensity: 1.6 },
};

/** A glow in the air round a light, for the stage's air pass. */
export interface Glow {
  readonly pos: THREE.Vector3;
  readonly color: THREE.Color;
  readonly radius: number;
  readonly base: Triple;
}

/** Something a layout places, as far as collecting what it built needs to know it. */
export interface Placed {
  readonly id: string;
  readonly light?: Partial<EmitterLight>;
}

export interface Surface extends SurfaceSpec {
  readonly frame: THREE.Matrix4;
  levels?: readonly number[];
  point(x?: number, z?: number): THREE.Vector3;
}

export interface Emitter {
  readonly id: string;
  readonly kind: EmitterKind;
  readonly entry: Placed;
  readonly frame: THREE.Matrix4;
  readonly pos: THREE.Vector3;
  readonly flame: { readonly pos: THREE.Vector3; readonly along: THREE.Vector3; readonly count: number; readonly width: number; readonly height: number } | undefined;
  readonly mirror: { readonly pos: THREE.Vector3; readonly size: readonly [number, number] } | undefined;
  spec?: EmitterLight;
  phase?: number;
  light?: THREE.PointLight;
  flames?: Flames;
  glow?: Glow;
}

export interface Collector {
  readonly anchors: Record<string, Record<string, THREE.Vector3>>;
  readonly surfaces: Record<string, Surface>;
  readonly emitters: Emitter[];
  /** Files what `entry` built (in `frame`) under its id, in world space. */
  takeIn(entry: Placed, frame: THREE.Matrix4, built?: Built): void;
}

export function makeCollector(): Collector {
  const anchors: Collector["anchors"] = {}, surfaces: Collector["surfaces"] = {}, emitters: Emitter[] = [];
  return {
    anchors,
    surfaces,
    emitters,
    takeIn(entry, frame, built = {}) {
      const world = (p: Triple) => V(...p).applyMatrix4(frame);
      anchors[entry.id] = Object.fromEntries(Object.entries(built.anchors ?? {}).map(([k, p]) => [k, world(p)]));
      const s = built.surface;
      if (s) surfaces[entry.id] = { ...s, frame, point: (x = 0, z = 0) => world([s.at[0] + x, s.y, s.at[1] + z]) };
      for (const e of built.emitters ?? []) {
        emitters.push({
          id: entry.id,
          kind: e.kind,
          entry,
          frame,
          pos: world(e.at),
          flame: e.flame && { count: e.flame.count, width: e.flame.width, height: e.flame.height, pos: world(e.flame.at), along: V(1, 0, 0).transformDirection(frame) },
          mirror: e.mirror && { size: e.mirror.size, pos: world(e.mirror.at) },
        });
      }
    },
  };
}

/**
 * One point light per emitter, flames where there is fire, and a glow in the air for those that have one.
 * `light`: what each kind gives; an entry's own `light` overrides it. → the glows, for the stage's air pass.
 */
export function lightEmitters(scene: THREE.Scene, emitters: readonly Emitter[], light: Readonly<Record<EmitterKind, EmitterLight>>): Glow[] {
  const glows: Glow[] = [], nth: Partial<Record<EmitterKind, number>> = {};
  for (const e of emitters) {
    const spec: EmitterLight = { ...light[e.kind], ...e.entry.light };
    e.spec = spec;
    const n = (nth[e.kind] ?? -1) + 1;
    nth[e.kind] = n;
    e.phase = n * 1.7; // two fires never flicker together
    const point = new THREE.PointLight(spec.color, spec.intensity, 0, 2);
    point.position.copy(e.pos);
    if (spec.shadow) {
      point.castShadow = true;
      point.shadow.mapSize.set(512, 512);
      point.shadow.bias = -0.002;
      point.shadow.radius = 4;
    }
    e.light = point;
    scene.add(point);
    const flame = e.flame;
    if (flame) {
      const flames = makeFlames(flame.count, { width: flame.width, height: flame.height });
      flames.group.position.copy(flame.pos);
      // the tongues stand in a row along the piece, whichever way it faces
      flames.group.children.forEach((m, i) => m.position.copy(flame.along).multiplyScalar((i - (flame.count - 1) / 2) * 0.16));
      e.flames = flames;
      scene.add(flames.group);
    }
    if (spec.air) {
      e.glow = { pos: e.pos, color: new THREE.Color(), radius: spec.air.radius, base: spec.air.color };
      glows.push(e.glow);
    }
  }
  return glows;
}

/** Every emitter flickers in its own way. → how the first fire stands just now (around 1), for whatever breathes with it. */
export function waverEmitters(emitters: readonly Emitter[], { dt, time, camera }: { dt: number; time: number; camera: THREE.Camera }): number {
  let fire = 1;
  for (const e of emitters) {
    if (!e.light || !e.spec) continue;
    const k = WAVER[e.kind](time + (e.phase ?? 0));
    e.light.intensity = e.spec.intensity * k;
    if (e.kind === "fire" && e.phase === 0) fire = k;
    // a fire's glow breathes with it; a lamp's holds
    e.glow?.color.setRGB(...e.glow.base).multiplyScalar(e.kind === "fire" ? k : 1);
    e.flames?.update(dt, camera);
  }
  return fire;
}
