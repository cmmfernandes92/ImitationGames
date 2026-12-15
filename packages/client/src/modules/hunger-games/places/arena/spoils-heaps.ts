import type { PodKind } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { softFalloff } from "../../../../stage/kit/textures.ts";
import { makePod, type Pod } from "../../props/pod.ts";
import type { ArenaField } from "./field/types.ts";
import type { LooseItem } from "./held.ts";
import type { LentPod } from "./loot.ts";
import type { ArenaAct } from "./tributes-fx.ts";

/**
 * Dead-tribute pod heaps: closing remaining fallen items into pods, lending a heap pod to scavenging, and
 * returning or disposing it afterwards.
 */

/** One fallen loose item lying where its tribute died. */
export interface LyingThing {
  readonly kind: PodKind;
  readonly item: LooseItem;
  readonly lift: number;
  rest: THREE.Vector3;
  turn: number;
}

/** One pod inside a dead tribute's heap, lendable to `ArenaLoot.fetch`. */
export interface HeapPodEntry extends LentPod {
  heap?: SpoilsHeap;
}

/** Collection of heap pods belonging to one dead tribute on `hex`. */
export interface SpoilsHeap {
  readonly hex: string;
  readonly pods: HeapPodEntry[];
  readonly lent: Set<HeapPodEntry>;
}

/** Heap controller owned by `makeSpoils`. */
export interface SpoilsHeaps {
  pile(dead: string, spec: { readonly hex: string; readonly count: number; readonly ground: THREE.Vector3 }): number;
  heap(dead: string, hex: string, ground: THREE.Vector3, count: number): void;
  heaped(hex: string): number;
  lend(hex: string): HeapPodEntry | null;
  gone(entry: HeapPodEntry | null): void;
  back(entry: HeapPodEntry | null): void;
  clear(): void;
  updatePods(dt: number): void;
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Creates the pod-heap half of `makeSpoils`. */
export function makeSpoilsHeaps({
  field,
  eye,
  lying,
  spots,
  run,
}: {
  readonly field: ArenaField;
  readonly eye: THREE.Vector3;
  readonly lying: Map<string, LyingThing[]>;
  readonly spots: (ground: THREE.Vector3, n: number) => THREE.Vector3[];
  readonly run: (act: ArenaAct) => void;
}): SpoilsHeaps {
  const scene = field.scene;
  const size = field.layout.pods.size;
  const heaps = new Map<string, SpoilsHeap>();

  function podAt(at: THREE.Vector3, seed: number): HeapPodEntry {
    const pod: Pod = makePod({ size, seed, light: false, skin: field.pods.skin });
    const home = new THREE.Vector3(at.x, field.heightAt(at.x, at.z), at.z);
    const turn = Math.atan2(eye.x - home.x, eye.z - home.z);
    pod.group.position.copy(home);
    pod.group.rotation.y = turn;
    scene.add(pod.group);
    return { pod, home, turn };
  }

  const heapOf = (dead: string, hex: string): SpoilsHeap => {
    let h = heaps.get(dead);
    if (!h) {
      h = { hex, pods: [], lent: new Set() };
      heaps.set(dead, h);
    }
    return h;
  };

  function pile(dead: string, { hex, count, ground }: { readonly hex: string; readonly count: number; readonly ground: THREE.Vector3 }): number {
    const things = lying.get(dead) ?? [];
    lying.delete(dead);
    const n = Math.max(count, things.length);
    if (!n) return 0;
    const rests = things.length < n && ground ? spots(ground, n).slice(things.length) : [];
    const heap = heapOf(dead, hex);
    const LIFT = 0.35;
    const STAGGER = 0.22;
    const CLOSE = 1.4;
    const each = [
      ...things.map((t) => ({ t: t as LyingThing | null, rest: t.rest })),
      ...rests.map((rest) => ({ t: null as LyingThing | null, rest })),
    ].map(({ t, rest }, i) => {
      const e = podAt(rest, 21 + i * 5);
      e.pod.setOpen(true, true);
      e.pod.group.visible = false;
      const flash = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: softFalloff(), color: 0xffc47a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      );
      flash.renderOrder = 6;
      flash.visible = false;
      flash.position.copy(rest).setY(rest.y + size * 0.5);
      scene.add(flash);
      heap.pods.push(e);
      return { t, e, flash, start: t?.item.group.position.clone() ?? null, at: i * STAGGER, swapped: false };
    });
    let clock = 0;
    run({
      update(dt) {
        clock += dt;
        let done = true;
        for (const x of each) {
          const s = clock - x.at;
          if (s < 0) {
            done = false;
            continue;
          }
          if (s < LIFT && x.t && x.start) {
            const k = ease(s / LIFT);
            const g = x.t.item.group;
            g.position.copy(x.start).setY(x.start.y + k * size * 0.35);
            g.scale.setScalar(1 - 0.15 * k);
            done = false;
            continue;
          }
          if (!x.swapped) {
            x.swapped = true;
            x.t?.item.dispose();
            x.e.pod.group.visible = x.flash.visible = true;
            x.e.pod.setOpen(false);
          }
          const f = Math.min(1, (s - LIFT) / 0.4);
          x.flash.material.opacity = (1 - f) ** 2 * 0.9;
          x.flash.scale.setScalar(size * (1.6 - 0.6 * f));
          x.flash.visible = f < 1;
          if (s < LIFT + CLOSE) done = false;
        }
        return done;
      },
      dispose() {
        for (const x of each) {
          scene.remove(x.flash);
          x.flash.material.dispose();
        }
      },
    });
    return LIFT + CLOSE + STAGGER * (each.length - 1);
  }

  function lastHeap(hex: string): SpoilsHeap | null {
    let found: SpoilsHeap | null = null;
    for (const h of heaps.values()) if (h.hex === hex && h.pods.length) found = h;
    return found;
  }

  return {
    pile,
    heap(dead, hex, ground, count) {
      const h = heapOf(dead, hex);
      spots(ground, count).forEach((rest, i) => h.pods.push(podAt(rest, 21 + i * 5)));
    },
    heaped(hex) {
      let n = 0;
      for (const h of heaps.values()) if (h.hex === hex) n += h.pods.length + h.lent.size;
      return n;
    },
    lend(hex) {
      const h = lastHeap(hex);
      if (!h) return null;
      const e = h.pods.pop()!;
      h.lent.add(e);
      e.heap = h;
      return e;
    },
    gone(e) {
      if (!e?.heap) return;
      e.heap.lent.delete(e);
      scene.remove(e.pod.group);
      e.pod.dispose();
    },
    back(e) {
      if (!e?.heap) return;
      e.heap.lent.delete(e);
      e.heap.pods.push(e);
      e.pod.group.position.copy(e.home);
      e.pod.group.rotation.set(0, e.turn, 0);
      e.pod.group.scale.setScalar(1);
      e.pod.group.visible = true;
      e.pod.setOpen(false, true);
    },
    clear() {
      for (const h of heaps.values()) {
        for (const e of [...h.pods, ...h.lent]) {
          scene.remove(e.pod.group);
          e.pod.dispose();
        }
      }
      heaps.clear();
    },
    updatePods(dt) {
      for (const h of heaps.values()) {
        for (const e of [...h.pods, ...h.lent]) if (e.pod.group.visible) e.pod.update(dt);
      }
    },
  };
}
