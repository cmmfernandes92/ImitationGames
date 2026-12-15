import type { PodKind } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { softFalloff } from "../../../../stage/kit/textures.ts";
import type { ArenaField } from "./field/types.ts";
import type { HeldItems } from "./held.ts";
import { makeSpoilsHeaps, type HeapPodEntry, type LyingThing } from "./spoils-heaps.ts";
import type { ArenaTributes } from "./tributes.ts";
import type { ArenaAct } from "./tributes-fx.ts";

/**
 * Dead tributes' fallen items and pod heaps in the arena: items scatter on death, killers take one, and the rest
 * close into pods on the spot until the next morning.
 */

export type { HeapPodEntry } from "./spoils-heaps.ts";

/** Controller for fallen items and pod heaps left where tributes die. */
export interface ArenaSpoils {
  fall(dead: string, kinds: readonly PodKind[], at: { readonly from: THREE.Vector3; readonly ground: THREE.Vector3 }): number;
  lay(dead: string, kinds: readonly PodKind[], ground: THREE.Vector3): void;
  take(seat: string, dead: string, kind: PodKind): number;
  at(dead: string, kind?: PodKind): THREE.Vector3 | null;
  pile(dead: string, spec: { readonly hex: string; readonly count: number; readonly ground: THREE.Vector3 }): number;
  heap(dead: string, hex: string, ground: THREE.Vector3, count: number): void;
  heaped(hex: string): number;
  lend(hex: string): HeapPodEntry | null;
  gone(entry: HeapPodEntry | null): void;
  back(entry: HeapPodEntry | null): void;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Creates the arena spoils manager for fallen items and dead-tribute pod heaps. */
export function makeSpoils({
  field,
  tributes,
  held,
  eye,
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly eye: THREE.Vector3;
}): ArenaSpoils {
  const scene = field.scene;
  const size = field.layout.pods.size;
  const lying = new Map<string, LyingThing[]>();
  let acts: ArenaAct[] = [];
  const run = (act: ArenaAct): void => {
    acts.push(act);
  };

  function make(kind: PodKind): Omit<LyingThing, "rest" | "turn"> {
    const item = held.loose(kind, { height: size * 0.55, width: size * 1.1, lying: true });
    const box = new THREE.Box3().setFromObject(item.group);
    return { kind, item, lift: -box.min.y };
  }

  function spots(ground: THREE.Vector3, n: number): THREE.Vector3[] {
    const toEye = Math.atan2(eye.x - ground.x, eye.z - ground.z);
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = toEye + (i - (n - 1) / 2) * 1.1;
      const r = 0.28 + 0.12 * (i % 2);
      const x = ground.x + Math.sin(a) * r;
      const z = ground.z + Math.cos(a) * r;
      out.push(new THREE.Vector3(x, field.heightAt(x, z), z));
    }
    return out;
  }

  const heaps = makeSpoilsHeaps({ field, eye, lying, spots, run });

  function layThings(dead: string, kinds: readonly PodKind[], ground: THREE.Vector3): LyingThing[] {
    const things: LyingThing[] = spots(ground, kinds.length).map((rest, i) => {
      const base = make(kinds[i]!);
      const turn = Math.random() * Math.PI * 2;
      const t: LyingThing = { ...base, rest, turn };
      t.item.group.position.copy(rest).setY(rest.y + t.lift);
      t.item.group.rotation.set(0, turn, 0);
      return t;
    });
    lying.set(dead, things);
    return things;
  }

  function fall(dead: string, kinds: readonly PodKind[], { from, ground }: { readonly from: THREE.Vector3; readonly ground: THREE.Vector3 }): number {
    if (!kinds.length) return 0;
    const things = layThings(dead, kinds, ground);
    const DELAY = 0.25;
    const FLIGHT = 0.75;
    for (const t of things) t.item.group.visible = false;
    let clock = 0;
    run({
      update(dt) {
        clock += dt;
        let done = true;
        things.forEach((t, i) => {
          const k = (clock - DELAY - i * 0.12) / FLIGHT;
          const g = t.item.group;
          if (k <= 0) {
            done = false;
            return;
          }
          g.visible = true;
          const e = Math.min(1, k);
          const end = t.rest.clone().setY(t.rest.y + t.lift);
          g.position.lerpVectors(from, end, e);
          g.position.y += Math.sin(Math.PI * e) * 0.35 + (k > 1 && k < 1.35 ? Math.sin(((k - 1) / 0.35) * Math.PI) * 0.05 : 0);
          g.rotation.set(Math.sin(Math.PI * e) * 0.9, t.turn + (1 - e) * 2.5, 0);
          g.scale.setScalar(0.3 + 0.7 * ease(e * 2));
          if (k < 1.35) done = false;
        });
        return done;
      },
    });
    return DELAY + FLIGHT + 0.12 * (things.length - 1) + 0.4;
  }

  function take(seat: string, dead: string, kind: PodKind): number {
    const things = lying.get(dead) ?? [];
    const t = things.find((x) => x.kind === kind);
    if (!t || !tributes.has(seat)) return 0;
    things.splice(things.indexOf(t), 1);
    const to = tributes.beside(seat, 0.95);
    const middle = to.clone().setY(to.y + size * 0.55);
    const g = t.item.group;
    const start = g.position.clone();
    const startTurn = g.rotation.y;
    const RISE = Math.max(1.1, start.distanceTo(middle) / 3.5);
    const SHOW = 2.6;
    const TAKE = 0.7;
    const arc = Math.min(0.9, 0.3 + start.distanceTo(middle) * 0.1);
    const shown = held.loose(kind, { height: size * 1.05, width: size * 1.7 });
    shown.group.visible = false;
    const face = (): number => Math.atan2(eye.x - middle.x, eye.z - middle.z);
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: softFalloff(), color: 0xffc47a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    flash.renderOrder = 6;
    flash.visible = false;
    scene.add(flash);
    tributes.look(seat, middle);
    let clock = 0;
    let swapped = false;
    run({
      update(dt) {
        clock += dt;
        if (clock < RISE) {
          const k = ease(clock / RISE);
          g.position.lerpVectors(start, middle, k);
          g.position.y += Math.sin(Math.PI * k) * arc;
          g.rotation.set(0, startTurn + (face() - startTurn) * k, 0);
          return false;
        }
        if (!swapped) {
          swapped = true;
          t.item.dispose();
          shown.group.visible = flash.visible = true;
          shown.group.position.copy(middle);
          flash.position.copy(middle);
        }
        const s = clock - RISE;
        const f = Math.min(1, s / 0.35);
        flash.material.opacity = (1 - f) ** 2 * 0.8;
        flash.scale.setScalar(size * (1 + 1.4 * f));
        if (s < SHOW) {
          shown.group.scale.setScalar(0.8 + 0.2 * ease(f));
          shown.group.position.copy(middle).setY(middle.y + 0.04 * Math.sin((s / 3.2) * Math.PI));
          shown.group.rotation.set(0, face() + 0.3 * Math.sin((s / 7) * Math.PI * 2), 0);
          return false;
        }
        const k = ease((s - SHOW) / TAKE);
        const dest = tributes.has(seat) ? tributes.middle(seat) : middle;
        shown.group.position.lerpVectors(middle, dest, k * k);
        shown.group.scale.setScalar(Math.max(0.001, 1 - k));
        if (k >= 1) {
          tributes.look(seat, null);
          return true;
        }
        return false;
      },
      dispose() {
        shown.dispose();
        scene.remove(flash);
        flash.material.dispose();
      },
    });
    return RISE + SHOW + TAKE;
  }

  return {
    fall,
    lay(dead, kinds, ground) {
      layThings(dead, kinds, ground);
    },
    take,
    pile: heaps.pile,
    heap: heaps.heap,
    at(dead, kind) {
      const things = lying.get(dead) ?? [];
      const t = kind ? things.find((x) => x.kind === kind) : things[0];
      return t ? t.rest.clone() : null;
    },
    heaped: heaps.heaped,
    lend: heaps.lend,
    gone: heaps.gone,
    back: heaps.back,
    clear() {
      for (const a of acts) a.dispose?.();
      acts = [];
      for (const things of lying.values()) for (const t of things) t.item.dispose();
      lying.clear();
      heaps.clear();
    },
    update(dt) {
      const running = acts;
      acts = [];
      for (const a of running) {
        if (a.update(dt)) a.dispose?.();
        else acts.push(a);
      }
      heaps.updatePods(dt);
    },
    dispose() {
      this.clear();
    },
  };
}
