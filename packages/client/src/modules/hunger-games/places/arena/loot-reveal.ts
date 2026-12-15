import type { PodKind } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { softFalloff } from "../../../../stage/kit/textures.ts";
import type { PodDrop } from "../../props/pod-drop.ts";
import type { Pod } from "../../props/pod.ts";
import type { HeldItems } from "./held.ts";
import type { ArenaAct, ArenaTributes } from "./tributes-fx.ts";

/**
 * Pod opening and item-reveal animations for `makeLoot` (both taken into a tribute's orb and left back in the pod).
 */

/** Minimal lent pod record accepted by `ArenaLoot.fetch` (from board pods or spoils heaps). */
export interface LentPod {
  readonly pod: Pod;
  readonly home: THREE.Vector3;
  readonly turn: number;
}

/** Waiting pod beside a tribute ready to open. */
export interface WaitingPod {
  readonly pod: Pod;
  readonly group: THREE.Group;
  readonly lent?: LentPod | null;
  readonly drop?: PodDrop;
  readonly at: THREE.Vector3;
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Shared context passed from `makeLoot` into the pod-reveal helpers. */
export interface LootRevealEnv {
  readonly scene: THREE.Scene;
  readonly size: number;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly eye: THREE.Vector3;
  readonly waiting: Map<string, WaitingPod>;
  readonly run: (act: ArenaAct) => void;
  readonly release: (w: WaitingPod) => void;
}

/** Options for opening a waiting pod. */
export interface OpenPodOptions {
  readonly onTaken?: () => void;
  readonly left?: boolean;
  readonly onBack?: () => void;
}

/** Plays the pod opening, item reveal, and either taking or re-closing/returning when left. */
export function openWaitingPod(env: LootRevealEnv, seat: string, kind: PodKind, options: OpenPodOptions = {}): number {
  const { scene, size, tributes, held, eye, waiting, run, release } = env;
  const { onTaken = () => {}, left = false, onBack = () => {} } = options;
  const w = waiting.get(seat);
  if (!w) return 0;
  const OPEN = 0.8;
  const POP = 0.35;
  const SHOW = 2.8;
  const TAKE = 0.7;
  if (left) return leaveWaitingPod(env, seat, w, kind, { OPEN, POP, SHOW, onBack });

  const item = held.loose(kind, { height: size * 1.05, width: size * 1.7 });
  const g = item.group;
  g.visible = false;
  const middle = w.group.position.clone().setY(w.group.position.y + size * 0.5);
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: softFalloff(), color: 0xffc47a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  flash.position.copy(middle);
  flash.renderOrder = 6;
  flash.visible = false;
  scene.add(flash);
  let clock = 0;
  let swapped = false;
  w.pod.setOpen(true);
  const face = (): number => Math.atan2(eye.x - middle.x, eye.z - middle.z);
  run({
    update(dt) {
      clock += dt;
      if (!swapped) {
        w.pod.update(dt * (w.lent ? 0.8 : 1.8));
        if (clock >= OPEN) {
          swapped = true;
          w.group.visible = false;
          g.visible = flash.visible = true;
          g.position.copy(middle);
          g.rotation.set(0, face(), 0);
        }
        return false;
      }
      const t = clock - OPEN;
      const mid = tributes.has(seat) ? tributes.middle(seat) : middle;
      const f = Math.min(1, t / POP);
      flash.material.opacity = (1 - f) ** 2 * 0.9;
      flash.scale.setScalar(size * (1.2 + 1.6 * f));
      if (t < POP + SHOW) {
        g.scale.setScalar(0.85 + 0.15 * ease(f));
        g.position.copy(middle).setY(middle.y + 0.04 * Math.sin((t / 3.2) * Math.PI));
        g.rotation.y = face() + 0.3 * Math.sin((t / 7) * Math.PI * 2);
        return false;
      }
      const k = ease((t - POP - SHOW) / TAKE);
      g.position.lerpVectors(middle, mid, k * k);
      g.scale.setScalar(Math.max(0.001, 1 - k));
      if (k >= 1) {
        onTaken();
        release(w);
        waiting.delete(seat);
        return true;
      }
      return false;
    },
    dispose() {
      item.dispose();
      scene.remove(flash);
      flash.material.dispose();
    },
  });
  return OPEN + POP + SHOW + TAKE;
}

function leaveWaitingPod(
  env: LootRevealEnv,
  seat: string,
  w: WaitingPod,
  kind: PodKind,
  { OPEN, POP, SHOW, onBack }: { readonly OPEN: number; readonly POP: number; readonly SHOW: number; readonly onBack: () => void },
): number {
  const { scene, size, held, eye, waiting, run, release } = env;
  const CLOSE = 1.4;
  const home = w.lent?.home ?? w.group.position.clone().setY(w.group.position.y - size * 1.2);
  const item = held.loose(kind, { height: size * 1.05, width: size * 1.7 });
  const g = item.group;
  g.visible = false;
  const at = w.group.position.clone();
  const middle = at.clone().setY(at.y + size * 0.5);
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: softFalloff(), color: 0xffc47a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  flash.position.copy(middle);
  flash.renderOrder = 6;
  flash.visible = false;
  scene.add(flash);
  const face = (): number => Math.atan2(eye.x - middle.x, eye.z - middle.z);
  const dist = at.distanceTo(home);
  const BACK = Math.max(1.2, dist / 4.2);
  const turn0 = w.group.rotation.y;
  const turn1 = w.lent?.turn ?? turn0;
  const rate = w.lent ? 0.8 : 1.8;
  let clock = 0;
  let phase = 0;
  w.pod.setOpen(true);
  run({
    update(dt) {
      clock += dt;
      if (phase === 0) {
        w.pod.update(dt * rate);
        if (clock >= OPEN) {
          phase = 1;
          w.group.visible = false;
          g.visible = flash.visible = true;
          g.position.copy(middle);
          g.rotation.set(0, face(), 0);
        }
        return false;
      }
      const t = clock - OPEN;
      if (phase === 1) {
        const f = Math.min(1, t / POP);
        flash.material.opacity = (1 - f) ** 2 * 0.9;
        flash.scale.setScalar(size * (1.2 + 1.6 * f));
        g.scale.setScalar(0.85 + 0.15 * ease(f));
        g.position.copy(middle).setY(middle.y + 0.04 * Math.sin((t / 3.2) * Math.PI));
        g.rotation.y = face() + 0.3 * Math.sin((t / 7) * Math.PI * 2);
        if (t >= POP + SHOW) {
          phase = 2;
          g.visible = false;
          w.group.visible = flash.visible = true;
          w.pod.setOpen(false);
        }
        return false;
      }
      const u = t - POP - SHOW;
      if (phase === 2) {
        const f = Math.min(1, u / 0.4);
        flash.material.opacity = (1 - f) ** 2 * 0.9;
        flash.scale.setScalar(size * (1.6 - 0.6 * f));
        flash.visible = f < 1;
        w.pod.update(dt * (rate - 0.8));
        if (u >= CLOSE) phase = 3;
        return false;
      }
      const k = ease((u - CLOSE) / BACK);
      w.group.position.lerpVectors(at, home, k);
      if (w.lent) w.group.position.y += Math.sin(Math.PI * k) * Math.min(1.1, 0.35 + dist * 0.09);
      w.group.rotation.y = turn0 + (turn1 - turn0) * k + (w.lent ? Math.sin(Math.PI * k) * 0.9 : 0);
      if (k < 1) return false;
      waiting.delete(seat);
      if (w.lent) {
        w.group.position.copy(home);
        w.group.rotation.y = turn1;
        onBack();
      } else {
        release(w);
      }
      return true;
    },
    dispose() {
      item.dispose();
      scene.remove(flash);
      flash.material.dispose();
    },
  });
  return OPEN + POP + SHOW + CLOSE + BACK;
}
