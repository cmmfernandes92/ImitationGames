import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, range } from './rng.js';
import { makeCameraRig } from './camera.js';
import { makeOrb } from './orb.js';
import { makePlinth } from './plinth.js';
import { STONES } from './stone.js';
import { CHARACTERS } from './characters.js';
import { makeMoon, makeClouds } from './atmosphere.js';
import { makeHeightFog } from './fog.js';
import { makeTree } from './trees.js';
import { makeRidge } from './terrain.js';
import { buildSeerRoom, ROOM, windowOutline } from './seer-room.js';
import { makeCrystalBall } from './crystal-ball.js';
import { AirPass, GradePass, makeFlames, makeDust } from './seer-fx.js';

/* ------------------------------------------------------------------ *
 * The seer's vigil: night, alone in the stone house, the orb who is the
 * seer floats before the crystal ball and decides whose role to look at.
 *
 * Light script: cold moon through the octagonal window behind the orb
 * (rim + a beam of dusty air), the ball's violet from below on its face,
 * the fire's orange from the side, a lantern by the window, a candle by the bed.
 * The visible moon and the beam's direction are cheated apart, as in
 * film: the disc sits in the window, the light comes in steeper.
 * ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);
const MAX_DPR = Math.min(devicePixelRatio, Number(params.get('dpr')) || 1.5);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
let dpr = MAX_DPR;
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;   // the house is still: shadows are drawn once
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0);   // switches the fog path on; fog.js patches only the outside

const camera = new THREE.PerspectiveCamera(44, innerWidth / innerHeight, 0.05, 900);

// ---------- directions ----------
const W = ROOM.window;
const WIN = new THREE.Vector3(W.cx, W.cy, ROOM.z[0] - ROOM.wall / 2);
const MOON_DIR = new THREE.Vector3(0.17, 0.17, -1).normalize();        // where the disc sits
const LIGHT_FROM = new THREE.Vector3(0.3, 0.62, -1).normalize();      // where the moonlight comes from

// ---------- outside: moon, mountain, pines in a cold fog ----------
const outside = new THREE.Group();
outside.name = 'outside';
const fog = makeHeightFog({
  moonDir: MOON_DIR, base: 0x0a0e16, glow: 0x27324a,
  density: 0.012, falloff: 0.03, pool: 0.05, poolFalloff: 0.16, floor: -13, haze: 0.0012, bankRange: 120,
});
scene.add(fog.makeSky({ top: 0x03050a, horizon: 0x141a26 }));
const moon = makeMoon(MOON_DIR.clone().multiplyScalar(300), { disc: new THREE.Color(0xdce6f8).multiplyScalar(1.5), rim: 0xb8cae8, halo: 0x4a5a80, rimOpacity: 0.35, haloOpacity: 0.16, haloScale: 70 });
outside.add(moon);
{
  const r = rng(5);
  // stars, thin above the haze
  const n = 900, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = range(r, -1.4, 1.4), e = Math.asin(range(r, 0.06, 0.95));
    p.set([Math.sin(a) * Math.cos(e) * 380, Math.sin(e) * 380, -Math.cos(a) * Math.cos(e) * 380], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9aa8c8, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7, depthWrite: false }));
  stars.userData.noRays = true;
  outside.add(stars);

  // the mountain: one dark near peak, a paler range behind
  outside.add(makeRidge(r, { width: 240, height: 50, peaks: 2, distance: 290, angle: Math.PI + 0.08, tone: 0.05 }));
  for (const [a, d, h, t] of [[Math.PI - 0.4, 340, 48, 0.3], [Math.PI + 0.45, 330, 44, 0.35], [Math.PI + 0.12, 400, 40, 0.5]]) {
    outside.add(makeRidge(r, { width: 300, height: h, peaks: 4, distance: d, angle: a, tone: t }));
  }
  // the house stands high: a slope falls from under the window to a valley of firs
  const VALLEY = -13;
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = VALLEY;
  // from just under the sill outside (z −5, y −0.8) down to the valley floor 45 m out
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(160, Math.hypot(45, VALLEY + 0.8)), groundMat);
  slope.rotation.x = -Math.PI / 2 - Math.atan2(-(VALLEY + 0.8), 45);
  slope.position.set(0, (VALLEY - 0.8) / 2, ROOM.z[0] - 1 - 22.5);
  outside.add(ground, slope);
  const byMat = new Map();
  for (let i = 0; i < 700; i++) {
    const a = range(r, -1.2, 1.2), d = Math.sqrt(range(r, 32 ** 2, 230 ** 2));
    const t = makeTree(r, r() < 0.6 ? 'spruce' : 'fir');
    t.position.set(Math.sin(a) * d, VALLEY, ROOM.z[0] - Math.cos(a) * d);
    t.scale.setScalar(range(r, 0.55, 0.95));
    t.updateMatrix();
    for (const part of t.children) {
      if (!byMat.has(part.material)) byMat.set(part.material, []);
      byMat.get(part.material).push(part.geometry.applyMatrix4(t.matrix));
    }
  }
  for (const [mat, geos] of byMat) outside.add(new THREE.Mesh(mergeGeometries(geos), mat));
}
const clouds = makeClouds(rng(41), 14);
clouds.group.traverse((o) => { if (o.isSprite) o.material.color.set(0x1c2230); });
outside.add(clouds.group);
// the outside does not reflect the room's environment (it would glow with the fire)
outside.traverse((o) => { if (o.material?.isMeshStandardMaterial) o.material.envMapIntensity = 0; });
scene.add(outside);
fog.apply(outside);

// ---------- the room ----------
const room = buildSeerRoom();
scene.add(room.group);

// ---------- environment: what glossy things reflect (a dark room, a cold window, the fire) ----------
{
  const env = new THREE.Scene();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 9), new THREE.MeshBasicMaterial({ color: 0x0b0908, side: THREE.BackSide }));
  shell.position.set(0, 0.7, 0.5);
  const win = new THREE.Mesh(new THREE.CircleGeometry(1.25, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.42, 0.62) }));
  win.position.set(W.cx, W.cy - 1.2, ROOM.z[0] + 0.05);
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.9, 0.3) }));
  fire.position.set(ROOM.x[1] - 0.05, ROOM.fire.y - 1.2, ROOM.fire.z);
  fire.rotation.y = -Math.PI / 2;
  env.add(shell, win, fire);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02, 0.1, 50).texture;
  scene.environmentIntensity = 0.5;
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x223048, 0x0c0907, 0.5));
const moonLight = new THREE.DirectionalLight(0xa8bce8, 2.6);
moonLight.target.position.set(0.2, 0, -1.2);
moonLight.position.copy(moonLight.target.position).addScaledVector(LIGHT_FROM, 25);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 5, far: 45 });
moonLight.shadow.bias = -0.0005;
moonLight.shadow.normalBias = 0.03;
moonLight.shadow.radius = 3;
scene.add(moonLight, moonLight.target);

const fireLight = new THREE.PointLight(0xff8a40, 14, 0, 2);
fireLight.position.copy(ROOM.fire).add(new THREE.Vector3(-0.45, 0.15, 0));
fireLight.castShadow = true;
fireLight.shadow.mapSize.set(512, 512);
fireLight.shadow.bias = -0.002;
fireLight.shadow.radius = 4;
scene.add(fireLight);
const flames = makeFlames(4, { width: 0.42, height: 0.62 });
flames.group.position.set(ROOM.x[1] - 0.4, 0.38, ROOM.fire.z);
scene.add(flames.group);

// moonlight off the deep sill, rimming the seer from behind
const rimLight = new THREE.PointLight(0x9ab0e8, 4.5, 0, 2);
rimLight.position.set(ROOM.seat.x + 0.45, 1.75, ROOM.z[0] + 0.8);
scene.add(rimLight);

// a candle on the shelf keeps the bed corner from falling to black
const candleLight = new THREE.PointLight(0xffa860, 1.6, 0, 2);
candleLight.position.copy(ROOM.candle).add(new THREE.Vector3(0.12, 0.08, 0));
scene.add(candleLight);
const candleFlame = makeFlames(1, { width: 0.05, height: 0.085 });
candleFlame.group.position.copy(ROOM.candle);
scene.add(candleFlame.group);

const lanternLight = new THREE.PointLight(0xffb062, 3.5, 0, 2);
lanternLight.position.copy(ROOM.lantern).add(new THREE.Vector3(0, 0, 0.12));
scene.add(lanternLight);

// ---------- the ball on the table ----------
const ball = makeCrystalBall({ radius: 0.16, noise: fog.uniforms.uFogNoise.value, winPos: WIN, firePos: ROOM.fire, lampPos: ROOM.lantern });
ball.group.position.set(ROOM.table.x + 0.08, room.tableTop, ROOM.table.z - 0.02);
// turn the cradle so a short prong, not a tall one, stands between the ball and the camera side
{
  const away = new THREE.Vector3().subVectors(ball.group.position, ROOM.seat).setY(0).normalize();
  ball.group.rotation.y = Math.atan2(-away.z, away.x) - Math.PI;
}
scene.add(ball.group);
const ballCenter = ball.ball.getWorldPosition(new THREE.Vector3());
ball.group.updateMatrixWorld(true);
ball.ball.getWorldPosition(ballCenter);

// ---------- the seer: an orb on a low drum behind the table ----------
// the plinth granite, its pores calmed: under the raking moonlight they read as salt
const seatStone = { ...STONES.plinth, pits: { scale: 45, amount: 0.35, threshold: 0.65 }, relief: { ...STONES.plinth.relief, pits: 0.0015 } };
const seat = makePlinth({ radius: 0.42, height: 0.5, seed: 6, stone: seatStone });
seat.position.copy(ROOM.seat);
scene.add(seat);
const startAs = CHARACTERS[params.get('c')] ? params.get('c') : 'amethyst';
const seer = makeOrb({ ...CHARACTERS[startAs], radius: 0.4, seed: 5 });
seer.group.position.copy(ROOM.seat).setY(seat.userData.top);
scene.add(seer.group);

// ---------- air: the moonbeam, dust in it ----------
const outline = windowOutline();
const wallZ = [ROOM.z[0] - ROOM.window.inset, ROOM.z[0] - ROOM.wall];   // the innermost opening: the aperture the moonlight passes
const L = LIGHT_FROM.clone().negate();
const dust = makeDust({ box: [[-2.5, 0.1, -4], [3, 3.6, 3]], outline, lightDir: L, wallZ });
scene.add(dust.points);

// ---------- camera ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HOME = { pos: V(-0.25, 1.05, 4.55), look: V(0.15, 1.45, -1.8) };
camera.position.copy(HOME.pos);
const rig = makeCameraRig(camera, renderer.domElement, {
  position: HOME.pos, target: HOME.look,
  // at full distance these keep the camera inside the walls and under the beams
  limits: { minDistance: 1.5, maxDistance: 6.6, minPolarAngle: 1.3, maxPolarAngle: 1.75, minAzimuthAngle: -0.55, maxAzimuthAngle: 0.5 },
  idleSpeed: 0.012, idleSway: 0.12,
});

const seerPos = () => seer.body.getWorldPosition(new THREE.Vector3());
const SHOTS = {
  /** The house at night: wide and low from the door side, the window and the moon behind the seer. */
  vigil: () => rig.free({ time: 1.2 }),
  /** Face to face: from just past the ball, so the seer looks almost into the lens; the ball soft in the foreground. */
  seer() {
    const p = seerPos();
    const toBall = ballCenter.clone().sub(p).setY(0).normalize();
    const dir = toBall.multiplyScalar(0.6).add(V(0, 0, 0.45)).normalize();
    return rig.shot(p.clone().addScaledVector(dir, 2.1).setY(p.y + 0.08), V(p.x + 0.12, p.y - 0.02, p.z), { time: 1.0 });
  },
  /** Into the ball: close behind it, on the line from the seer, a little aside so both read — ball left, eyes right. */
  ball() {
    const c = ballCenter, p = seerPos();
    const away = c.clone().sub(p).setY(0).normalize();
    const side = V(-away.z, 0, away.x);
    const pos = c.clone().addScaledVector(away, 0.85).addScaledVector(side, -0.4).setY(c.y + 0.3);
    return rig.shot(pos, c.clone().lerp(p, 0.42).setY(c.y + 0.06), { time: 1.1 });
  },
  /** The moon: low, nearly on the line from the moon through the seer, so the disc rises over its shoulder. */
  moon() {
    const p = seerPos();
    const side = new THREE.Vector3().crossVectors(MOON_DIR, V(0, 1, 0)).normalize();
    const pos = p.clone().addScaledVector(MOON_DIR, -2.4).addScaledVector(side, 0.3).add(V(0, 0.32, 0));   // above the line: the seer sinks below the moon
    return rig.shot(pos, p.clone().addScaledVector(MOON_DIR, 1.2).add(V(0, 0.05, 0)), { time: 1.2 });
  },
  free: () => rig.free(),
};

// ---------- scrying: the seer bends to the ball, it wakes ----------
let scrying = false;
const SCRY_EYES = { color: '#c49cff', core: '#f8f0ff', light: '#b48cff' };
let eyeMix = 0;
let baseEyes = seer.eyes;
const _ca = new THREE.Color(), _cb = new THREE.Color();
const lerpHex = (a, b, t) => '#' + _ca.set(a).lerp(_cb.set(b), t).getHexString();
function applyEyes() {
  const e = baseEyes;
  seer.setEyes({
    ...e,
    color: lerpHex(e.color, SCRY_EYES.color, eyeMix),
    core: lerpHex(e.core, SCRY_EYES.core, eyeMix),
    intensity: e.intensity * (1 + eyeMix * 0.4),
    light: { ...e.light, color: lerpHex(e.light.color, SCRY_EYES.light, eyeMix), intensity: e.light.intensity + eyeMix * 0.08 },
  });
}
function scry(on = !scrying) {
  scrying = on;
  ball.glow = on ? 1 : 0.35;
  document.querySelector('[data-shot="scry"]')?.setAttribute('aria-pressed', String(on));
  if (on) SHOTS.ball();
}

// ---------- gaze: mostly the ball; now and then the moon, or you ----------
const gaze = { target: ballCenter.clone(), until: 6, what: 'ball' };
const moonPoint = WIN.clone().addScaledVector(MOON_DIR, 30);
function pickGaze(dt) {
  if (scrying) { gaze.what = 'ball'; gaze.target.copy(ballCenter); return; }
  if ((gaze.until -= dt) > 0) {
    if (gaze.what === 'you') gaze.target.copy(camera.position);
    return;
  }
  const r = Math.random();
  if (gaze.what !== 'ball') { gaze.what = 'ball'; gaze.until = range(Math.random, 6, 12); }
  else if (r < 0.4) { gaze.what = 'moon'; gaze.until = range(Math.random, 2, 3.5); }
  else { gaze.what = 'you'; gaze.until = range(Math.random, 1.8, 3); }
  gaze.target.copy(gaze.what === 'ball' ? ballCenter : gaze.what === 'moon' ? moonPoint : camera.position);
}

// ---------- ui ----------
const lookAtBall = (shot) => () => { gaze.what = 'ball'; gaze.until = 8; gaze.target.copy(ballCenter); return shot(); };
const run = { vigil: SHOTS.vigil, seer: lookAtBall(SHOTS.seer), ball: lookAtBall(SHOTS.ball), moon: SHOTS.moon, scry: () => scry(), free: SHOTS.free };
document.querySelectorAll('#shots [data-shot]').forEach((b) => b.addEventListener('click', () => run[b.dataset.shot]()));
addEventListener('keydown', (e) => {
  const k = { 1: 'vigil', 2: 'seer', 3: 'ball', 4: 'moon', s: 'scry', S: 'scry', 0: 'free', Escape: 'free' }[e.key];
  if (k) run[k]();
});
const castRow = document.getElementById('cast');
const castKeys = {};
function cast(id) {
  const c = CHARACTERS[id];
  seer.setStone(c.stone);
  baseEyes = c.eyes;
  applyEyes();
  for (const b of castRow.children) b.setAttribute('aria-pressed', String(b.dataset.c === id));
}
for (const id of Object.keys(CHARACTERS)) {
  const key = (CHARACTERS[id].key ?? id[0]).toUpperCase();
  if (key === 'S') continue;
  castKeys[key.toLowerCase()] = id;
  const b = document.createElement('button');
  b.dataset.c = id;
  b.innerHTML = `<kbd>${key}</kbd>${CHARACTERS[id].title.replace('The ', '')}`;
  b.addEventListener('click', () => cast(id));
  castRow.appendChild(b);
}
addEventListener('keydown', (e) => { if (e.key !== 's' && e.key !== 'S' && castKeys[e.key.toLowerCase()]) cast(castKeys[e.key.toLowerCase()]); });
cast(startAs);
rig.arrive(MOON_DIR);

// ---------- post: scene (+depth) → air → bloom → tonemap → grade ----------
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const air = new AirPass(camera, { outline, lightDir: L, wallZ, noise: fog.uniforms.uFogNoise.value });
composer.addPass(air);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.6, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new GradePass();
composer.addPass(grade);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(dpr);
  composer.setSize(innerWidth, innerHeight);
}
resize();
addEventListener('resize', resize);

// air glows: fire, ball, lantern
const [gFire, gBall, gLantern] = air.glows;
gFire.pos.copy(fireLight.position);
gBall.pos.copy(ballCenter);
gLantern.pos.copy(lanternLight.position);
gFire.radius = 2.4;
gBall.radius = 1.1;
gLantern.radius = 0.8;

// ---------- loop ----------
const flick = (t) => 0.78 + 0.12 * Math.sin(t * 7.3) + 0.07 * Math.sin(t * 13.1 + 1.3) + 0.05 * Math.sin(t * 23.7 + 0.4);
const updatables = [fog, clouds, rig, seer, ball, dust];
let last = performance.now(), t = 0;
let slow = 0, fast = 0;   // adaptive resolution: seconds spent over / under budget
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  t += dt;

  pickGaze(dt);
  seer.lookAt(gaze.target);
  eyeMix += ((scrying ? 1 : 0) - eyeMix) * (1 - Math.exp(-dt * 1.5));
  if (Math.abs(eyeMix - (scrying ? 1 : 0)) > 1e-3) applyEyes();

  const f = flick(t);
  fireLight.intensity = 14 * f;
  lanternLight.intensity = 3.5 * (0.95 + 0.05 * Math.sin(t * 9.1));
  room.ember.emissiveIntensity = 1.4 + f * 0.6;
  ball.uniforms.uFire.value = f;
  gFire.color.setRGB(0.05, 0.016, 0.004).multiplyScalar(f);
  gBall.color.setRGB(0.007, 0.004, 0.018).multiplyScalar(0.3 + ball.uniforms.uGlow.value * 0.8);
  gLantern.color.setRGB(0.006, 0.003, 0.001);

  for (const u of updatables) u.update(dt);
  flames.update(dt, camera);
  candleFlame.update(dt, camera);
  candleLight.intensity = 1.6 * (0.9 + 0.1 * Math.sin(t * 11.3 + 2) * Math.sin(t * 4.1));
  composer.render(dt);

  // adaptive resolution: back off when frames run long, recover slowly
  if (dt > 0.034) { slow += dt; fast = 0; } else if (dt < 0.02) { fast += dt; slow = 0; }
  if (slow > 1.5 && dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.85); slow = 0; resize(); }
  if (fast > 4 && dpr < MAX_DPR) { dpr = Math.min(MAX_DPR, dpr * 1.12); fast = 0; resize(); }
});

Object.assign(window, {
  __cam: camera, __ctl: rig.controls, __rig: rig, __shots: SHOTS, __scene: scene, __renderer: renderer,
  __fog: fog.uniforms, __air: air, __ball: ball, __seer: seer, __bloom: bloom, __grade: grade, __scry: scry, __cast: cast,
  __lights: { moonLight, fireLight, lanternLight, rimLight, candleLight }, __room: room, __dpr: () => dpr, __gaze: gaze,
});
console.log('seer ready');
