import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import type { HungerGamesShot } from "../beats.ts";
import { DIRS } from "../board/geometry.ts";
import type { ArenaField } from "../places/arena/field/types.ts";
import type { DropTrack } from "../places/arena/loot.ts";
import type { ArenaTributes } from "../places/arena/tributes.ts";
import type { ArenaWorld } from "../places/arena/world.ts";

/**
 * The arena's own named camera framings (overviews, drops, combat, swarms, pod draws, and coverage fallbacks).
 * Returned framings are later moved to valid camera positions by the arena place's guard pass.
 */

/** Named shots resolved directly by `makeShots`, including internal coverage fallbacks (`pair`, `seat` extras). */
export type ArenaNamedShot =
  | Extract<HungerGamesShot, { readonly name: "arena" | "horn" | "ring" | "drop" | "swarm" | "choke" | "draw" | "aim" | "incoming" | "duel" }>
  | { readonly name: "seat"; readonly seat: SeatId; readonly near?: boolean; readonly toward?: string | null; readonly to?: readonly SeatId[]; readonly off?: boolean }
  | { readonly name: "pair"; readonly seats: readonly [SeatId, SeatId] };

/** Optional slow camera drift after a named framing lands. */
export interface ShotDrift {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly time: number;
}

/** Raw arena framing returned by `makeShots.frame`. */
export interface ArenaFraming {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly key: string;
  readonly time?: number;
  readonly drift?: ShotDrift;
  readonly follow?: () => { readonly position: THREE.Vector3; readonly target: THREE.Vector3 };
  /** Duration of a `follow` shot (seconds), if known. */
  readonly seconds?: number;
}

/** Extra transient context left by the beat's effects for the following shot. */
export interface ShotExtra {
  drop?: DropTrack;
  pod?: THREE.Vector3 | null;
  going?: THREE.Vector3[];
}

/** Named-shot resolver for the arena place. */
export interface ArenaShots {
  frame(shot: ArenaNamedShot, extra?: ShotExtra): ArenaFraming | null;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Builds the arena's named camera framing solver bound to `field`, `tributes`, and `world`. */
export function makeShots({
  field,
  tributes,
  world,
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly world: ArenaWorld;
}): ArenaShots {
  const S = field.layout.hex.size;
  const R = field.layout.orb.radius;
  const up = (p: THREE.Vector3, y: number): THREE.Vector3 => p.clone().setY(field.heightAt(p.x, p.z) + y);
  const flat = (v: THREE.Vector3): THREE.Vector3 => v.setY(0).normalize();
  const { clear, inHorn, hornBetween, sunSide, hidden, crowded, sun } = world;

  function opening(seat: string, pod: THREE.Vector3): ArenaFraming {
    const g = tributes.ground(seat);
    const back = flat(V(pod.x - g.x, 0, pod.z - g.z));
    if (back.lengthSq() < 0.5) back.set(0, 0, 1);
    const sunSign = sunSide(back).dot(V(-back.z, 0, back.x)) > 0 ? 1 : -1;
    const target = pod.clone().lerp(g, 0.35).setY(pod.y + 0.5);
    let best: THREE.Vector3 | null = null;
    let fallback: THREE.Vector3 | null = null;
    for (const turn of [0.45, -0.45, 0.85, -0.85, 1.3, -1.3, 1.8, -1.8, 0]) {
      const dir = back.clone().applyAxisAngle(V(0, 1, 0), turn * sunSign);
      const at = pod.clone().addScaledVector(dir, 3.1);
      const position = at.setY(field.heightAt(at.x, at.z) + 1.3);
      if (inHorn(position.x, position.z, 0.6) || crowded(position, [seat]) || hornBetween(position, target)) continue;
      fallback ??= position;
      if (hidden(position, target)) {
        const high = position.clone().setY(position.y + 1.1);
        if (hidden(high, target)) continue;
        best = high;
        break;
      }
      best = position;
      break;
    }
    best ??= fallback ?? clear(pod.clone().addScaledVector(back, 3.1)).setY(pod.y + 1.6);
    return { position: best, target, key: `open:${seat}` };
  }

  const openSide = (dir: THREE.Vector3, at: (side: THREE.Vector3) => THREE.Vector3, but: readonly string[]): THREE.Vector3 => {
    const s = sunSide(dir);
    return crowded(at(s), but) ? s.clone().negate() : s;
  };

  function frame(shot: ArenaNamedShot, extra: ShotExtra = {}): ArenaFraming | null {
    switch (shot.name) {
      case "horn": {
        const from = flat(V(sun.x, 0, sun.z)).applyAxisAngle(V(0, 1, 0), 0.5);
        const position = from.multiplyScalar(S * 2.15).setY(S * 1.05);
        const target = V(0, 0.5, 0);
        return { position, target, key: "horn", drift: { position: position.clone().multiplyScalar(0.93), target, time: 14 } };
      }
      case "ring": {
        let far = S * 2.6;
        for (const id of shot.seats) if (tributes.has(id)) far = Math.max(far, Math.hypot(tributes.ground(id).x, tributes.ground(id).z) + S * 0.9);
        for (const p of extra.going ?? []) far = Math.max(far, Math.hypot(p.x, p.z) + S * 0.9);
        const k = far / (S * 2.6);
        const position = V(0, S * 5.5 * k, S * 3.5 * k);
        const target = V(0, 0, k > 1.2 ? S * 0.5 : -S * 0.42);
        return { position, target, key: "ring", drift: { position: position.clone().multiplyScalar(0.95), target, time: 16 } };
      }
      case "arena": {
        const position = V(S * 2.6, S * 7.2, S * 8.6);
        const target = V(0, 0, -S * 0.3);
        return {
          position,
          target,
          key: "arena",
          drift: { position: position.clone().multiplyScalar(0.94).applyAxisAngle(V(0, 1, 0), 0.07), target, time: 16 },
        };
      }
      case "swarm": {
        const { seat } = shot;
        if (!tributes.has(seat)) return null;
        const g = tributes.ground(seat);
        const target = g.clone().setY(g.y + 1.05);
        const from = flat(V(-g.x, 0, -g.z));
        if (from.lengthSq() < 0.5) from.set(0, 0, 1);
        from.applyAxisAngle(V(0, 1, 0), sunSide(from).dot(V(-from.z, 0, from.x)) > 0 ? -1.25 : 1.25);
        const side = sunSide(from);
        const at = (turn: number): THREE.Vector3 => {
          const p = g.clone().addScaledVector(from.clone().applyAxisAngle(V(0, 1, 0), turn), 6.6).addScaledVector(side, 1.6);
          return p.setY(Math.max(field.heightAt(p.x, p.z) + 0.8, g.y + 1.9));
        };
        const position = clear(at(0));
        return { position, target, key: `swarm:${seat}`, drift: { position: clear(at(0.35)), target, time: 12 } };
      }
      case "choke": {
        const { seat } = shot;
        if (!tributes.has(seat)) return null;
        const g = tributes.ground(seat);
        const face = flat(V(-g.x, 0, -g.z));
        const side = sunSide(face);
        const p = g.clone().addScaledVector(face, 2.9).addScaledVector(side, 1.5);
        const position = p.setY(Math.max(field.heightAt(p.x, p.z) + 1.0, g.y + 2.0));
        const target = g.clone().setY(g.y + R + 0.15);
        return { position, target, key: `choke:${seat}`, drift: { position: position.clone().lerp(target, 0.14), target, time: 7 } };
      }
      case "seat": {
        const { seat, near = false, toward = null, to = [], off = false } = shot;
        if (!tributes.has(seat)) return null;
        const g = tributes.ground(seat);
        const mid = tributes.middle(seat).clone();
        const way = toward ? DIRS.find((d) => d.name === toward) : undefined;
        const mine = tributes.seat(seat)?.hex;
        const others = to.filter((id) => tributes.has(id) && tributes.seat(id)?.hex !== mine);
        const heard = others.length ? others.reduce((m, id) => m.add(tributes.ground(id)), V(0, 0, 0)).multiplyScalar(1 / others.length).sub(g) : null;
        const face = heard ? flat(heard) : way ? flat(V(1.5 * way.dq, 0, Math.sqrt(3) * (way.dr + way.dq / 2))) : flat(V(-g.x, 0, -g.z));
        if (face.lengthSq() < 0.5) face.set(0, 0, 1);
        const side = sunSide(face);
        const dist = off ? 3.4 : near ? 2.0 : 2.6;
        const ahead = off ? 0.72 : 0.93;
        const aside = off ? 0.69 : 0.37;
        const position = clear(g.clone().addScaledVector(face, dist * ahead).addScaledVector(side, dist * aside));
        position.y = field.heightAt(position.x, position.z) + (near ? 0.52 : 0.62);
        const target = mid.setY(g.y + R + 0.12 - (near ? 0.08 : 0.13));
        const closer = position.clone().lerp(target, 0.1);
        return {
          position,
          target,
          key: `seat:${seat}${way ? `:${toward}` : ""}${heard ? ":to" : ""}${off ? ":off" : ""}`,
          time: 1.4,
          drift: { position: closer, target, time: 12 },
        };
      }
      case "pair": {
        const [a, b] = shot.seats;
        if (!tributes.has(a) || !tributes.has(b)) return null;
        const A = tributes.ground(a);
        const B = tributes.ground(b);
        const M = A.clone().add(B).multiplyScalar(0.5);
        const sep = A.distanceTo(B);
        const across = flat(B.clone().sub(A));
        const pairKey = `pair:${[a, b].sort().join("+")}`;
        if (sep > 6) {
          const far = sep * 1.05;
          const position = up(M.clone().addScaledVector(sunSide(across), far), 0);
          position.y = Math.max(position.y + 1.2, M.y + sep * 0.42);
          const target = M.clone().setY(M.y + R);
          return { position, target, key: pairKey, drift: { position: position.clone().lerp(target, 0.08), target, time: 14 } };
        }
        const h = field.hexAt(M.x, M.z);
        const c = field.hexes.find((x) => x.key === h)?.centre ?? [0, 0];
        let out = V(M.x - c[0], 0, M.z - c[1]);
        out = out.length() < 0.6 ? sunSide(across) : out.normalize();
        const dist = Math.max(4, sep * 0.92);
        const position = up(M.clone().addScaledVector(out, dist), 0).setY(M.y + Math.max(2.4, sep * 0.56));
        const target = M.clone().addScaledVector(out, -sep * 0.03).setY(M.y + R - 0.5);
        return { position, target, key: pairKey, drift: { position: position.clone().lerp(target, 0.08), target, time: 14 } };
      }
      case "drop": {
        const drop = extra.drop;
        if (!drop || !tributes.has(shot.seat)) return null;
        const { watch, at, progress } = drop;
        const landed = at.clone().setY(at.y + field.layout.pods.size * 0.6);
        const end = opening(shot.seat, at);
        const off = end.position.clone().sub(landed);
        const endAz = Math.atan2(off.z, off.x);
        const endDist = off.length();
        const endUp = Math.asin(Math.min(1, off.y / endDist));
        const START = { dist: 40, up: THREE.MathUtils.degToRad(78) };
        const smooth = (x: number): number => {
          const t = Math.min(1, Math.max(0, x));
          return t * t * (3 - 2 * t);
        };
        const position = V(0, 0, 0);
        const target = V(0, 0, 0);
        const follow = (): { readonly position: THREE.Vector3; readonly target: THREE.Vector3 } => {
          const k = progress();
          const az = endAz + Math.PI * 2 * (1 - smooth(k));
          const el = THREE.MathUtils.lerp(START.up, endUp, smooth(k) ** 0.75);
          const dist = THREE.MathUtils.lerp(START.dist, endDist, 1 - (1 - smooth(k)) ** 2.2);
          position.set(watch.x + Math.cos(az) * Math.cos(el) * dist, watch.y + Math.sin(el) * dist, watch.z + Math.sin(az) * Math.cos(el) * dist);
          position.y = Math.max(position.y, field.heightAt(position.x, position.z) + 0.5);
          target.copy(watch).lerp(end.target, smooth((k - 0.75) / 0.25));
          return { position, target };
        };
        return { ...follow(), key: "drop", follow, seconds: drop.seconds + 0.5 };
      }
      case "aim": {
        if (!tributes.has(shot.seat) || !tributes.has(shot.at)) return null;
        const A = tributes.ground(shot.seat);
        const B = tributes.ground(shot.at);
        const dir = flat(B.clone().sub(A));
        const side = sunSide(dir);
        const position = up(A.clone().addScaledVector(dir, -2.7).addScaledVector(side, 0.95), 1.45);
        const target = A.clone().addScaledVector(dir, 3.2).setY(A.y + 0.2);
        return { position, target, key: `aim:${shot.seat}`, drift: { position: position.clone().addScaledVector(dir, 0.4), target, time: 5 } };
      }
      case "incoming": {
        if (!tributes.has(shot.seat)) return null;
        const B = tributes.ground(shot.seat);
        const A = tributes.has(shot.from) ? tributes.ground(shot.from) : V(0, 0, 0);
        const dir = flat(B.clone().sub(A));
        const stand = (s: THREE.Vector3): THREE.Vector3 => B.clone().addScaledVector(s, 3.6).addScaledVector(dir, -2.0);
        const position = up(stand(openSide(dir, stand, [shot.seat])), 0.9);
        const target = B.clone().addScaledVector(dir, -1.3).setY(B.y + R + 0.15);
        return { position, target, key: `incoming:${shot.seat}`, drift: { position: position.clone().lerp(target, 0.12), target, time: 6 } };
      }
      case "duel": {
        const [a, b] = shot.seats;
        if (!tributes.has(b)) return null;
        const B = tributes.ground(b);
        const A = tributes.has(a) ? tributes.ground(a) : B.clone().add(V(2, 0, 0));
        const M = A.clone().add(B).multiplyScalar(0.5);
        const dir = flat(B.clone().sub(A));
        const dist = Math.max(3.6, A.distanceTo(B) * 1.35);
        const stand = (s: THREE.Vector3): THREE.Vector3 => M.clone().addScaledVector(s, dist).addScaledVector(dir, -0.6);
        const position = up(stand(openSide(dir, stand, [a, b])), 1.0);
        const target = M.clone().setY(M.y + R + 0.1);
        return { position, target, key: `duel:${[a, b].sort().join("+")}`, drift: { position: position.clone().lerp(target, 0.1), target, time: 8 } };
      }
      case "draw": {
        if (!tributes.has(shot.seat)) return null;
        const f = opening(shot.seat, extra.pod ?? tributes.beside(shot.seat, 1));
        return { ...f, drift: { position: f.position.clone().lerp(f.target, 0.1), target: f.target, time: 9 } };
      }
    }
  }

  return { frame };
}
