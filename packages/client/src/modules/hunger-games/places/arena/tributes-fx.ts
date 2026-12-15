import * as THREE from "three";
import type { Orb } from "../../../../stage/kit/orb.ts";
import type { Move } from "../../beats.ts";
import type { SlotIndex } from "../../board/recipes/slots.ts";
import type { HeartChange } from "../../tags/tags.ts";
import type { ItemHolder } from "./held.ts";

/**
 * Shared types and FX helpers for arena tributes: ribbon trails, soft dot sprite texture, and live tribute records.
 */

/** Target accepted by `ArenaTributes.look` and `lookAll`. */
export type GazeTarget = string | "camera" | THREE.Vector3 | { readonly toward: string } | null;

/** Placement entry accepted by `ArenaTributes.set`. */
export interface TributeSpotSpec {
  readonly id: string;
  readonly hex: string;
  readonly slot: SlotIndex;
}

/** Live per-tribute state inside `ArenaTributes`. */
export interface LiveTribute {
  readonly id: string;
  orb: Orb;
  hex: string;
  slot: SlotIndex;
  readonly ground: THREE.Vector3;
  readonly middle: THREE.Vector3;
  readonly push: THREE.Vector3;
  lift: number;
  readonly lean: THREE.Vector3;
  gaze: THREE.Vector3 | null;
  away: boolean;
}

/** Controller for all live tribute orbs and effects in the arena. */
export interface ArenaTributes {
  readonly fx: THREE.Group;
  set(list: readonly TributeSpotSpec[]): void;
  has(id: string): boolean;
  ground(id: string): THREE.Vector3;
  middle(id: string): THREE.Vector3;
  holder(id: string): ItemHolder;
  seat(id: string): LiveTribute | undefined;
  all(): string[];
  accent(id: string): string;
  look(id: string, at: GazeTarget): void;
  lookAll(at: GazeTarget): void;
  speak(id: string | null, listeners?: readonly string[]): void;
  whisper(id: string, to: string): number;
  hush(): void;
  travel(moves: readonly Move[]): number;
  dash(id: string, at: THREE.Vector3, options?: { readonly reach?: number; readonly onHit?: () => void }): number;
  flinch(id: string, from: THREE.Vector3, strength?: number): void;
  hurt(id: string, hearts: HeartChange): void;
  die(id: string): number;
  beside(id: string, metres?: number): THREE.Vector3;
  run(act: ArenaAct): void;
  update(dt: number, camera: THREE.Camera, height: number): void;
  dispose(): void;
}

/** One timed animation run by the arena's tribute or loot loop. `update` returns true when finished. */
export interface ArenaAct {
  readonly whisper?: boolean;
  update(dt: number): boolean;
  dispose?(): void;
}

/** Ribbon trail left behind a travelling tribute orb. */
export interface TravelTrail {
  add(p: THREE.Vector3, side: THREE.Vector3): void;
  update(dt: number, fade?: number): void;
  dispose(): void;
}

interface TrailSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sz: number;
  age: number;
}

let cachedDot: THREE.CanvasTexture | null = null;

/** Soft radial dot texture used by whisper motes (memoised on first call; transparent alpha cannot be baked). */
export function softDot(): THREE.CanvasTexture {
  if (cachedDot) return cachedDot;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  cachedDot = new THREE.CanvasTexture(c);
  return cachedDot;
}

/** Additive glowing ribbon trail attached to `parent` in `colour`. */
export function makeTrail(parent: THREE.Object3D, colour: THREE.ColorRepresentation): TravelTrail {
  const N = 48;
  const pos = new Float32Array(N * 2 * 3);
  const col = new Float32Array(N * 2 * 3);
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3);
  const colAttr = new THREE.BufferAttribute(col, 3);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("color", colAttr);
  const index: number[] = [];
  for (let i = 0; i < N - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  parent.add(mesh);
  const c = new THREE.Color(colour);
  const pts: TrailSample[] = [];
  return {
    add(p, side) {
      pts.unshift({ x: p.x, y: p.y, z: p.z, sx: side.x, sz: side.z, age: 0 });
      if (pts.length > N) pts.pop();
    },
    update(dt, fade = 1) {
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        if (!p) break;
        if (i < pts.length) p.age += dt;
        const live = i < pts.length ? Math.max(0, 1 - p.age / 1.6) * fade : 0;
        const w = 0.16 * (0.4 + 0.6 * live);
        pos.set([p.x + p.sx * w, p.y, p.z + p.sz * w, p.x - p.sx * w, p.y, p.z - p.sz * w], i * 6);
        const g = live * live * 2.2;
        col.set([c.r * g, c.g * g, c.b * g, c.r * g, c.g * g, c.b * g], i * 6);
      }
      posAttr.needsUpdate = colAttr.needsUpdate = true;
    },
    dispose() {
      parent.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
