import type { PodKind } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { impact } from "../../../../stage/kit/shatter.ts";
import { makePodDrop } from "../../props/pod-drop.ts";
import { makePod, type Pod } from "../../props/pod.ts";
import type { ArenaField } from "./field/types.ts";
import type { HeldItems } from "./held.ts";
import { openWaitingPod, type LentPod, type OpenPodOptions, type WaitingPod } from "./loot-reveal.ts";
import type { ArenaAct, ArenaTributes } from "./tributes-fx.ts";

/**
 * Pods in motion in the arena: sponsor parachute drops, scavenging fetches, and pod reveals.
 */

export type { LentPod, WaitingPod } from "./loot-reveal.ts";

/** Handle returned by `ArenaLoot.drop` so camera shots can track the falling pod. */
export interface DropTrack {
  readonly seconds: number;
  readonly watch: THREE.Vector3;
  readonly at: THREE.Vector3;
  readonly height: number;
  progress(): number;
}

/** Controller for sponsor drops, pod fetches, and pod openings. */
export interface ArenaLoot {
  drop(seat: string, options?: { readonly height?: number; readonly seconds?: number }): DropTrack;
  fetch(seat: string, hex: string | null, options?: { readonly lent?: LentPod | null }): number;
  open(seat: string, kind: PodKind, options?: OpenPodOptions): number;
  waiting(seat: string): WaitingPod | null;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Creates the arena loot controller for parachute drops, pod fetches, and reveals. */
export function makeLoot({
  field,
  tributes,
  held,
  eye,
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly eye: THREE.Vector3;
}): ArenaLoot {
  const scene = field.scene;
  const size = field.layout.pods.size;
  const waiting = new Map<string, WaitingPod>();
  let acts: ArenaAct[] = [];
  const run = (act: ArenaAct): void => {
    acts.push(act);
  };

  function release(w: WaitingPod): void {
    if (w.drop) {
      scene.remove(w.drop.group);
      w.drop.dispose();
    } else if (w.lent) {
      w.lent.pod.group.visible = false;
      field.mirror?.show(w.lent.pod.group, false);
    } else {
      scene.remove(w.group);
      w.pod.dispose();
    }
  }

  function drop(seat: string, { height = 30, seconds = 11 }: { readonly height?: number; readonly seconds?: number } = {}): DropTrack {
    const at = tributes.beside(seat, 1.05);
    const d = makePodDrop({ size, seed: 4, pod: { light: false, skin: field.pods.skin } });
    d.group.position.set(at.x, at.y + height, at.z);
    scene.add(d.group);
    const watch = new THREE.Vector3();
    let clock = 0;
    let down = false;
    let dust: ReturnType<typeof impact> | null = null;
    waiting.set(seat, { pod: d.pod, group: d.group, drop: d, at });
    run({
      update(dt) {
        clock += dt;
        const k = Math.min(1, clock / seconds);
        const fall = 1 - (1 - k) ** 1.6;
        if (!down) {
          d.group.position.y = at.y + height * (1 - fall);
          d.group.position.x = at.x + Math.sin(clock * 0.5) * 0.5 * (1 - fall);
          d.update(dt);
          if (k >= 1) {
            down = true;
            dust = impact(at.clone(), scene, { seed: 2, reach: 0.5 });
            field.mirror?.show(d.pod.group, field.hexAt(at.x, at.z) === "0,0");
          }
        } else {
          const c = Math.min(1, (clock - seconds) / 0.6);
          const g = d.parachute.group;
          g.scale.setScalar(Math.max(0.001, (1 - c) ** 2));
          g.position.y += dt * 1.5;
          g.visible = c < 1;
          d.pod.update(dt);
          dust?.update(dt);
        }
        watch.copy(d.group.position).setY(d.group.position.y + size * 0.6);
        if (clock > seconds + 1.4) {
          dust?.dispose();
          dust = null;
          return true;
        }
        return false;
      },
      dispose() {
        dust?.dispose();
      },
    });
    watch.copy(d.group.position).setY(d.group.position.y + size * 0.6);
    return { seconds: seconds + 0.9, watch, at, height, progress: () => Math.min(1, clock / seconds) };
  }

  function fetch(seat: string, hex: string | null, { lent = null }: { readonly lent?: LentPod | null } = {}): number {
    const to = tributes.beside(seat, 0.95);
    const entry: LentPod | null = lent ?? (hex ? field.pods.top(hex) : null);
    let pod: Pod;
    let group: THREE.Group;
    let from: THREE.Vector3;
    if (entry) {
      pod = entry.pod;
      group = entry.pod.group;
      from = entry.home.clone();
    } else {
      pod = makePod({ size, seed: 6, light: false, skin: field.pods.skin });
      group = pod.group;
      from = to.clone().setY(to.y - size * 1.2);
      scene.add(group);
    }
    waiting.set(seat, { pod, group, lent: entry, at: to });
    const dist = from.distanceTo(to);
    const seconds = Math.max(1.4, dist / 4.2);
    let clock = 0;
    const turn0 = group.rotation.y;
    const face = Math.atan2(tributes.ground(seat).x - to.x, tributes.ground(seat).z - to.z);
    run({
      update(dt) {
        clock += dt;
        const k = ease(clock / seconds);
        group.position.lerpVectors(from, to, k);
        group.position.y += Math.sin(Math.PI * k) * Math.min(1.1, 0.35 + dist * 0.09);
        group.rotation.y = turn0 + (face - turn0) * k + Math.sin(Math.PI * k) * 0.9;
        return clock >= seconds;
      },
    });
    return seconds + 0.15;
  }

  const revealEnv = { scene, size, tributes, held, eye, waiting, run, release };

  return {
    drop,
    fetch,
    open: (seat, kind, options) => openWaitingPod(revealEnv, seat, kind, options),
    waiting: (seat) => waiting.get(seat) ?? null,
    clear() {
      for (const a of acts) a.dispose?.();
      acts = [];
      for (const w of waiting.values()) release(w);
      waiting.clear();
    },
    update(dt) {
      const running = acts;
      acts = [];
      for (const a of running) {
        if (a.update(dt)) a.dispose?.();
        else acts.push(a);
      }
    },
    dispose() {
      this.clear();
    },
  };
}
