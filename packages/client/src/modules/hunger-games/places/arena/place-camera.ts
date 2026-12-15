import * as THREE from "three";
import { makeCinematographer, type Cinematographer, type Previous, type Take } from "../../../../stage/kit/cinematographer/cinematographer.ts";
import type { Roles } from "../../../../stage/kit/cinematographer/world.ts";
import type { Framing } from "../../../../stage/place.ts";
import type { HungerGamesShot } from "../../beats.ts";
import { makeShots, type ArenaFraming, type ArenaNamedShot, type ShotExtra } from "../../shots/arena-shots.ts";
import { COVERAGE, isCoverageShot, type CoverageShot, type HungerGamesCoverage } from "../../shots/coverage.ts";
import type { ArenaField } from "./field/types.ts";
import type { ArenaTributes } from "./tributes.ts";
import type { ArenaWorld, SubjectSpec } from "./world.ts";

/**
 * Arena camera framing pipeline: sends conversational/orders moments through the kit's cinematographer with
 * Hunger Games coverage, falls back to guarded named arena framings, and turns takes/drifts into `Framing.follow`.
 */

/** Camera framing controller owned by the arena place. */
export interface ArenaCamera {
  readonly cinematographer: Cinematographer;
  frame(shot: HungerGamesShot, beat?: { readonly seconds: number; readonly camera: THREE.Camera }): Framing | undefined;
  reset(): void;
}

const OUTSIDE = new Set<string>(["arena", "ring"]);

/** Share of the way covered from rest after `t` seconds by a critically damped spring with `smoothTime` (camera-controls' `damp`). */
export function springShare(t: number, smoothTime: number): number {
  if (t <= 0) return 0;
  const w = 2 / Math.max(smoothTime, 1e-4);
  const x = w * t;
  return 1 - (1 + x) * Math.exp(-x);
}

/** Builds the arena camera framing controller wired to `field`, `tributes`, `world`, and live `cam` lens state. */
export function makeArenaCamera({
  field,
  tributes,
  world,
  cam,
  extra,
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly world: ArenaWorld;
  readonly cam: { fov: number; aspect: number };
  readonly extra: ShotExtra;
}): ArenaCamera {
  const shots = makeShots({ field, tributes, world });
  const cinematographer = makeCinematographer({ world, camera: cam });
  let last: (Previous & { readonly key: string }) | null = null;

  function shootCoverage(coverage: HungerGamesCoverage, shot: CoverageShot, seconds: number): Take | null {
    const cast: Record<string, ReturnType<ArenaWorld["subject"]> | NonNullable<ReturnType<ArenaWorld["subject"]>>[]> = {};
    for (const [role, spec] of Object.entries(shot)) {
      if (role === "name") continue;
      cast[role] = Array.isArray(spec)
        ? (spec as readonly SubjectSpec[]).map((s) => world.subject(s)).filter((s): s is NonNullable<typeof s> => s !== null)
        : world.subject(spec as SubjectSpec);
    }
    return cinematographer.shoot(coverage, cast as Roles, { seconds, previous: last });
  }

  function guarded(f: ArenaFraming | null, shot: ArenaNamedShot): ArenaFraming | null {
    if (!f || OUTSIDE.has(shot.name)) return f;
    if (f.follow) {
      const base = f.follow;
      const over = (p: THREE.Vector3): void => {
        p.y = Math.max(p.y, world.roof(p.x, p.z), field.heightAt(p.x, p.z) + 0.5);
      };
      over(f.position);
      return {
        ...f,
        follow: () => {
          const g = base();
          over(g.position);
          return g;
        },
      };
    }
    world.settle(f.position);
    if (f.drift) {
      world.settle(f.drift.position);
      let lift = 0;
      for (let k = 1; k < 8; k++) {
        const q = f.position.clone().lerp(f.drift.position, k / 8);
        const y = q.y;
        if (world.allowed(q)) lift = Math.max(lift, world.settle(q).y - y);
      }
      f.position.y += lift;
      f.drift.position.y += lift;
    }
    return f;
  }

  /** Converts a guarded named framing (possibly with a live `follow` or slow `drift`) into a stage `Framing`. */
  function toFraming(f: ArenaFraming, shotName: ArenaNamedShot["name"], beatSeconds: number): Framing {
    const pos = f.position.clone();
    const tgt = f.target.clone();
    const sameKey = last?.key === f.key;
    const prevPos = last?.position.clone() ?? pos.clone();
    const prevTgt = last?.target.clone() ?? tgt.clone();
    const livePos = pos.clone();
    const liveTgt = tgt.clone();
    last = { position: livePos, target: liveTgt, key: f.key };

    if (f.follow) {
      const base = f.follow;
      return {
        position: pos,
        target: tgt,
        time: f.seconds ?? Math.max(beatSeconds, 1.5),
        follow: () => {
          const g = base();
          livePos.copy(g.position);
          liveTgt.copy(g.target);
          return g;
        },
      };
    }

    const drift = f.drift;
    const glide = sameKey ? (f.time ?? 1.2) : 0;
    const wait = sameKey ? glide + 0.2 : 0.05;
    if (!drift) {
      if (sameKey) return { position: pos, target: tgt, time: glide };
      return {
        position: pos,
        target: tgt,
        time: 0.01,
        follow: () => ({ position: livePos, target: liveTgt }),
      };
    }
    // Start the drift from wherever the camera stands at `wait` (the glide's position then, or the cut's landing).
    const startPos = glide > 0 ? prevPos.clone().lerp(pos, springShare(wait, glide)) : pos;
    const startTgt = glide > 0 ? prevTgt.clone().lerp(tgt, springShare(wait, glide)) : tgt;
    // Cap fallback seat/pair follow duration to the beat so focused fallbacks never stretch focus delay.
    const duration = shotName === "seat" || shotName === "pair" ? Math.max(2, beatSeconds || 6) : Math.max(drift.time, beatSeconds);
    return {
      position: pos,
      target: tgt,
      time: duration,
      follow: (seconds) => {
        if (glide > 0 && seconds < wait) {
          const k = springShare(seconds, glide);
          livePos.lerpVectors(prevPos, pos, k);
          liveTgt.lerpVectors(prevTgt, tgt, k);
        } else {
          const k = springShare(seconds - wait, drift.time);
          livePos.lerpVectors(startPos, drift.position, k);
          liveTgt.lerpVectors(startTgt, drift.target, k);
        }
        return { position: livePos, target: liveTgt };
      },
    };
  }

  function frame(shot: HungerGamesShot, beat?: { readonly seconds: number; readonly camera: THREE.Camera }): Framing | undefined {
    if (shot.name === "room" || shot.name === "closing" || shot.name === "send") return undefined;
    const seconds = beat?.seconds || 6;
    if (isCoverageShot(shot)) {
      const coverage = COVERAGE[shot.name] as HungerGamesCoverage;
      let take = shootCoverage(coverage, shot, seconds);
      let asked: HungerGamesCoverage | undefined = coverage;
      let ofShot: CoverageShot = shot;
      for (let i = 0; !take && asked?.else && i < 3; i++) {
        ofShot = asked.else(ofShot);
        asked = COVERAGE[ofShot.name] as HungerGamesCoverage;
        take = shootCoverage(asked, ofShot, seconds);
      }
      if (take) {
        last = take;
        delete extra.going;
        return {
          position: take.position.clone(),
          target: take.target.clone(),
          time: take.seconds,
          follow: (s) => take.pose(s),
        };
      }
      if (coverage.fallback) {
        const other = coverage.fallback(shot as never);
        const f = guarded(shots.frame(other, extra), other);
        delete extra.going;
        return f ? toFraming(f, other.name, seconds) : undefined;
      }
      delete extra.going;
      return undefined;
    }

    // All remaining `HungerGamesShot` variants are arena named framings (room/closing/send and coverage shots returned above).
    const namedShot = shot as ArenaNamedShot;
    const f = guarded(shots.frame(namedShot, extra), namedShot);
    delete extra.going;
    return f ? toFraming(f, namedShot.name, seconds) : undefined;
  }

  return {
    cinematographer,
    frame,
    reset() {
      cinematographer.forget();
      last = null;
    },
  };
}
