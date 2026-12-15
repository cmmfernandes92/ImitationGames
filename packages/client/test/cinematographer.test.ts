import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeCinematographer, TRIES, type Previous, type Take } from "../src/stage/kit/cinematographer/cinematographer.ts";
import type { Coverage } from "../src/stage/kit/cinematographer/coverage.ts";
import { BAND } from "../src/stage/kit/cinematographer/lens.ts";
import type { Roles, Round, Subject, World } from "../src/stage/kit/cinematographer/world.ts";

/** The sandbox's original, when the sandbox is checked out beside the repo (it is git-ignored). */
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/show/cinematographer.js");

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CAMERA = { fov: 40, aspect: 16 / 9 };
const RADIUS = 0.35;

/** A small open ground with a rise, one pillar of scenery, and whatever no-go boxes a test adds. */
function fakeWorld({ boxes = [], exact = () => false }: { readonly boxes?: readonly THREE.Box3[]; readonly exact?: (a: THREE.Vector3, b: THREE.Vector3) => boolean } = {}) {
  const ground = (x: number, z: number) => 0.25 * Math.sin(x * 0.3) + 0.2 * Math.cos(z * 0.25) + 1.2 * Math.exp(-((x - 4) ** 2 + (z + 3) ** 2) / 4);
  const pillar = { x: -3, z: -2.5, r: 0.5, top: 4 };
  const inPillar = (p: THREE.Vector3, grow: number) => Math.hypot(p.x - pillar.x, p.z - pillar.z) < pillar.r + grow && p.y < pillar.top;
  const orb = (id: string, x: number, z: number, facing: THREE.Vector3 | null): Subject => {
    const g = ground(x, z);
    return { id, at: V(x, g + 0.6, z), radius: RADIUS, ground: g, facing: facing && facing.normalize(), rest: facing ? null : V(-x, 0, -z).normalize() };
  };
  const orbs: Record<string, Subject> = {
    a: orb("a", 0, 0, V(0.3, 0, 1)),
    b: orb("b", 2.2, 1.0, V(-1, 0, -0.4)),
    c: orb("c", -2.5, 2, null),
    d: orb("d", 12, -9, V(-1, 0, 0.5)),
  };
  const g = ground(5, 5);
  // a spot to be seen; the sandbox calls it a `place`, the port a `spot`
  const spot = { id: "spot:1", at: V(5, g + 0.6, 5), radius: 1.2, ground: g, facing: null, spot: true, place: true } as Subject;
  const things: Round[] = [{ at: V(1.2, ground(1.2, -1.5) + 0.2, -1.5), radius: 0.3 }];
  /** True if the way from `a` to `b` crosses the pillar (its last 0.4 m do not count). */
  const crosses = (a: THREE.Vector3, b: THREE.Vector3, grow: number) => {
    const L = a.distanceTo(b), p = new THREE.Vector3();
    for (let d = 0.2; d < L - 0.4; d += 0.25) if (inPillar(p.lerpVectors(a, b, d / L), grow)) return true;
    return false;
  };
  let exactAsked = 0;
  const world: World = {
    subjects: () => Object.values(orbs),
    landmark: (name) => (name === "tower" ? V(pillar.x, pillar.top, pillar.z) : null),
    ground,
    sun: V(0.6, 0.5, -0.6).normalize(),
    allowed(p) {
      if (p.y < ground(p.x, p.z) + 0.3) return "ground";
      if (Math.hypot(p.x, p.z) > 25) return "edge";
      if (inPillar(p, 0.4)) return "scenery";
      if (boxes.some((box) => box.containsPoint(p))) return "wall";
      return null;
    },
    blocked(a, b, rough = false) {
      if (!rough) {
        exactAsked++;
        if (exact(a, b)) return true;
      }
      return crosses(a, b, rough ? 0.1 : 0);
    },
    near(p, dir, metres) {
      const q = new THREE.Vector3();
      for (let d = 0.3; d <= metres; d += 0.25) if (inPillar(q.copy(p).addScaledVector(dir, d), 0)) return true;
      return false;
    },
    things: () => things,
  };
  return { world, orbs, spot, exactAsked: () => exactAsked };
}

/** Moments, filmed as a module might: the vocabulary of the coverage, with a landmark of the fake place. */
const COVERAGE: Record<string, Coverage> = {
  aside: { name: "aside", roles: ["seat"], start: { see: ["seat"], face: "seat", size: "close", height: "level" }, move: { kind: "push", push: 0.78 }, hold: 0, carry: { from: ["talk"] } },
  talk: {
    name: "talk",
    roles: ["speaker"],
    start: { see: ["speaker"], face: "speaker", size: "medium", height: "eye", within: 55, lead: 0.13, behind: "tower", include: { near: 0.8, listeners: 0.3 } },
    move: { kind: "arc", arc: 15, rise: 0.25, closer: 0.92 },
    hold: 0.5,
    carry: { from: ["aside"], least: 22, most: 85, pace: 0.6 },
  },
  whisper: {
    name: "whisper",
    roles: ["from", "to"],
    start: { see: ["from", "to"], face: "from", over: "to", height: "low" },
    end: { see: ["from", "to"], face: "to", over: "from", height: "low" },
    move: { kind: "orbit", least: 70, most: 170 },
    hold: 1.5,
  },
  orders: {
    name: "orders",
    roles: ["seat", "toward"],
    pivot: "seat",
    start: { see: ["seat"], face: "seat", size: "close", height: "eye", within: 65, lead: 0.08 },
    end: { see: ["seat", "toward"], over: "seat", face: "toward", overAngle: 28, height: ["above", "high"], distance: [2.4, 3, 3.8, 4.6] },
    move: { kind: "orbit", least: 50, most: 160 },
    hold: 0.6,
    carry: { from: ["aside"], least: 35, most: 150 },
  },
  two: {
    name: "two",
    roles: ["a", "b"],
    start: { see: ["a", "b"], side: true, height: ["eye", "above"] },
    move: { kind: "arc", arc: 12, rise: 0.15 },
    hold: 0,
    variant: (roles) => {
      const [a, b] = [roles.a, roles.b] as [Subject, Subject];
      return a.at.distanceTo(b.at) > 7
        ? { pivot: "a", start: { see: ["a", "b"], over: "a", face: "b", overAngle: 20, height: "eye", distance: [2, 2.5, 3.1, 3.8] }, move: { kind: "arc", arc: 10, rise: 0.3 } }
        : null;
    },
  },
};

/** The same coverage in the sandbox's words: `cast` for roles, and its move without a kind (but an orbit's). */
function inSandboxWords(c: Coverage | Partial<Coverage>): Record<string, unknown> {
  const { roles, move, variant, ...rest } = c;
  const out: Record<string, unknown> = { ...rest };
  if (roles) out.cast = roles;
  if (move) out.move = move.kind === "orbit" ? move : Object.fromEntries(Object.entries(move).filter(([k]) => k !== "kind"));
  if (variant) out.variant = (roles: Roles) => { const v = variant(roles); return v && inSandboxWords(v); };
  return out;
}

/** What a take is, to compare: where it starts, and where it is at points along the way. */
function path(take: Take | SandboxTake | null, steps = [0.4, 1.1, 0.9, 2.5, 3, 4]) {
  if (!take) return null;
  const at = [take.position.toArray(), take.target.toArray()];
  for (const dt of steps) {
    const f = take.follow(dt);
    at.push(f.position.toArray(), f.target.toArray());
  }
  return { key: take.key, seconds: take.seconds, face: take.face, carried: take.carried, tried: take.tried, at };
}

interface SandboxTake {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly key: string;
  readonly seconds: number;
  readonly face: string;
  readonly recipe: string;
  readonly carried?: boolean;
  readonly tried?: number;
  follow(dt: number): { position: THREE.Vector3; target: THREE.Vector3 };
}
interface SandboxModule {
  makeCinematographer(options: { world: unknown; camera: unknown }): {
    shoot(recipe: unknown, cast: unknown, options: { seconds: number; previous: unknown }): SandboxTake | null;
    log: { fails: Record<string, unknown>; chosen: unknown }[];
  };
}

/** A run of moments, each from the camera the last one left: what both the port and the sandbox are given. */
function moments(f: ReturnType<typeof fakeWorld>) {
  const { orbs, spot } = f;
  return [
    { name: "aside", roles: { seat: orbs.a }, seconds: 6 },
    { name: "talk", roles: { speaker: orbs.a, near: [orbs.b], listeners: [orbs.b, orbs.c] }, seconds: 7 },
    { name: "whisper", roles: { from: orbs.a, to: orbs.b }, seconds: 5 },
    { name: "orders", roles: { seat: orbs.b, toward: spot }, seconds: 5 },
    { name: "aside", roles: { seat: orbs.b }, seconds: 6 },
    { name: "orders", roles: { seat: orbs.b, toward: orbs.c }, seconds: 6 },
    { name: "two", roles: { a: orbs.a, b: orbs.d }, seconds: 8 },
    { name: "two", roles: { a: orbs.a, b: orbs.b }, seconds: 5 },
    { name: "talk", roles: { speaker: orbs.c, near: [orbs.a], listeners: [] }, seconds: 6 },
    { name: "aside", roles: { seat: orbs.c }, seconds: 6 },
    { name: "whisper", roles: { from: orbs.c, to: orbs.d }, seconds: 5 },
    { name: "aside", roles: { seat: orbs.d }, seconds: 6 },
  ] as const;
}

/** Projects a subject from a take's camera, as a share of the picture from its top left. */
function onScreen(take: { position: THREE.Vector3; target: THREE.Vector3 }, at: THREE.Vector3) {
  const lens = new THREE.PerspectiveCamera(CAMERA.fov, CAMERA.aspect, 0.05, 1000);
  lens.position.copy(take.position);
  lens.lookAt(take.target);
  lens.updateMatrixWorld();
  const p = at.clone().project(lens);
  return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
}

describe("the cinematographer", () => {
  afterEach(() => vi.restoreAllMocks());

  it("films a moment: the subject in the band, the camera clear of every orb", () => {
    const f = fakeWorld();
    const cinematographer = makeCinematographer({ world: f.world, camera: CAMERA });
    const take = cinematographer.shoot(COVERAGE.aside!, { seat: f.orbs.a }, { seconds: 6 });
    expect(take).not.toBeNull();
    const s = onScreen(take!, f.orbs.a!.at);
    expect(s.y).toBeGreaterThanOrEqual(BAND.top);
    expect(s.y).toBeLessThanOrEqual(BAND.bottom);
    expect(s.x).toBeGreaterThan(BAND.side);
    expect(s.x).toBeLessThan(1 - BAND.side);
    for (let t = 0; t <= 6; t += 0.25) {
      const { position } = take!.pose(t);
      for (const o of Object.values(f.orbs)) expect(o.at.distanceTo(position)).toBeGreaterThanOrEqual(1);
    }
    expect(cinematographer.log.at(-1)?.ok).toBe(true);
  });

  it.each(["aside", "whisper", "talk"])("refuses a camera inside a no-go volume, all along the move (%s)", (name) => {
    const rolesOf = ({ a, b }: Record<string, Subject>): Roles => (name === "whisper" ? { from: a, to: b } : name === "talk" ? { speaker: a } : { seat: a });
    const open = fakeWorld();
    const free = makeCinematographer({ world: open.world, camera: CAMERA }).shoot(COVERAGE[name]!, rolesOf(open.orbs), { seconds: 6 });
    expect(free).not.toBeNull();
    // a wall where that take was halfway through
    const middle = free!.pose(3).position.clone();
    const box = new THREE.Box3().setFromCenterAndSize(middle, V(1.6, 1.6, 1.6));
    const walled = fakeWorld({ boxes: [box] });
    const cinematographer = makeCinematographer({ world: walled.world, camera: CAMERA });
    const take = cinematographer.shoot(COVERAGE[name]!, rolesOf(walled.orbs), { seconds: 6 });
    expect(take).not.toBeNull();
    expect(take!.position.distanceTo(free!.position) + take!.pose(3).position.distanceTo(middle)).toBeGreaterThan(0.5);
    for (let t = 0; t <= 6; t += 0.1) expect(box.containsPoint(take!.pose(t).position)).toBe(false);
    const fails = cinematographer.log.at(-1)!.fails;
    expect(Number(fails.wall ?? 0) + Number(fails["move:wall"] ?? 0)).toBeGreaterThan(0);
  });

  it("gives up an orbit after its count of tries, whatever the clock says", () => {
    // every way passes the quick questions and fails the exact one, last: each is checked all along
    for (const tries of [3, 7]) {
      const f = fakeWorld({ exact: () => true });
      const cinematographer = makeCinematographer({ world: f.world, camera: CAMERA, tries });
      const take = cinematographer.shoot(COVERAGE.whisper!, { from: f.orbs.a, to: f.orbs.b }, { seconds: 6 });
      expect(take).toBeNull();
      const fails = cinematographer.log.at(-1)!.fails;
      expect(fails.moves).toBe("none passed");
      expect(fails.checked).toBe(tries);
      expect(f.exactAsked()).toBeGreaterThan(0);
      expect(f.exactAsked()).toBeLessThanOrEqual(tries);
    }
  });

  it("does not look at the clock: a slow machine films the same", () => {
    const run = () => {
      const f = fakeWorld();
      return path(makeCinematographer({ world: f.world, camera: CAMERA }).shoot(COVERAGE.whisper!, { from: f.orbs.a, to: f.orbs.b }, { seconds: 5 }));
    };
    const fast = run();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (now += 50)); // every look at the clock, 50 ms later
    expect(run()).toEqual(fast);
  });
});

describe.skipIf(!existsSync(SANDBOX))("the cinematographer, against the sandbox's", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["with as many tries as it takes", Infinity],
    ["with its count of tries", TRIES],
  ])("chooses the same takes for the same moments, %s", async (_, tries) => {
    const sandbox = (await import(SANDBOX)) as SandboxModule;
    // the sandbox gives up an orbit after 70 ms: its clock stands still here, so it never does
    vi.spyOn(performance, "now").mockReturnValue(0);
    // (no camera low round the far orb: its aside is eased higher)
    const d = fakeWorld().orbs.d!.at;
    const f = fakeWorld({ boxes: [new THREE.Box3(V(d.x - 7, -5, d.z - 7), V(d.x + 7, d.y + 0.6, d.z + 7))] });
    const port = makeCinematographer({ world: f.world, camera: CAMERA, tries });
    const original = sandbox.makeCinematographer({ world: f.world, camera: CAMERA });
    let previous: Previous | null = null;
    let before: SandboxTake | null = null;
    let found = 0;
    for (const m of moments(f)) {
      const coverage = COVERAGE[m.name]!;
      const ours = port.shoot(coverage, m.roles, { seconds: m.seconds, previous });
      const theirs = original.shoot({ ...inSandboxWords(coverage), name: m.name }, m.roles, { seconds: m.seconds, previous: before });
      expect(path(ours), m.name).toEqual(path(theirs));
      const fails = { ...port.log.at(-1)!.fails };
      delete fails.checked;
      expect(fails, m.name).toEqual(original.log.at(-1)!.fails);
      expect(port.log.at(-1)!.chosen, m.name).toEqual(original.log.at(-1)!.chosen);
      if (ours) found++;
      previous = ours ?? previous;
      before = theirs ?? before;
    }
    expect(found).toBeGreaterThanOrEqual(9);
  });
});
