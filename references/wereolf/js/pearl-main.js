import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { makeOrb } from './orb.js';
import { makePlinth } from './plinth.js';
import { makeStoneMaterial, STONES } from './stone.js';
import { CHARACTERS } from './characters.js';
import { makePostFX } from './postfx.js';
import { rng, range } from './rng.js';

/* ------------------------------------------------------------------ *
 * Orb look-dev stage, framed after the Pearl reference: one orb over a
 * rough plinth, warm key from the front-left, a hot rim on the right,
 * ruins melting into the dark behind. Switch characters live (the hero
 * orb is re-skinned in place) or line them all up.
 * ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Number(params.get('dpr')) || 2));   // ?dpr=1 for lighter GPU load
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0a09);
scene.fog = new THREE.Fog(0x0b0a09, 5, 24);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio(), 0.04).texture;
scene.environmentIntensity = 0.5;

/** Reflection-only studio: black room, one big warm softbox upper-right, a faint card front-left. */
function studio() {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x020202);
  const card = (w, h, color, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.copy(pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  card(5, 4, new THREE.Color(0xffe8d0).multiplyScalar(2.2), new THREE.Vector3(4.8, 4.1, 1.45));   // behind the key light, so glossy stones show one highlight, not two
  card(3, 3, new THREE.Color(0x8a7c70).multiplyScalar(0.5), new THREE.Vector3(-5, 1, 4));
  card(8, 1.5, new THREE.Color(0x2a2420), new THREE.Vector3(0, -3, 0));   // dim floor bounce
  return s;
}

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 60);

// ---------- light: warm key front-left, hot rim back-right, faint cool bounce ----------
const key = new THREE.DirectionalLight(0xffeedd, 2.0);
key.position.set(4.0, 3.4, 1.2);
const fillL = new THREE.DirectionalLight(0xc8c0b8, 0.3);   // just enough to read the shadow side
fillL.position.set(-4, 1, 3);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 15 });
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.02;
const rim = new THREE.DirectionalLight(0xfff0e0, 1.6);
rim.position.set(2.5, 4.5, -6);   // high and well behind: its glint stays on the silhouette, and it never grazes the floor
const bounce = new THREE.HemisphereLight(0x2a2c34, 0x140f0b, 0.12);
scene.add(key, rim, bounce, fillL);

// ---------- set: ground, plinth, ruins in the dark ----------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), makeStoneMaterial({ ...STONES.plinth, mottleP: { scale: 0.7, amount: 0.35, light: 0.15, grain: 0.1 }, surface: { ...STONES.plinth.surface, rough: [0.96, 1.0] } }));
ground.rotation.x = -Math.PI / 2;
ground.material.color.setScalar(0.4);   // same granite, in the dark
ground.material.userData.stone.uStoneBump.value = 0;   // flat: at grazing light the cheap bump ripples across a plane this size
ground.receiveShadow = true;
scene.add(ground);

function ruins() {
  const g = new THREE.Group();
  const mat = makeStoneMaterial(STONES.plinth, { flatShading: true });
  const r = rng(21);
  for (let i = 0; i < 16; i++) {
    const a = range(r, -1.1, 1.1), d = range(r, 9, 17);
    const h = range(r, 1.5, 5.5), w = range(r, 0.5, 1.6);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, range(r, 0.5, 1.2)), mat);
    m.position.set(Math.sin(a) * d, h / 2, -Math.cos(a) * d);
    m.rotation.set(range(r, -0.04, 0.04), range(r, -0.5, 0.5), range(r, -0.06, 0.06));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
scene.add(ruins());

// ---------- hero ----------
const start = CHARACTERS[params.get('c')] ? params.get('c') : 'pearl';
const heroPlinth = makePlinth({ seed: 4 });
scene.add(heroPlinth);
const hero = makeOrb({ stone: CHARACTERS[start].stone, eyes: CHARACTERS[start].eyes, hq: params.has('hq') });
hero.group.position.y = heroPlinth.userData.top;
scene.add(hero.group);
const ORB_Y = heroPlinth.userData.top + hero.radius + 0.1;

// ---------- lineup: every character on its own plinth, in tiered rows of five ----------
const lineup = new THREE.Group();
lineup.visible = false;
const PER_ROW = 5;
const cast = Object.entries(CHARACTERS).map(([id, c], i) => {
  const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
  const x = (col - (PER_ROW - 1) / 2) * 2.1 + row * 1.05;   // back rows sit in the gaps
  const pl = makePlinth({ seed: 30 + i, radius: 0.85, height: 0.45 + row * 1.0 });   // and stand taller, so nobody hides
  pl.position.set(x, 0, -Math.abs(x) * 0.25 - row * 2.6);
  const o = makeOrb({ stone: c.stone, eyes: c.eyes, radius: 0.6, seed: i + 2 });
  o.group.position.set(x, pl.userData.top, pl.position.z);
  lineup.add(pl, o.group);
  return { id, orb: o };
});
scene.add(lineup);

// ---------- camera ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 22;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
const VIEWS = {
  hero:   { fog: [5, 24], pos: new THREE.Vector3(-0.55, 1.15, 4.3), target: new THREE.Vector3(0.25, ORB_Y - 0.05, 0) },
  lineup: { pos: new THREE.Vector3(0.5, 2.8, 15.5), target: new THREE.Vector3(0.5, 1.4, -1.8), fog: [12, 40] },
};
function frame(v) { camera.position.copy(v.pos); controls.target.copy(v.target); controls.update(); }

// the hero's face turns off to camera-right, as in the reference; lineup orbs watch the viewer
const heroGaze = new THREE.Vector3(1.6, 1.1, 4.6);
hero.lookAt(heroGaze);

// ---------- post: bloom for the eyes; ?dof adds bokeh (soft ruins, but it haloes the orb's silhouette) ----------
const bokeh = new BokehPass(scene, camera, { focus: 4.3, aperture: 0.0022, maxblur: 0.009 });
const fx = makePostFX(renderer, scene, camera, { ao: false, bloomStrength: 0.3, bloomRadius: 0.35, bloomThreshold: 0.95, extraPasses: params.has('dof') ? [bokeh] : [] });

// ---------- UI ----------
const ui = document.getElementById('cast');
let mode = 'hero', current = start;
function show(id) {
  current = id;
  const c = CHARACTERS[id];
  hero.setStone(c.stone);
  hero.setEyes(c.eyes);
  document.getElementById('name').textContent = `${String(Object.keys(CHARACTERS).indexOf(id) + 6).padStart(2, '0')} — ${c.title}`;
  document.getElementById('mood').textContent = c.mood;
  setMode('hero');
}
function setMode(m) {
  mode = m;
  lineup.visible = m === 'lineup';
  [scene.fog.near, scene.fog.far] = VIEWS[m].fog;   // the lineup stands further back: keep it out of the murk
  hero.group.visible = heroPlinth.visible = m === 'hero';
  frame(VIEWS[m]);
  bokeh.uniforms.focus.value = camera.position.distanceTo(VIEWS[m].target);
  if (m === 'lineup') { document.getElementById('name').textContent = 'The Orbs'; document.getElementById('mood').textContent = 'Stone / Eyes / Float'; }
  for (const b of ui.querySelectorAll('button')) b.setAttribute('aria-pressed', String(m === 'hero' ? b.dataset.c === current : b.dataset.c === 'lineup'));
}
const ids = Object.keys(CHARACTERS);
[...ids, 'lineup'].forEach((id, i) => {
  const b = document.createElement('button');
  b.dataset.c = id;
  b.innerHTML = `<kbd>${id === 'lineup' ? 'L' : (i + 1) % 10}</kbd>${id === 'lineup' ? 'lineup' : CHARACTERS[id].title.replace('The ', '')}`;
  b.addEventListener('click', () => (id === 'lineup' ? setMode('lineup') : show(id)));
  ui.appendChild(b);
});
addEventListener('keydown', (e) => {
  if (e.key === 'l' || e.key === 'L') setMode('lineup');
  if (!/^[0-9]$/.test(e.key)) return;
  const i = (Number(e.key) + 9) % 10;   // 1…9 then 0 for the tenth
  if (ids[i]) show(ids[i]);
});
show(start);
if (params.get('mode') === 'lineup') setMode('lineup');

// ---------- loop ----------
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (mode === 'hero') hero.update(dt);
  else for (const c of cast) { c.orb.lookAt(camera.position); c.orb.update(dt); }
  controls.update();
  fx.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fx.setSize(innerWidth, innerHeight);
});
Object.assign(window, { __cam: camera, __ctl: controls, __scene: scene, __renderer: renderer, __hero: hero, __cast: cast, __key: key, __rim: rim, __bokeh: bokeh, __show: show, __setMode: setMode, STONES, CHARACTERS });
console.log('orbs ready:', fx.mode);
