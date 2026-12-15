import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import type { HungerGamesEffect, Spot } from "../../beats.ts";
import type { ShotExtra } from "../../shots/arena-shots.ts";
import type { HeartChange } from "../../tags/tags.ts";
import type { ArenaField } from "./field/types.ts";
import type { HeldItems } from "./held.ts";
import type { ArenaLoot } from "./loot.ts";
import type { ArenaSpoils } from "./spoils.ts";
import type { ArenaTributes } from "./tributes-fx.ts";

/**
 * Shared arena effect state and multi-step arena effect animations (`use`, `draw`, `trap`, `search`, `choke`).
 */

/** Mutable arena effect state shared between `place-effects.ts`, `place-set.ts`, and `place.ts`. */
export interface ArenaEffectState {
  pods: Record<string, number>;
  hearts: Record<string, number>;
  maxHearts: number;
  readonly spots: Map<SeatId, Spot>;
  readonly outSeats: Set<SeatId>;
  readonly lying: THREE.Vector3[];
  readonly extra: ShotExtra;
}

/** Shared handles passed from `makeArenaEffects` into timed effect helpers. */
export interface EffectActEnv {
  readonly state: ArenaEffectState;
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly loot: ArenaLoot;
  readonly spoils: ArenaSpoils;
  readonly noteHearts: (seat: SeatId, has: number) => void;
  readonly heartsNow: (seat: SeatId, has: number) => HeartChange;
  readonly showPods: () => void;
  readonly after: (seconds: number, then: () => void) => void;
}

/** Plays raising and consuming a held item (`use`). */
export function playUse(env: EffectActEnv, e: Extract<HungerGamesEffect, { readonly type: "use" }>): number {
  const { tributes, held, noteHearts } = env;
  if (e.hearts !== undefined) noteHearts(e.seat, e.hearts);
  if (!tributes.has(e.seat)) return 0;
  if (!held.of(e.seat).includes(e.kind)) {
    if (!e.bring) return 0;
    held.set(e.seat, tributes.holder(e.seat), [...held.of(e.seat), e.kind]);
  }
  held.pose(e.seat, e.kind, "raised");
  tributes.look(e.seat, null);
  let t = 0;
  tributes.run({
    update(dt) {
      t += dt;
      if (t > 2.3) {
        held.drop(e.seat, e.kind);
        return true;
      }
      return false;
    },
  });
  return 2.8;
}

/** Plays fetching a pod (from a heap first, else the board) and opening it (`draw`). */
export function playDraw(env: EffectActEnv, e: Extract<HungerGamesEffect, { readonly type: "draw" }>): number {
  const { state, tributes, loot, spoils, noteHearts, showPods } = env;
  noteHearts(e.seat, e.hearts);
  if (!tributes.has(e.seat)) return 0;
  const left = e.disposition === "left";
  const lent = e.hex ? spoils.lend(e.hex) : null;
  const cross = loot.fetch(e.seat, e.hex && state.pods[e.hex] ? e.hex : null, { lent });
  const w = loot.waiting(e.seat);
  state.extra.pod = w?.at ?? null;
  tributes.look(e.seat, w?.group.position ?? null);
  let t = 0;
  let opened = false;
  const seat = e.seat;
  const hex = e.hex;
  tributes.run({
    update(dt) {
      t += dt;
      if (!opened && t >= cross) {
        opened = true;
        const took = loot.open(seat, e.kind, { left, onBack: () => spoils.back(lent) });
        let u = 0;
        tributes.run({
          update(d2) {
            u += d2;
            if (u < took) return false;
            if (!left) {
              spoils.gone(lent);
              if (hex && state.pods[hex]) state.pods = { ...state.pods, [hex]: state.pods[hex]! - 1 };
              showPods();
            }
            tributes.look(seat, null);
            return true;
          },
        });
      }
      return opened;
    },
  });
  return cross + (left ? 6.4 : 4.8);
}

/** Plays springing a ground trap beneath a tribute (`trap`). */
export function playTrap(env: EffectActEnv, e: { readonly seat: SeatId; readonly hearts: number }): number {
  const { tributes, held, heartsNow } = env;
  if (!tributes.has(e.seat)) return 0;
  const g = tributes.ground(e.seat).clone();
  const item = held.loose("trap", { lying: true, width: 0.95, height: 9 });
  const half = new THREE.Box3().setFromObject(item.group).getSize(new THREE.Vector3()).y / 2;
  item.group.position.set(g.x, g.y + half, g.z);
  item.group.scale.setScalar(0.001);
  tributes.flinch(e.seat, g.clone().add(new THREE.Vector3(0.3, 0, 0.2)), 0.35);
  tributes.hurt(e.seat, heartsNow(e.seat, e.hearts));
  let t = 0;
  tributes.run({
    update(dt) {
      t += dt;
      const k = Math.min(1, t / 0.16);
      const out = Math.max(0, (t - 3.4) / 0.4);
      item.group.scale.setScalar(Math.max(0.001, (1 - (1 - k) ** 3 + 0.18 * Math.sin(k * Math.PI)) * (1 - out)));
      return out >= 1;
    },
    dispose() {
      item.dispose();
    },
  });
  return 3.9;
}

/** Plays looking round the ground when scavenging finds nothing (`search`). */
export function playSearch(env: EffectActEnv, e: Extract<HungerGamesEffect, { readonly type: "search" }>): number {
  const { tributes, after } = env;
  if (!tributes.has(e.seat)) return 0;
  const g = tributes.ground(e.seat);
  const at = (a: number): THREE.Vector3 => new THREE.Vector3(g.x + Math.sin(a) * 1.1, g.y, g.z + Math.cos(a) * 1.1);
  const a0 = Math.atan2(-g.x, -g.z);
  for (const [wait, a] of [[0, a0 + 0.9], [1.0, a0 - 0.8], [2.0, a0 + 0.2]] as const) {
    after(wait, () => tributes.look(e.seat, at(a)));
  }
  after(3.0, () => tributes.look(e.seat, null));
  return 3.4;
}

/** Plays a closure-fog surge and flinch/heart loss (`choke`). */
export function playChoke(env: EffectActEnv, e: { readonly seat: SeatId; readonly hearts: number }): number {
  const { field, tributes, heartsNow, after } = env;
  if (!tributes.has(e.seat)) return 0;
  const seatHex = tributes.seat(e.seat)?.hex;
  if (seatHex) field.closure.surge(seatHex);
  const g = tributes.ground(e.seat).clone();
  after(1.3, () => {
    tributes.flinch(e.seat, g.clone().add(new THREE.Vector3(0.2, 0, 0.3)), 0.3);
    tributes.hurt(e.seat, heartsNow(e.seat, e.hearts));
  });
  return 4;
}
