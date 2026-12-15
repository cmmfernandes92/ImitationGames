import * as THREE from "three";
import type { PlaceContext, PlacePost } from "../../../../stage/place.ts";
import { makeMoon } from "../../../../stage/kit/atmosphere.ts";
import { Builder } from "../../../../stage/kit/builder.ts";
import { makeHeightFog } from "../../../../stage/kit/fog.ts";
import { range, rng } from "../../../../stage/kit/rng.ts";
import { makeMountainRange, makeTerrain } from "../../../../stage/kit/terrain.ts";
import { makeForest } from "../../../../stage/kit/trees.ts";
import { buildHouse, FOOTPRINT, makeMaterials, type HouseType, type Out } from "./houses.ts";
import { LIGHTS, makeCloudSky, makeLightRig, mixLights, MOON, type Light, type LightName } from "./light.ts";
import { angDiff, buildPlaza, buildTerraceLamp, frameAt, makeGroundMaterials, PLAZA, TERRACE, type VillageMaterials } from "./plaza.ts";
import { makeSeatRing, type SeatSpec } from "./seats.ts";
import { makePlumes } from "./smoke.ts";

/* ------------------------------------------------------------------ *
 * The village: where the day is played.
 *
 * Outside the circle: terrain, mountains, forest, the moon. Inside it,
 * the plaza and one ring of houses at the back of the terrace, facing
 * the well, with the forest showing through the gaps between them, and
 * a ring of altars round the well: one per seat, its orb floating over
 * it until the seat leaves the game.
 *
 * It owns its THREE.Scene and nothing else: anything that needs the
 * renderer goes through `ctx`.
 * ------------------------------------------------------------------ */

const OUTSKIRTS = {
  // the forest, with the undergrowth pulled back to clear the terrace
  forest: { inner: 46, outer: 160, count: 340, understoryInner: 47, understory: 480 },
};

/** Rings of houses on the terrace (one, for now: the forest shows through the gaps). `types`: relative weights. */
const RINGS: readonly { readonly front: number; readonly types: Readonly<Record<HouseType, number>>; readonly gap: readonly [number, number]; readonly back: number }[] = [
  { front: 31, types: { hall: 1.3, bastion: 1.8, tall: 1.4, workshop: 1.3, tower: 1.5, blocks: 1.6 }, gap: [0.6, 2.4], back: PLAZA.terrace - 0.4 },
];
const SMOKE = 0.75; // share of chimneys that smoke
/** The turn between day and night: how long it takes, and how often the costly parts are redrawn. */
const DUSK = {
  duration: 11, // seconds, day → night or back
  envSteps: 6, // the sky reflections are re-baked this many times across the turn, not every frame
  shadowStep: 0.004, // radians the light may swing before its shadows are redrawn
  dip: 0.93, // how far the direct light goes down half-way through: one light sets before the other rises
};
const ease = (k: number) => k * k * (3 - 2 * k);

function weighted<K extends string>(r: () => number, w: Readonly<Partial<Record<K, number>>>): K {
  const keys = Object.keys(w) as K[];
  let t = 0;
  for (const k of keys) t += w[k] ?? 0;
  let x = r() * t;
  for (const k of keys) if ((x -= w[k] ?? 0) <= 0) return k;
  return keys[0] as K;
}

/** Lays the houses out round the terrace, keeping the streets clear. */
function buildHouses(b: Builder, M: VillageMaterials, out: Out): void {
  const r = b.r;
  const inStreet = (a: number, half: number, radius: number) => PLAZA.streets.some(([s, hw]) => Math.abs(angDiff(a, s)) < (hw + half) / radius);
  /** [a0, a1, back radius, middle, width] of each house in the front ring */
  const placed: (readonly [number, number, number, number, number])[] = [];
  RINGS.forEach((ring, ri) => {
    const start = r() * 0.3;
    let a = start, last: HouseType | null = null;
    while (a < start + Math.PI * 2) {
      const type: HouseType = weighted(r, Object.fromEntries(Object.entries(ring.types).filter(([t]) => t !== last)) as Partial<Record<HouseType, number>>); // never the same type twice running
      const [fw, fd] = FOOTPRINT[type];
      let front = ring.front;
      const da = (fw + range(r, ...ring.gap)) / front;
      const ac = a + da / 2;
      if (a + da > start + Math.PI * 2) break;
      if (inStreet(ac, fw / 2 + 0.4, front)) {
        a += 0.03;
        continue;
      }
      if (ri > 0) {
        // stand clear of the ring in front
        for (const [p0, p1, back] of placed) if (Math.abs(angDiff(ac, (p0 + p1) / 2)) < (p1 - p0) / 2 + da / 2) front = Math.max(front, back + 1);
      }
      if (front + fd > ring.back) {
        a += 0.05; // stay on the terrace
        continue;
      }
      const f = frameAt(ac, front + fd / 2, TERRACE.y, range(r, -0.05, 0.05));
      const built = buildHouse(b, M, f, type, out);
      last = type;
      if (ri === 0) placed.push([ac - da / 2, ac + da / 2, front + fd, ac, built.w]);
      a += da;
    }
  });
  // a lamp post in each gap between neighbouring houses wide enough to see the forest through
  const front = (RINGS[0] as (typeof RINGS)[number]).front;
  const spans = placed.map(([, , , ac, fw]): readonly [number, number] => [ac - fw / 2 / front, ac + fw / 2 / front]).sort((p, q) => p[0] - q[0]);
  spans.forEach(([, end], i) => {
    const next = i + 1 < spans.length ? (spans[i + 1] as readonly [number, number])[0] : (spans[0] as readonly [number, number])[0] + Math.PI * 2;
    const mid = (end + next) / 2;
    if ((next - end) * front > 1.6 && !inStreet(mid, 1.0, front)) buildTerraceLamp(b, M, out, mid, front + 1.5);
  });
}

export type Village = ReturnType<typeof createVillage>;

export function createVillage(ctx: PlaceContext, { seed = 7, light = "night", seats = [] }: { readonly seed?: number; readonly light?: LightName; readonly seats?: readonly SeatSpec[] } = {}) {
  const scene = new THREE.Scene();
  scene.name = "village";
  scene.fog = new THREE.FogExp2(0x000000, 0); // switches the fog path on; the height fog does the work
  const fog = makeHeightFog({ moonDir: LIGHTS[light].lightDir });

  // ---- outside the circle ----
  {
    const r = rng(seed);
    const g = new THREE.Group();
    g.name = "outskirts";
    g.add(makeTerrain(), makeMountainRange(r), makeForest(r, OUTSKIRTS.forest));
    scene.add(g);
  }
  const moon = makeMoon(MOON.clone());
  scene.add(moon);

  // ---- inside: the plaza and the houses, one mesh per material ----
  const M: VillageMaterials = { ...makeMaterials(), ...makeGroundMaterials() };
  const b = new Builder(seed);
  const out: Out = { smoke: [], lanterns: [], doors: [], lamps: [] };
  const village = new THREE.Group();
  village.name = "village-centre";
  buildPlaza(b, M, out, village);
  b.r = rng(seed + 1000); // the houses draw from their own stream: edits to the plaza never reshuffle them
  buildHouses(b, M, out);
  village.add(b.build("village-stone"));
  scene.add(village);

  // the seats: an altar and its orb per seat, in a ring round the well
  const ring = makeSeatRing({ M, floor: PLAZA.floor, seed, prepare: (o) => fog.apply(o), onChange: () => ctx.invalidateShadows(), onImpact: (p) => ctx.impact(p) });
  scene.add(ring.group);
  ring.set(seats);

  // lamp lights: one point light per lamp post
  const lampLights = out.lamps.map((p) => {
    const l = new THREE.PointLight(0xffb468, 1, 16, 2);
    l.position.copy(p);
    village.add(l);
    return l;
  });
  // chimney smoke: most chimneys smoke
  const smokeR = rng(seed + 1);
  const plumes = makePlumes(out.smoke.filter(() => smokeR() < SMOKE), fog);
  village.add(plumes.mesh);

  // ---- sky and light ----
  const sky = makeCloudSky(fog);
  scene.add(sky.mesh);
  const envScene = new THREE.Scene();
  envScene.add(sky.envMesh);
  const rig = makeLightRig({ reach: PLAZA.bank + 4 });
  scene.add(rig.group);

  fog.apply(scene);

  // ---- light: everything a preset (or a blend of two) sets ----
  let dusk = light === "night" ? 1 : 0;
  let turn: { from: number; to: number; t: number; duration: number } | null = null;
  let envStep = -1;
  let post: PlacePost = LIGHTS[light].post;
  let name: LightName = light;
  const shadowDir = new THREE.Vector3();
  const moonParts: { m: THREE.Material; opacity: number }[] = [];
  moon.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m) moonParts.push({ m, opacity: m.opacity });
  });
  function applyLight(L: Light): void {
    post = L.post;
    const u = fog.uniforms, F = L.fog;
    u.uFogBase.value.set(F.base);
    u.uFogGlow.value.set(F.glow);
    u.uFogMoonDir.value.copy(L.lightDir);
    u.uFogDensity.value = F.density;
    u.uFogFalloff.value = F.falloff;
    u.uFogPool.value = F.pool;
    u.uFogPoolFalloff.value = F.poolFalloff;
    u.uFogFloor.value = F.floor;
    u.uFogHaze.value = F.haze;
    u.uFogBankRange.value = F.bankRange;
    u.uFogBreakup.value = F.breakup;
    sky.set(L);
    rig.set(L);
    // the moon fades rather than switching (its disc is opaque until it has to fade)
    moon.visible = L.moon > 0.001;
    for (const p of moonParts) {
      p.m.opacity = p.opacity * L.moon;
      p.m.transparent = p.m.transparent || L.moon < 1;
    }
    M.window.emissiveIntensity = L.glow.window;
    M.windowDim.emissiveIntensity = L.glow.windowDim;
    M.doorway.emissiveIntensity = L.glow.doorway;
    M.lamp.emissiveIntensity = L.glow.lamp;
    M.seam.emissiveIntensity = L.glow.seam;
    for (const l of lampLights) l.intensity = L.glow.lampLight;
    plumes.set(L.smoke);
    // the costly parts: sky reflections re-baked at a few points of the turn, shadows when the light has swung enough
    const step = Math.round(dusk * DUSK.envSteps);
    if (step !== envStep) {
      envStep = step;
      scene.environment = ctx.bakeEnvironment(envScene, { replaces: scene.environment });
    }
    scene.environmentIntensity = L.env;
    if (shadowDir.angleTo(L.lightDir) > DUSK.shadowStep || dusk === 0 || dusk === 1) {
      shadowDir.copy(L.lightDir);
      ctx.invalidateShadows();
    }
  }

  /**
   * Any point of the turn, at once: 0 is day, 1 is night. The scene is the same whichever way it is
   * reached, so a turn can be scrubbed, paused or reversed.
   */
  function setDusk(k: number): void {
    dusk = THREE.MathUtils.clamp(k, 0, 1);
    if (dusk === 0 || dusk === 1) return applyLight(dusk === 0 ? LIGHTS.day : LIGHTS.night);
    // Between sun and moon there is no direct light, only the sky's: the key goes down as one sets and
    // comes back as the other rises. Left at full strength it would swing across the sky in seconds, its
    // glare sweeping over the wet flags and every shadow turning with it.
    const L = mixLights(LIGHTS.day, LIGHTS.night, dusk);
    applyLight({ ...L, key: { ...L.key, intensity: L.key.intensity * (1 - DUSK.dip * Math.sin(Math.PI * dusk)) } });
  }

  const api = {
    scene,
    /** Where the camera starts: on the main street, between the houses, looking past the well. */
    home: { position: new THREE.Vector3(0, 15, 40), target: new THREE.Vector3(0, 3, -2), fov: 50, clip: [0.3, 1200] as const },
    get light(): LightName {
      return name;
    },
    /** The finish for the light as it stands now: it changes through a turn. */
    get post(): PlacePost {
      return post;
    },
    /** Day or night, at once (stopping any turn under way). */
    setLight(to: LightName): void {
      turn = null;
      name = to;
      setDusk(to === "night" ? 1 : 0);
    },
    setDusk,
    /** Turns to day or night over `duration` seconds, played out by update(). From wherever it is now. Returns the seconds it will take. */
    turnTo(to: LightName, { duration = DUSK.duration }: { duration?: number } = {}): number {
      const target = to === "night" ? 1 : 0;
      name = to;
      if (dusk === target) {
        turn = null;
        return 0;
      }
      turn = { from: dusk, to: target, t: 0, duration: duration * Math.abs(target - dusk) };
      return turn.duration;
    },
    /** True while a turn is being played. */
    get turning(): boolean {
      return turn !== null;
    },
    /** The seats, and what can be done to them. */
    ring,
    update({ dt }: { readonly dt: number }): void {
      fog.update(dt);
      ring.update(dt);
      if (turn) {
        turn.t += dt;
        const k = Math.min(turn.t / turn.duration, 1);
        setDusk(turn.from + (turn.to - turn.from) * ease(k));
        if (k >= 1) turn = null;
      }
    },
    dispose(): void {
      ring.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const m of mesh.material ? [mesh.material].flat() : []) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
          m.dispose();
        }
        (o as THREE.DirectionalLight).shadow?.map?.dispose();
      });
      scene.environment = null;
    },
  };
  api.setLight(light);
  return api;
}
