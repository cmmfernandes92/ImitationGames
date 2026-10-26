import * as THREE from 'three';
import { rng } from './rng.js';
import { makeCameraRig } from './camera.js';
import { buildCouncil, COUNCIL } from './council.js';
import { makeOrb } from './orb.js';
import { makePlinth } from './plinth.js';
import { CHARACTERS } from './characters.js';
import { M } from './materials.js';
import { makeMoon, makeClouds } from './atmosphere.js';
import { makeHeightFog } from './fog.js';
import { makePostFX } from './postfx.js';
import { GodRaysPass } from './godrays.js';

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Number(new URLSearchParams(location.search).get('dpr')) || 2));   // ?dpr=1 for lighter GPU load
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Moon and every shadow caster are static: draw the shadow map once, not every frame.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('app').appendChild(renderer.domElement);

// ---------- scene: three's fog only switches the fog path on; fog.js does the work ----------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.3, 900);
camera.position.set(4, 2.2, 16.5);

// ---------- blood moon ----------
const MOON = new THREE.Vector3(-115, 86, -220);
const moonDir = MOON.clone().normalize();
const fog = makeHeightFog({ moonDir, base: 0x3a3a4a, glow: 0x8c1610 });

scene.add(new THREE.HemisphereLight(0x2c3044, 0x0a0809, 1.0));
const moonLight = new THREE.DirectionalLight(0xff5040, 2.2);
moonLight.position.copy(moonDir).multiplyScalar(120);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 260 });
moonLight.shadow.bias = -0.0008;
moonLight.shadow.normalBias = 0.04;
scene.add(moonLight, moonLight.target);
// cold rim from the far side: Coppola's red key against a blue-black fill
const fill = new THREE.DirectionalLight(0x3c4c70, 0.35);
fill.position.set(60, 30, 90);
scene.add(fill);

// ---------- world ----------
scene.add(fog.makeSky());
const moon = makeMoon(MOON, { disc: new THREE.Color(0xe8180c).multiplyScalar(1.25), rim: 0xff3020, halo: 0xa01810, rimOpacity: 0.5, haloOpacity: 0.32, haloScale: 150 });
moon.userData.noRays = true;   // the shaft source stands in for it
scene.add(moon);
const clouds = makeClouds(rng(99));
clouds.group.traverse((o) => { if (o.isSprite) o.material.color.set(0x1a0f12); });
scene.add(clouds.group);

// ---------- the Pearl takes a seat: a rough drum in place of one monolith, the orb above it ----------
const PEARL_SEAT = 3;   // across the ring from the opening view, so it faces the camera
let pearl;
function pearlSeat() {
  const g = new THREE.Group();
  g.name = 'pearl-seat';
  // stepped footing like the monoliths', a rough drum on top
  const footing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 1.9), M.stoneDark);
  footing.position.y = 0.12;
  const plinth = makePlinth({ radius: 0.8, height: 0.6, seed: 8 });
  plinth.position.y = 0.295;
  for (const o of [footing, plinth]) o.castShadow = o.receiveShadow = true;
  pearl = makeOrb({ ...CHARACTERS.pearl, radius: 0.6, seed: 3 });
  pearl.group.position.y = plinth.position.y + plinth.userData.top;
  g.add(footing, plinth, pearl.group);
  return g;
}
const council = buildCouncil({ ...COUNCIL, seatOverrides: { [PEARL_SEAT]: pearlSeat } });
scene.add(council.group);
fog.apply(scene);
const updatables = [fog, clouds, ...council.updatables, pearl];

// ---------- camera: slow orbit around the stones, plus the council's shots ----------
const rig = makeCameraRig(camera, renderer.domElement, {
  position: camera.position.clone(),
  target: council.focus,
  limits: { minDistance: 7, maxDistance: 19.5, maxPolarAngle: Math.PI / 2 - 0.02 },   // stay inside the treeline
  idleSpeed: 0.026,
});
updatables.push(rig);

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SHOTS = {
  /** Push in on one seat: low, from across the altar, aimed where the accused stands. */
  accuse(i) {
    const { angle: a } = council.seats[i];
    const out = V(Math.sin(a), 0, Math.cos(a)), side = V(Math.cos(a), 0, -Math.sin(a));
    const seat = out.clone().multiplyScalar(council.ringRadius);
    const pos = seat.clone().addScaledVector(out, -6.2).addScaledVector(side, 1.8).setY(1.25);
    const look = seat.clone().addScaledVector(out, -0.8).addScaledVector(side, 0.5).setY(1.9);
    return rig.shot(pos, look, { time: 0.8 });
  },
  /** Night falls: from across the ring, tilt up over the stones to the moon. */
  moon() {
    const pos = V(-moonDir.x, 0, -moonDir.z).normalize().multiplyScalar(10).setY(1.3);
    return rig.shot(pos, pos.clone().addScaledVector(moonDir, 25), { time: 1.1 });
  },
  /** The victim is chosen: low behind the slab, the stone and the moon beyond it. */
  altar: () => rig.shot(V(1.9, 1.35, 3.6), V(-0.5, 1.3, -1.0), { time: 1.0 }),
  /** Face to face with the orb: close, a little below its eyes. */
  orb() {
    const p = pearl.body.getWorldPosition(new THREE.Vector3());
    const toward = V(-p.x, 0, -p.z).normalize();
    const side = V(toward.z, 0, -toward.x);
    return rig.shot(p.clone().addScaledVector(toward, 3.2).addScaledVector(side, -0.6).setY(p.y - 0.15), p.clone().addScaledVector(side, -0.1), { time: 0.9 });
  },
  free: () => rig.free(),
};
let accused = -1;
const accuse = (i) => SHOTS.accuse((accused = i));

// click a stone to accuse it (a click, not the end of a drag)
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  let o = ray.intersectObjects(council.seats.map((s) => s.group), true)[0]?.object;
  while (o && o.userData.seat === undefined) o = o.parent;
  if (o) accuse(o.userData.seat);
});

// shot buttons + keys: 1 accuse (next seat) · 2 night falls · 3 the altar · 4 the orb · 0 / esc free
const run = { accuse: () => accuse((accused + 1) % council.seats.length), moon: SHOTS.moon, altar: SHOTS.altar, orb: SHOTS.orb, free: SHOTS.free };
document.querySelectorAll('#shots [data-shot]').forEach((b) => b.addEventListener('click', () => run[b.dataset.shot]()));
addEventListener('keydown', (e) => {
  const k = { 1: 'accuse', 2: 'moon', 3: 'altar', 4: 'orb', 0: 'free', Escape: 'free' }[e.key];
  if (k) run[k]();
});

// who sits in the orb's seat: re-skin it live, like the orbs page · keys are initials, or a character's own `key`
const castRow = document.getElementById('cast');
const castKeys = {};
function seat(id) {
  const c = CHARACTERS[id];
  pearl.setStone(c.stone);
  pearl.setEyes(c.eyes);
  for (const b of castRow.children) b.setAttribute('aria-pressed', String(b.dataset.c === id));
}
for (const id of Object.keys(CHARACTERS)) {
  const key = (CHARACTERS[id].key ?? id[0]).toUpperCase();
  castKeys[key.toLowerCase()] = id;
  const b = document.createElement('button');
  b.dataset.c = id;
  b.innerHTML = `<kbd>${key}</kbd>${CHARACTERS[id].title.replace('The ', '')}`;
  b.addEventListener('click', () => seat(id));
  castRow.appendChild(b);
}
addEventListener('keydown', (e) => { if (castKeys[e.key.toLowerCase()]) seat(castKeys[e.key.toLowerCase()]); });
const startAs = new URLSearchParams(location.search).get('c');
seat(CHARACTERS[startAs] ? startAs : 'pearl');
document.querySelector('#nav a').addEventListener('click', (e) => {
  e.preventDefault();
  rig.depart(moonDir, e.currentTarget.href);
});
rig.arrive(moonDir);

// ---------- post: shafts through the branches; no AO — it would print crevice shadows through the fog ----------
const rays = new GodRaysPass(scene, camera, MOON);
const fx = makePostFX(renderer, scene, camera, { ao: false, bloomStrength: 0.35, bloomRadius: 0.6, bloomThreshold: 0.85, extraPasses: [rays] });

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  pearl.lookAt(camera.position);   // it watches you
  for (const u of updatables) u.update(dt);
  fx.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fx.setSize(innerWidth, innerHeight);
});
Object.assign(window, { __cam: camera, __ctl: rig.controls, __rig: rig, __shots: SHOTS, __fx: fx, __scene: scene, __renderer: renderer, __fog: fog.uniforms, __rays: rays, __pearl: pearl, __seat: seat });
console.log('pearl council ready:', fx.mode);
