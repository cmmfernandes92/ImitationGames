import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { ArenaField } from "../src/modules/hunger-games/places/arena/field/types.ts";
import { makeArenaCamera, springShare } from "../src/modules/hunger-games/places/arena/place-camera.ts";
import type { ArenaTributes } from "../src/modules/hunger-games/places/arena/tributes.ts";
import type { ArenaWorld } from "../src/modules/hunger-games/places/arena/world.ts";

/**
 * Tests for the arena named-shot camera spring (critically damped, matching camera-controls in the sandbox):
 * `springShare` curve properties, horn drift share after 3.9 s, and continuity across `wait` after a same-key glide.
 */

function makeStubArenaCamera() {
  const field = {
    layout: { hex: { size: 7.5 }, orb: { radius: 0.25 }, pods: { size: 0.45 } },
    heightAt: () => 0,
    hexAt: () => "0,0",
    hexes: [{ key: "0,0", centre: [0, 0] }],
  } as unknown as ArenaField;

  const t1Ground = new THREE.Vector3(3, 0, 2);
  const tributes = {
    has: (id: string) => id === "t1",
    ground: () => t1Ground.clone(),
    middle: () => t1Ground.clone().setY(0.5),
    seat: () => ({ hex: "0,0", slot: 1 }),
  } as unknown as ArenaTributes;

  const sun = new THREE.Vector3(1, 0.5, 1).normalize();
  const world = {
    sun,
    clear: (p: THREE.Vector3) => p,
    inHorn: () => false,
    hornBetween: () => false,
    sunSide: (dir: THREE.Vector3) => new THREE.Vector3(-dir.z, 0, dir.x).normalize(),
    hidden: () => false,
    crowded: () => false,
    settle: (p: THREE.Vector3) => p,
    allowed: () => true,
    roof: () => 0,
    subject: () => null,
  } as unknown as ArenaWorld;

  const cam = { fov: 34, aspect: 16 / 9 };
  const camera3 = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 200);
  return {
    arenaCamera: makeArenaCamera({ field, tributes, world, cam, extra: {} }),
    camera3,
  };
}

describe("arena camera springShare", () => {
  it("gives 0 at 0 and negative times, rises monotonically, has zero initial slope, and matches 1 - (1 + wt)e^(-wt)", () => {
    expect(springShare(0, 2)).toBe(0);
    expect(springShare(-1, 2)).toBe(0);

    const times = [0, 0.05, 0.2, 0.5, 1, 2, 4, 8, 16];
    for (let i = 1; i < times.length; i++) {
      expect(springShare(times[i]!, 4)).toBeGreaterThan(springShare(times[i - 1]!, 4));
    }
    expect(springShare(100, 4)).toBeCloseTo(1, 10);

    // Zero initial slope: starts from rest rather than full speed.
    const eps = 1e-4;
    expect(springShare(eps, 2) / eps).toBeLessThan(1e-3);

    for (const [t, smoothTime] of [
      [1, 2],
      [3.85, 14],
      [5.35, 16],
      [1.4, 1.2],
    ] as const) {
      const w = 2 / smoothTime;
      const expected = 1 - (1 + w * t) * Math.exp(-w * t);
      expect(springShare(t, smoothTime)).toBeCloseTo(expected, 12);
    }
  });
});

describe("arena named-shot drift and same-key glide", () => {
  it("a horn framing (drift.time 14) followed for 3.9 s covers about 10% of its drift (8%-13%), not ~56%", () => {
    const { arenaCamera, camera3 } = makeStubArenaCamera();
    const framing = arenaCamera.frame({ name: "horn", seats: [] }, { seconds: 3.9, camera: camera3 });
    expect(framing?.follow).toBeDefined();

    const landing = framing!.follow!(0).position.clone();
    const fullDriftEnd = landing.clone().multiplyScalar(0.93);
    const totalDrift = landing.distanceTo(fullDriftEnd);
    const at39 = framing!.follow!(3.9).position.clone();
    const share = landing.distanceTo(at39) / totalDrift;

    expect(share).toBeGreaterThan(0.08);
    expect(share).toBeLessThan(0.13);
    expect(share).toBeCloseTo(springShare(3.9 - 0.05, 14), 6);
  });

  it("stays continuous across wait after a same-key glide (no jump larger than 1 cm between wait - 0.01 and wait + 0.01)", () => {
    const { arenaCamera, camera3 } = makeStubArenaCamera();
    const seat = "t1" as SeatId;

    // First framing: normal seat shot (key "seat:t1").
    const first = arenaCamera.frame({ name: "seat", seat, near: false }, { seconds: 4, camera: camera3 });
    expect(first?.follow).toBeDefined();
    const startFrom = first!.follow!(0).position.clone();

    // Second framing: same key "seat:t1" with near: true (glides ~0.6 m with glide = 1.4, wait = 1.6).
    const second = arenaCamera.frame({ name: "seat", seat, near: true }, { seconds: 6, camera: camera3 });
    expect(second?.follow).toBeDefined();
    expect(second!.follow!(0).position.distanceTo(startFrom)).toBeLessThan(1e-6);

    const wait = 1.4 + 0.2;
    const before = second!.follow!(wait - 0.01).position.clone();
    const atWait = second!.follow!(wait).position.clone();
    const after = second!.follow!(wait + 0.01).position.clone();

    expect(before.distanceTo(after)).toBeLessThan(0.01);
    expect(second!.follow!(wait - 1e-6).position.distanceTo(atWait)).toBeLessThan(1e-5);
    expect(second!.follow!(wait + 1e-6).position.distanceTo(atWait)).toBeLessThan(1e-5);
    // And the drift continues moving smoothly after wait.
    const later = second!.follow!(wait + 4).position.clone();
    expect(atWait.distanceTo(later)).toBeGreaterThan(0.02);
  });
});
