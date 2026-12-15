import * as THREE from "three";
import { impact, shatter } from "../../../../stage/kit/shatter.ts";
import type { Move } from "../../beats.ts";
import type { SlotIndex } from "../../board/recipes/slots.ts";
import type { Tags } from "../../tags/tags.ts";
import type { ArenaField } from "./field/types.ts";
import { makeWay, route, type GroundObstacle } from "./paths.ts";
import { makeTrail, type ArenaAct, type LiveTribute } from "./tributes-fx.ts";

/**
 * Timed motion and combat acts for arena tributes: slot-to-slot travel, melee dashes, flinches, and shattering deaths.
 */

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const SPEED = 3.2;

/** Shared handles needed by tribute motion/combat acts. */
export interface TributeActsEnv {
  readonly field: ArenaField;
  readonly fx: THREE.Group;
  readonly tags: Tags;
  readonly who: Map<string, LiveTribute>;
  readonly radius: number;
  readonly hexSize: number;
  readonly accentOf: (id: string) => string;
  readonly orbSpec: (t: { readonly id: string; readonly hex: string; readonly slot: SlotIndex }) => {
    readonly id: string;
    readonly hex: string;
    readonly slot: SlotIndex;
  };
  readonly run: (act: ArenaAct) => void;
}

/** Motion and combat acts attached to `ArenaTributes`. */
export interface TributeActs {
  travel(moves: readonly Move[]): number;
  dash(id: string, at: THREE.Vector3, options?: { readonly reach?: number; readonly onHit?: () => void }): number;
  flinch(id: string, from: THREE.Vector3, strength?: number): void;
  die(id: string): number;
}

/** Creates the timed travel, dash, flinch, and death acts for arena tributes. */
export function makeTributeActs(env: TributeActsEnv): TributeActs {
  const { field, fx, tags, who, radius: R, hexSize: S, accentOf, orbSpec, run } = env;

  function obstacles(): GroundObstacle[] {
    const out: GroundObstacle[] = [{ at: [0, 0], r: (S / 3) * 0.9 }];
    for (const h of field.hexes) for (const e of field.pods.entries(h.key)) out.push({ at: [e.home.x, e.home.z], r: 0.35 });
    return out;
  }

  function travel(moves: readonly Move[]): number {
    const obs = obstacles();
    const going = moves
      .map((m, i) => {
        const t = who.get(m.seat);
        if (!t) return null;
        const end = field.slotPoint(m.to.hex, m.to.slot as SlotIndex);
        const way = makeWay(route([t.ground.x, t.ground.z], [end.x, end.z], obs, { margin: R + 0.25, side: i % 2 ? 1 : -1 }));
        return { t, m, way, seconds: Math.max(2.6, way.length / SPEED), delay: i * 0.12, trail: makeTrail(fx, accentOf(m.seat)), ahead: V(0, 0, 0), y: t.ground.y };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
    if (!going.length) return 0;
    const total = Math.max(...going.map((g) => g.delay + g.seconds));
    let clock = 0;
    let landed = false;
    const side = V(0, 0, 0);
    run({
      update(dt) {
        clock += dt;
        if (landed) {
          for (const g of going) g.trail.update(dt);
          return clock > total + 1.7;
        }
        for (const g of going) {
          const k = ease((clock - g.delay) / g.seconds);
          const [x, z] = g.way.at(k);
          const [ax, az] = g.way.ahead(k);
          const at = field.carry(g.t.id, x, z);
          g.y += (at.y - g.y) * (1 - Math.exp(-dt * 10));
          g.t.ground.set(x, g.y, z);
          const pace = Math.sin(Math.PI * Math.min(1, Math.max(0, (clock - g.delay) / g.seconds)));
          g.t.lean.set(az, 0, -ax).multiplyScalar(0.26 * pace);
          g.t.gaze = g.ahead.set(x + ax * 4, g.y + R, z + az * 4);
          if (pace > 0.02) g.trail.add(V(x, g.y + 0.05, z), side.set(-az, 0, ax));
          g.trail.update(dt);
        }
        if (clock >= total && !landed) {
          landed = true;
          const list = [...who.values()].map((t) => {
            const m = moves.find((x) => x.seat === t.id);
            return { id: t.id, hex: m ? m.to.hex : t.hex, slot: (m ? m.to.slot : t.slot) as SlotIndex };
          });
          field.setOrbs(list.map(orbSpec));
          for (const n of list) {
            const t = who.get(n.id)!;
            t.hex = n.hex;
            t.slot = n.slot;
            t.ground.copy(field.orbs.get(n.id)!.orb.group.position);
            t.lean.set(0, 0, 0);
            t.gaze = null;
          }
        }
        return false;
      },
      dispose() {
        for (const g of going) g.trail.dispose();
      },
    });
    return total + 0.4;
  }

  function dash(id: string, at: THREE.Vector3, { reach = R * 2.1, onHit = () => {} }: { readonly reach?: number; readonly onHit?: () => void } = {}): number {
    const t = who.get(id);
    if (!t) return 0;
    const dir = V(at.x - t.ground.x, 0, at.z - t.ground.z);
    const dist = dir.length();
    dir.normalize();
    const go = Math.max(0, dist - reach);
    const BACK = 0.5;
    const LUNGE = 0.2;
    const HOLD = 0.12;
    const HOME = 0.9;
    let clock = 0;
    let hit = false;
    t.gaze = at;
    run({
      update(dt) {
        clock += dt;
        let along: number;
        let lean: number;
        if (clock < BACK) {
          const k = ease(clock / BACK);
          along = -0.35 * k;
          lean = -0.18 * k;
        } else if (clock < BACK + LUNGE) {
          const k = ((clock - BACK) / LUNGE) ** 2;
          along = -0.35 + (go + 0.35) * k;
          lean = 0.5 * k;
        } else if (clock < BACK + LUNGE + HOLD) {
          along = go;
          lean = 0.5;
        } else {
          const k = ease((clock - BACK - LUNGE - HOLD) / HOME);
          along = go * (1 - k);
          lean = 0.5 * (1 - k) ** 2;
        }
        if (!hit && clock >= BACK + LUNGE) {
          hit = true;
          onHit();
        }
        t.push.copy(dir).multiplyScalar(along);
        t.lean.set(dir.z, 0, -dir.x).multiplyScalar(lean);
        if (clock >= BACK + LUNGE + HOLD + HOME) {
          t.push.set(0, 0, 0);
          t.lean.set(0, 0, 0);
          t.gaze = null;
          return true;
        }
        return false;
      },
    });
    return BACK + LUNGE;
  }

  function flinch(id: string, from: THREE.Vector3, strength = 1): void {
    const t = who.get(id);
    if (!t) return;
    const dir = V(t.ground.x - from.x, 0, t.ground.z - from.z).normalize();
    let clock = 0;
    const burst = impact(t.middle.clone(), fx, { seed: 3, dust: 0x8a7f74, glow: 0xff8a5c, reach: 0.45 * strength });
    run({
      update(dt) {
        clock += dt;
        const k = Math.exp(-clock * 5) * Math.sin((Math.min(1, clock / 0.08) * Math.PI) / 2);
        t.push.copy(dir).multiplyScalar(0.45 * strength * k);
        t.lean.set(dir.z, 0, -dir.x).multiplyScalar(0.4 * strength * k);
        const done = burst.update(dt);
        if (done && clock > 1.2) {
          t.push.set(0, 0, 0);
          t.lean.set(0, 0, 0);
          return true;
        }
        return false;
      },
      dispose() {
        burst.dispose();
      },
    });
  }

  function die(id: string): number {
    const t = who.get(id);
    if (!t) return 0;
    t.orb.hover.updateWorldMatrix(true, true);
    const burst = shatter(t.orb, fx, { seed: 5, color: new THREE.Color(accentOf(id)).getHex() });
    const dust = impact(t.ground.clone(), fx, { seed: 9, reach: 0.8 });
    tags.hide(id);
    t.away = true;
    run({
      update(dt) {
        const a = burst.update(dt);
        const b = dust.update(dt);
        if (!(a && b)) return false;
        who.delete(id);
        tags.remove(id);
        field.setOrbs([...who.values()].map((x) => orbSpec({ id: x.id, hex: x.hex, slot: x.slot })));
        return true;
      },
      dispose() {
        t.orb.group.visible = false;
        burst.dispose();
        dust.dispose();
      },
    });
    return 1.5;
  }

  return { travel, dash, flinch, die };
}
