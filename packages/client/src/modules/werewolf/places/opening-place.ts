import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LOOKS } from "../../../cast/looks.ts";
import type { Framing, PlaceFactory } from "../../../stage/place.ts";
import { WEREWOLF_CAMERA } from "../camera.ts";
import type { AirGlow } from "../../../stage/kit/air.ts";
import { makeMoon } from "../../../stage/kit/atmosphere.ts";
import { makeCandles } from "../../../stage/kit/candles.ts";
import { makeHeightFog } from "../../../stage/kit/fog.ts";
import { makeMistLayers } from "../../../stage/kit/mist.ts";
import { natureMaterials } from "../../../stage/kit/nature-materials.ts";
import { EYES, FLOAT, makeOrb, type EyeSpec, type FloatSpec } from "../../../stage/kit/orb.ts";
import { makePlinth } from "../../../stage/kit/plinth.ts";
import { range, rng } from "../../../stage/kit/rng.ts";
import { STONES, type StoneRecipe } from "../../../stage/kit/stone.ts";
import { makeRidge } from "../../../stage/kit/terrain.ts";
import { makeTrack, type TrackKey } from "../../../stage/kit/track.ts";
import { makeTree, type TreeKind } from "../../../stage/kit/trees.ts";
import { BOARD, buildBoard } from "./opening/board.ts";

/* ------------------------------------------------------------------ *
 * The opening: the cursed board.
 *
 * A medieval-brutalist village is a miniature on a round stone game
 * board, lying in a forest of giants. The villagers are pearls; two
 * dark pearls with red eyes, as big as hills, watch from the trees.
 *
 * One move, then stillness: the camera starts at a villager's height,
 * circling the plaza past the pearls on their drums, then pulls back
 * and up the main street, over the canal and off the board's edge,
 * until the board is a toy and the wolves and the moon fill the sky.
 * It lingers there until the match is started.
 *
 * Light script: a cold moon behind and high (rim, shadows), candles and
 * windows warm in the village, and no red anywhere but the wolves' eyes.
 *
 * The place carries the camera itself (see Place.direct): the move is
 * its own, and begins when it is first shown.
 * ------------------------------------------------------------------ */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const MOON_DIR = V(0.06, 0.2, -1).normalize();
const LIGHT_FROM = V(0.25, 0.8, -0.6).normalize();
const FLOOR = -BOARD.depth; // the forest floor the board lies on
const smooth = (x: number, lo: number, hi: number) => THREE.MathUtils.smoothstep(x, lo, hi);

// ---------- the wolves: dark pearls, red slits ----------
const WOLF_STONE: StoneRecipe = {
  ...STONES.pearl, name: "wolf",
  base: "#28262a", mottle: "#0a090b", light: "#4a464e", vein: "#16141a", pit: "#060506",
  mottleP: { ...STONES.pearl.mottleP, amount: 0.95, light: 0.6, grain: 0.12 },
  veins: { ...STONES.pearl.veins, amount: 0.9, density: 0.4 },
  hair: { ...STONES.pearl.hair, amount: 0.7 },
  surface: { rough: [0.3, 0.6], clearcoat: 0.25, clearcoatRoughness: 0.35, sheen: 0.3, sheenColor: "#5a5c6a", sheenRoughness: 0.5, iridescence: 0, env: 0.9 },
  seed: 9.4,
};
const WOLF_EYES: EyeSpec = {
  ...EYES.ember, color: "#ff2a0e", core: "#ff9a6a", intensity: 7,
  yaw: 0.24, pitch: -0.1, length: 0.3, width: 0.022, tilt: 0.1, depth: 0.01,
  bleed: 0.3, bleedRadius: 0.045, glow: 0,
  light: { color: "#ff2a10", intensity: 0, distance: 1 },
};
const WOLF_FLOAT: FloatSpec = { ...FLOAT, height: 0, bob: 0.5, bobPeriod: 11, drift: 0.5, driftRate: 0.04, jitter: 0, wobble: 0.018, gazeTurn: 0.3, blinkEvery: [9, 18], blinkTime: 0.6 };
const WOLVES = [
  { at: V(-50, 30, -80), radius: 27 },
  { at: V(54, 22, -92), radius: 24 },
] as const;
/** The wolves' eyes are shut while the camera is among the houses, and open as it rises: from, to (seconds). */
const WAKE = [16, 19.5] as const;

// ---------- the villagers: the Pearl in the colours of the cast ----------
const pearlIn = (base: string, mottle: string, light: string, sheen: string): StoneRecipe => ({ ...STONES.pearl, base, mottle, light, surface: { ...STONES.pearl.surface, sheenColor: sheen } });
const VILLAGERS = [
  { stone: STONES.pearl, eyes: LOOKS.pearl.eyes },
  { stone: pearlIn("#8fa686", "#57725c", "#c9d8ba", "#e2f2d2"), eyes: LOOKS.jade.eyes },
  { stone: pearlIn("#d4a49c", "#a4706a", "#f2d8d2", "#ffe2dc"), eyes: LOOKS.rose.eyes },
  { stone: pearlIn("#3a383c", "#1c1b1e", "#6c6a72", "#c8d4cc"), eyes: LOOKS.obsidian.eyes },
  { stone: pearlIn("#a892c2", "#6c548a", "#ddd2ee", "#ead6ff"), eyes: LOOKS.amethyst.eyes },
  { stone: pearlIn("#d2b68c", "#9c7e58", "#f2e2c6", "#fff0d8"), eyes: LOOKS.jasper.eyes },
  { stone: pearlIn("#98c6d4", "#66a0b4", "#d4eef4", "#e4f8ff"), eyes: LOOKS.larimar.eyes },
  { stone: pearlIn("#8c7c70", "#5a4c42", "#c6bab0", "#f0e4d8"), eyes: LOOKS.smoky.eyes },
].map((v, i) => ({ ...v, stone: { ...v.stone, name: `villager-${i}`, seed: 1.7 + i * 3.3 } }));

/**
 * The move:
 *  1) at a villager's height, circling the plaza clockwise from the left, eyes ahead along the ring
 *  2) turn to the well and back out down the main street, rising over the roofs, the canal, the edge
 *  3) settle high and far, the board small, the wolves and the moon above it
 */
function moveKeys(): TrackKey[] {
  const keys: TrackKey[] = [];
  const R = 5.4, Y = 1.75;
  const a0 = THREE.MathUtils.degToRad(150), a1 = 0, T1 = 11;
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const s = i / steps, t = s * T1, a = a0 + ((a1 - a0) * (s * s + s)) / 2; // easing in, still moving as we leave
    const ahead = a - THREE.MathUtils.degToRad(62) * (1 - s * 0.35);
    const look = V(Math.sin(ahead) * 7.6, 1.5, Math.cos(ahead) * 7.6);
    look.lerp(V(0, 0.9, -8), smooth(s, 0.45, 1.0)); // to the hall, a little low: the roofs hide the sky
    keys.push({ t, pos: V(Math.sin(a) * R, Y + s * 0.3, Math.cos(a) * R), look, fov: 50 });
  }
  keys.push(
    { t: 14.5, pos: V(0, 3.6, 12), look: V(0, 0.6, -8), fov: 49 },
    { t: 18, pos: V(0, 12, 28), look: V(0, 3, -14), fov: 49 },
    { t: 21.5, pos: V(0, 24, 48), look: V(0, 9, -24), fov: 48 },
    { t: 25, pos: V(0, 31.5, 62.5), look: V(0, 12.6, -29.5), fov: 50 },
    { t: 29, pos: V(0, 33, 66), look: V(0, 13, -30), fov: 50 },
  );
  return keys;
}

const flick = (x: number) => 0.82 + 0.1 * Math.sin(x * 7.3) + 0.05 * Math.sin(x * 13.1 + 1.3) + 0.03 * Math.sin(x * 23.7 + 0.4);

export const openingPlace: PlaceFactory = (ctx, cast) => {
  const scene = new THREE.Scene();
  scene.name = "opening";
  scene.fog = new THREE.FogExp2(0x000000, 0); // switches the fog path on; the height fog does the work

  // ---------- sky, moon, mountains ----------
  const fog = makeHeightFog({
    moonDir: MOON_DIR, base: 0x15161f, glow: 0x4a5470,
    density: 0.0035, falloff: 0.02, pool: 0.07, poolFalloff: 0.32, floor: FLOOR, haze: 0.0011, bankRange: 220,
    wind: V(0.0016, 0.0002, 0.001),
  });
  scene.add(fog.makeSky({ top: 0x020306, horizon: 0x10131c, radius: 1500 }));
  const world = new THREE.Group();
  world.name = "world";
  const moon = makeMoon(MOON_DIR.clone().multiplyScalar(900), { disc: new THREE.Color(0xe4ebf8).multiplyScalar(1.6), rim: 0xc0d0ec, halo: 0x4a5a80, rimOpacity: 0.35, haloOpacity: 0.14, haloScale: 150 });
  moon.scale.setScalar(2.4);
  scene.add(moon);
  {
    const r = rng(5);
    const n = 1200, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = range(r, -1.6, 1.6), e = Math.asin(range(r, 0.12, 0.95));
      p.set([Math.sin(a) * Math.cos(e) * 1400, Math.sin(e) * 1400, -Math.cos(a) * Math.cos(e) * 1400], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9aa8c8, size: 1.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.6, depthWrite: false })));
    // a dark peak under the moon, paler ranges behind
    world.add(makeRidge(r, { width: 520, height: 150, peaks: 2, distance: 760, angle: Math.PI + 0.06, tone: 0.0 }));
    for (const [a, d, h, t] of [[Math.PI - 0.45, 900, 130, 0.25], [Math.PI + 0.5, 880, 120, 0.3], [Math.PI + 0.05, 1050, 110, 0.45]] as const) {
      world.add(makeRidge(r, { width: 900, height: h, peaks: 4, distance: d, angle: a, tone: t }));
    }
  }

  // ---------- the giants' forest: floor, trunks, firs, rocks ----------
  {
    const r = rng(17);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1400, 64), floorMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = FLOOR;
    ground.receiveShadow = true;
    world.add(ground);

    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const plant = (x: number, z: number, s: number, kind: TreeKind) => {
      const t = makeTree(r, kind);
      t.position.set(x, FLOOR, z);
      t.scale.setScalar(s);
      t.updateMatrix();
      for (const part of t.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
        const list = byMat.get(part.material) ?? [];
        list.push(part.geometry.clone().applyMatrix4(t.matrix));
        byMat.set(part.material, list);
      }
    };
    // the forest round the board, kept off the line from the viewer to the board
    for (let i = 0; i < 1100; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(range(r, 46 ** 2, 420 ** 2));
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (z > 0 && Math.abs(x) < 40 + z * 0.9) continue;
      if (WOLVES.some((w) => Math.hypot(x - w.at.x, z - w.at.z) < w.radius * 1.05)) continue;
      // in front of a wolf only low trees, which hide its underside
      const low = WOLVES.some((w) => z > w.at.z && Math.abs(x - w.at.x) < w.radius * 1.3 && z < w.at.z + 60);
      const underMoon = Math.abs(x - (z * MOON_DIR.x) / MOON_DIR.z) < 60 && z < -110; // keep the moon clear
      plant(x, z, low ? range(r, 0.9, 1.6) : range(r, 2.2, 3.6) * (d < 90 ? 0.8 : 1) * (underMoon ? 0.6 : 1), r() < 0.55 ? "spruce" : "fir");
    }
    // bare giants in the gaps round the board and the wolves
    for (let i = 0; i < 140; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(range(r, 42 ** 2, 200 ** 2));
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (z > 20 && Math.abs(x) < 26 + (z - 20) * 0.5) continue; // the camera's way out
      if (WOLVES.some((w) => Math.hypot(x - w.at.x, z - w.at.z) < w.radius * 0.95)) continue;
      plant(x, z, range(r, 2.2, 4.2) * (d < 70 ? 0.75 : 1), r() < 0.75 ? "bare" : "deadwood");
    }
    // dark firs just off the board's front edge: they fill the bottom corners of the last frame
    for (const [x, z, s] of [[-17, 44, 0.9], [-24, 52, 1.1], [18, 46, 0.85], [26, 55, 1.05]] as const) plant(x, z, s, "fir");
    for (const [mat, geos] of byMat) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.name = `giant-${mat.name}`;
      world.add(m);
      for (const g of geos) g.dispose();
    }

    // redwood columns: the trunks of trees too tall to see the tops of
    const bark = natureMaterials().trunk.clone();
    bark.color = new THREE.Color(0x1a1714);
    const cols: THREE.BufferGeometry[] = [];
    for (const [x, z, rad] of [[-118, -14, 7], [-170, -120, 8], [124, -34, 7.5], [180, -150, 8], [-210, -40, 10], [220, -10, 10]] as const) {
      const g = new THREE.CylinderGeometry(rad * 0.82, rad * 1.15, 700, 10, 1);
      g.translate(x, FLOOR + 350, z);
      cols.push(g);
    }
    world.add(new THREE.Mesh(mergeGeometries(cols), bark));

    // boulders at the wolves' feet, sunk in the mist
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1c1a1c, roughness: 0.95 });
    const rocks: THREE.BufferGeometry[] = [];
    for (const w of WOLVES) {
      for (let i = 0; i < 14; i++) {
        const g = new THREE.IcosahedronGeometry(1, 3);
        const p = g.getAttribute("position");
        const sx = range(r, 0.8, 1.3), sy = range(r, 0.45, 0.8), sz = range(r, 0.8, 1.3), ph = r() * 9;
        for (let k = 0; k < p.count; k++) {
          const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 1 + 0.18 * Math.sin(x * 3.1 + ph) * Math.sin(y * 2.7 + ph * 2) * Math.sin(z * 3.3 + ph);
          p.setXYZ(k, x * sx * n, y * sy * n, z * sz * n);
        }
        g.computeVertexNormals();
        const s = range(r, 5, 13), a = range(r, -1.4, 1.4), d = range(r, w.radius * 0.6, w.radius * 1.4);
        g.scale(s, s, s);
        g.rotateY(r() * 6);
        g.translate(w.at.x + Math.sin(a) * d, FLOOR - s * 0.15, w.at.z + Math.cos(a) * d);
        rocks.push(g);
      }
    }
    world.add(new THREE.Mesh(mergeGeometries(rocks), rockMat));
    for (const g of [...cols, ...rocks]) g.dispose();
  }
  scene.add(world);

  // ---------- the board ----------
  const board = buildBoard();
  scene.add(board.group);
  const candles = makeCandles(board.candles);
  scene.add(candles.points);
  // windows glow into the air in front of them, without a light each
  const winGlow = makeCandles(board.windows, { size: 1.0, color: 0xff8a3a, core: 0, halo: 0.9 });
  scene.add(winGlow.points);

  // ---------- villagers on their drums: one for every seat, eight at most ----------
  const plinthStone: StoneRecipe = { ...STONES.plinth, pits: { scale: 45, amount: 0.4, threshold: 0.65 }, relief: { ...STONES.plinth.relief, pits: 0.002 } };
  const count = Math.min(Math.max(cast.length, 1), VILLAGERS.length);
  const angles = count === BOARD.villagers.angles.length ? BOARD.villagers.angles : Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * Math.PI * 2);
  const villagers = VILLAGERS.slice(0, count).map((v, i) => {
    const a = angles[i] ?? 0;
    const p = V(Math.sin(a) * BOARD.villagers.radius, 0, Math.cos(a) * BOARD.villagers.radius);
    const seat = makePlinth({ radius: 1.05, height: 0.75, seed: 6 + i, stone: plinthStone });
    seat.position.copy(p);
    scene.add(seat);
    fog.apply(seat);
    const orb = makeOrb({ ...v, radius: 0.85, seed: 11 + i, light: false }); // eight eye lights cost more than they give at this scale
    orb.group.position.copy(p).setY(seat.userData.top as number);
    scene.add(orb.group);
    return { orb, home: p, glance: 0, look: V(0, 1.7, 0) };
  });

  const wolves = WOLVES.map((w, i) => {
    const orb = makeOrb({ stone: WOLF_STONE, eyes: WOLF_EYES, float: WOLF_FLOAT, radius: w.radius, shadow: false, light: false, seed: 40 + i });
    orb.group.position.copy(w.at).setY(w.at.y - w.radius);
    orb.lookAt(V(0, 2, 0));
    scene.add(orb.group);
    return orb;
  });

  // ---------- environment: what pearls and water reflect ----------
  {
    const env = new THREE.Scene();
    const made: (THREE.BufferGeometry | THREE.Material)[] = [];
    const ball = (radius: number, segments: readonly [number, number], color: THREE.ColorRepresentation, side: THREE.Side = THREE.FrontSide): THREE.Mesh => {
      const geometry = new THREE.SphereGeometry(radius, ...segments), material = new THREE.MeshBasicMaterial({ color, side });
      made.push(geometry, material);
      const m = new THREE.Mesh(geometry, material);
      env.add(m);
      return m;
    };
    ball(50, [32, 16], 0x07080c, THREE.BackSide);
    ball(2.5, [16, 8], new THREE.Color(1.6, 1.8, 2.2)).position.copy(MOON_DIR.clone().multiplyScalar(45)); // the moon
    ball(22, [16, 8], new THREE.Color(0.12, 0.14, 0.2)).position.set(0, 10, -40); // the sky round it
    ball(18, [16, 8], new THREE.Color(0.5, 0.25, 0.08)).position.set(0, -40, 0); // warm village light from below
    scene.environment = ctx.bakeEnvironment(env, { sigma: 0.02, near: 0.1, far: 100 });
    scene.environmentIntensity = 0.6;
    for (const thing of made) thing.dispose();
  }

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight(0x34405a, 0x0c0a08, 0.7));
  const moonLight = new THREE.DirectionalLight(0xb4c4ec, 2.4);
  moonLight.position.copy(LIGHT_FROM).multiplyScalar(120);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonLight.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 40, far: 220 });
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.05;
  moonLight.shadow.radius = 3;
  scene.add(moonLight, moonLight.target);
  board.group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  board.water.castShadow = false;

  // a faint cold fill from our side, so the houses' fronts aren't lost against the night
  const fill = new THREE.DirectionalLight(0x6a7aa8, 0.35);
  fill.position.set(20, 30, 60);
  scene.add(fill);

  // candlelight pools in the plaza and the streets
  const warm = ([[0.8, 9.6, 1.8, 40], [-0.8, 9.6, 1.8, 40], [2.3, 9.6, 1.8, 34], [-2.3, 9.6, 1.8, 34], [Math.PI, 13, 3.4, 34], [0, 22.5, 1.6, 26]] as const).map(([a, rr, y, I]) => {
    const light = new THREE.PointLight(0xff9a48, I, 26, 2);
    light.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr);
    scene.add(light);
    return { light, base: I, seed: Math.random() * 10 };
  });
  // the wolves throw no light: the only red in the night is their eyes

  fog.apply(world);
  fog.apply(board.group);
  for (const v of villagers) fog.apply(v.orb.group);
  for (const w of wolves) fog.apply(w.group);

  // ---------- mist: a bank round the board and under the wolves ----------
  const mist = makeMistLayers({ noise: fog.uniforms.uFogNoise.value, hole: BOARD.edge + 1, soft: 12, floor: FLOOR - 0.5, top: 9, layers: 16, density: 0.07 });
  scene.add(mist.group);

  // stone bump fades as we rise: at a distance it only shimmers
  const bumped: (readonly [THREE.MeshStandardMaterial, number])[] = [];
  board.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.bumpMap && !bumped.some(([seen]) => seen === m)) bumped.push([m, m.bumpScale]);
  });
  for (const [m] of bumped) {
    for (const t of [m.map, m.bumpMap, m.roughnessMap]) {
      if (!t) continue;
      t.anisotropy = ctx.maxAnisotropy;
      t.needsUpdate = true;
    }
  }

  // ---------- air: a warm dome over the village ----------
  const dome: AirGlow = { pos: V(0, 2, 0), color: new THREE.Color(), radius: 20 };

  // ---------- the move, and the linger after it ----------
  const track = makeTrack(moveKeys());
  const camPos = V(0, 0, 0), camLook = V(0, 0, 0);
  let t = 0, clock = 0, fov = 50;
  function placeCamera(time: number): void {
    fov = track.sample(time, camPos, camLook);
    // the linger: a slow breath once the move has settled
    const k = smooth(time, track.end - 1, track.end + 6);
    const tt = time - track.end;
    camPos.x += Math.sin(tt * 0.11) * 1.6 * k;
    camPos.y += Math.sin(tt * 0.17 + 1) * 0.8 * k;
    camLook.x += Math.sin(tt * 0.09 + 2) * 0.6 * k;
    // a held hand in the village, gone by the time we're high
    const h = 1 - smooth(time, 10, 18);
    camLook.x += Math.sin(time * 0.9) * 0.05 * h;
    camLook.y += Math.sin(time * 1.3 + 1) * 0.04 * h;
  }
  placeCamera(0);

  // ---------- gaze ----------
  const _v = V(0, 0, 0);
  const EYE_Y = 0.75 + 0.85 + 0.1; // drum top + radius + hover: the villagers' eye height
  function villagerGaze(dt: number): void {
    for (const v of villagers) {
      // near the camera they turn to it; otherwise they face the well, with now-and-then glances at each other
      const d = v.home.distanceTo(_v.copy(camPos).setY(0));
      if (d < 7.5 && camPos.y < 6) {
        v.orb.lookAt(camPos);
        continue;
      }
      if ((v.glance -= dt) < 0) {
        v.glance = range(Math.random, 3, 8);
        // the well, or another villager's face (never its own seat: that's straight down)
        const others = villagers.filter((o) => o !== v);
        const other = others[Math.floor(Math.random() * others.length)];
        v.look.copy(!other || Math.random() < 0.4 ? V(0, EYE_Y, 0) : other.home.clone().setY(EYE_Y));
      }
      v.orb.lookAt(v.look);
    }
  }

  const start = V(Math.sin(THREE.MathUtils.degToRad(150)) * 5.4, 1.75, Math.cos(THREE.MathUtils.degToRad(150)) * 5.4);

  return {
    scene,
    home: { position: start, target: V(0, 1.5, 0), fov: 50, clip: [0.1, 2000] },
    // no film grain: it reads as video noise on the long hold
    post: { exposure: 1.0, bloom: { strength: 0.55, radius: 0.5, threshold: 0.9 }, grade: { vignette: 0.6, grain: 0 }, air: { glows: [dome] } },
    camera: WEREWOLF_CAMERA,
    frame: (): Framing | undefined => undefined, // the place carries the camera itself
    play: () => 0,
    set() {},
    direct: () => ({ position: camPos, target: camLook, fov }),
    update({ dt }) {
      clock += dt;
      t += dt;
      placeCamera(t);
      villagerGaze(dt);
      for (const v of villagers) v.orb.update(dt);
      wolves.forEach((w, i) => {
        w.update(dt);
        // one wakes, then the other
        (w.material.userData.stone as { uEyeGlow: { value: THREE.Vector4 } }).uEyeGlow.value.x *= smooth(t, WAKE[0] + i * 0.7, WAKE[1] + i * 0.7);
      });
      fog.update(dt);
      candles.update(dt);
      winGlow.update(dt);
      mist.update(dt);
      const k = 1 - 0.8 * smooth(camPos.y, 4, 22);
      for (const [m, base] of bumped) m.bumpScale = base * k;
      for (const w of warm) w.light.intensity = w.base * flick(clock + w.seed);
      dome.color.setRGB(0.004, 0.0018, 0.0006).multiplyScalar(flick(clock * 0.7));
    },
    dispose() {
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
};
