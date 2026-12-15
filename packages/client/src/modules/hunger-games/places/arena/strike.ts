import type { Weapon } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { softFalloff } from "../../../../stage/kit/textures.ts";
import type { HeartChange } from "../../tags/tags.ts";
import type { HeldItems, LooseItem } from "./held.ts";
import type { ArenaTributes } from "./tributes.ts";

/**
 * Combat strike animations in the arena: drawing and firing a bow arrow with a tracer, and melee lunges.
 */

/** Options for `ArenaStrikes.shoot`. */
export interface ShootOptions {
  readonly hit?: boolean;
  readonly hearts?: HeartChange | null;
  readonly wait?: number;
  readonly seconds?: number;
}

/** Options for `ArenaStrikes.lunge`. */
export interface LungeOptions {
  readonly weapon?: Weapon;
  readonly hit?: boolean;
  readonly hearts?: HeartChange | null;
  readonly point?: THREE.Vector3 | null;
}

/** Controller for bow aim, arrow flight, and melee lunges. */
export interface ArenaStrikes {
  aim(seat: string, at: string): number;
  shoot(seat: string, at: string, options?: ShootOptions): number;
  lunge(seat: string, at: string | null, options?: LungeOptions): number;
  clear(): void;
}

const FLIGHT = 1.5;

interface Tracer {
  add(p: THREE.Vector3): void;
  update(dt: number): void;
  dispose(): void;
}

/** Soft additive dot trail left behind an arrow in flight. */
function makeTracer(parent: THREE.Object3D, { count = 18, colour = 0xffd28a, life = 0.22 } = {}): Tracer {
  const pos = new Float32Array(count * 3);
  const age = new Float32Array(count).fill(life);
  const geometry = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  geometry.setAttribute("position", attr);
  const material = new THREE.PointsMaterial({
    map: softFalloff(),
    color: new THREE.Color(colour).multiplyScalar(3),
    size: 0.16,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  parent.add(points);
  let next = 0;
  let lit = 0;
  return {
    add(p) {
      pos.set([p.x, p.y, p.z], next * 3);
      age[next] = 0;
      next = (next + 1) % count;
      lit = life;
      attr.needsUpdate = true;
    },
    update(dt) {
      lit = Math.max(0, lit - dt);
      for (let i = 0; i < count; i++) {
        age[i] = age[i]! + dt;
        if (age[i]! > life) pos[i * 3 + 1] = -1000;
      }
      attr.needsUpdate = true;
      material.opacity = Math.min(1, lit / life + 0.001);
    },
    dispose() {
      parent.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Creates the arena's combat strike controller bound to `tributes` and `held`. */
export function makeStrikes({ tributes, held }: { readonly tributes: ArenaTributes; readonly held: HeldItems }): ArenaStrikes {
  let nocked: { readonly seat: string; readonly arrow: LooseItem } | null = null;

  function landed(at: string | null, from: THREE.Vector3, hit: boolean, hearts: HeartChange | null): void {
    if (!hit || !at) return;
    tributes.flinch(at, from);
    if (hearts) tributes.hurt(at, hearts);
  }

  function aim(seat: string, at: string): number {
    tributes.look(seat, at);
    if (!held.of(seat).includes("bow")) return 0;
    held.pose(seat, "bow", "front");
    nocked?.arrow.dispose();
    const arrow = held.loose("arrow");
    arrow.group.scale.setScalar(0.001);
    nocked = { seat, arrow };
    let clock = 0;
    const lead = new THREE.Vector3();
    tributes.run({
      update(dt) {
        clock += dt;
        const bow = held.item(seat, "bow");
        if (!bow || nocked?.arrow !== arrow) return true;
        const g = arrow.group;
        g.quaternion.copy(bow.group.quaternion);
        g.position.copy(bow.group.position).add(lead.set(0, 0, 0.1 - 0.12 * Math.min(1, clock / 1.6)).applyQuaternion(g.quaternion));
        g.scale.setScalar(Math.min(1, clock / 0.3));
        return false;
      },
    });
    return 1.8;
  }

  function shoot(seat: string, at: string, { hit = true, hearts = null, wait = 0.6, seconds = 1.5 }: ShootOptions = {}): number {
    if (!tributes.has(seat) || !tributes.has(at)) return 0;
    const arrow = nocked?.seat === seat ? nocked.arrow : held.loose("arrow");
    nocked = null;
    const from = arrow.group.position.clone();
    if (from.lengthSq() === 0) from.copy(tributes.middle(seat));
    const to = tributes.middle(at).clone();
    const start = tributes.middle(seat).clone();
    if (!hit) to.add(new THREE.Vector3().subVectors(to, start).setY(0).normalize().multiplyScalar(4)).setY(to.y + 0.6);
    const rise = Math.min(1.6, from.distanceTo(to) * 0.09);
    const at3 = (k: number, out: THREE.Vector3): THREE.Vector3 =>
      out.lerpVectors(from, to, k).setY(THREE.MathUtils.lerp(from.y, to.y, k) + Math.sin(Math.PI * k) * rise);
    const ahead = new THREE.Vector3();
    const here = new THREE.Vector3();
    const Z = new THREE.Vector3(0, 0, 1);
    let clock = -wait;
    let done = false;
    arrow.group.scale.setScalar(FLIGHT);
    tributes.look(at, hit ? arrow.group.position : null);
    const along = (u: number): number => (u < 0.4 ? (u / 0.4) * 0.72 : 0.72 + ((u - 0.4) / 0.6) * 0.28);
    const tracer = makeTracer(tributes.fx);
    tributes.run({
      update(dt) {
        clock += dt;
        if (clock < 0) return false;
        const k = along(Math.min(1, clock / seconds));
        at3(k, here);
        at3(Math.min(1, k + 0.02), ahead);
        arrow.group.position.copy(here);
        if (k < 1) {
          arrow.group.quaternion.setFromUnitVectors(Z, ahead.sub(here).normalize());
          tracer.add(here);
        }
        tracer.update(dt);
        if (k >= 1 && !done) {
          done = true;
          held.pose(seat, "bow", "side");
          tributes.look(at, null);
          landed(at, start, hit, hearts);
        }
        if (k >= 1) arrow.group.scale.setScalar(Math.max(0.001, FLIGHT * (1 - (clock - seconds) / 0.25)));
        return clock > seconds + 0.6;
      },
      dispose() {
        arrow.dispose();
        tracer.dispose();
      },
    });
    return wait + seconds + 1.6;
  }

  function lunge(seat: string, at: string | null, { weapon = "hands", hit = true, hearts = null, point = null }: LungeOptions = {}): number {
    if (!tributes.has(seat)) return 0;
    if (!point && (!at || !tributes.has(at))) return 0;
    const mine = weapon !== "hands" && held.of(seat).includes(weapon);
    if (mine) held.pose(seat, weapon, "front");
    const from = tributes.ground(seat).clone();
    const target = point ?? tributes.ground(at!).clone();
    const until = tributes.dash(seat, target, { ...(hit ? {} : { reach: 1.6 }), onHit: () => landed(at, from, hit, hearts) });
    if (mine) {
      let t = 0;
      tributes.run({
        update(dt) {
          t += dt;
          if (t > until + 0.5) {
            held.pose(seat, weapon, "side");
            return true;
          }
          return false;
        },
      });
    }
    return until + 1.9;
  }

  return {
    aim,
    shoot,
    lunge,
    clear() {
      nocked?.arrow.dispose();
      nocked = null;
    },
  };
}
