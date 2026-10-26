import * as THREE from 'three';
import { rng } from './rng.js';
import { makeCameraRig } from './camera.js';
import { buildVillage } from './village.js';
import { makeSky, makeMoon, makeClouds, makeGroundMist } from './atmosphere.js';
import { makePostFX } from './postfx.js';

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Moon and every shadow caster are static: draw the shadow map once, not every frame.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.getElementById('app').appendChild(renderer.domElement);

// ---------- scene & fog ----------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x555c67, 0.0065);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 760);
camera.position.set(0, 12, 44);

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x6b7684, 0x2a2f36, 2.4));
const moonDir = new THREE.DirectionalLight(0xd6e4f7, 1.9);
moonDir.position.set(-110, 84, -175);
moonDir.castShadow = true;
moonDir.shadow.mapSize.set(2048, 2048);
Object.assign(moonDir.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 400 });
moonDir.shadow.bias = -0.0012;
moonDir.shadow.normalBias = 0.05;
scene.add(moonDir);
// Cool sky bounce so facades turned away from the moon still read as concrete.
const bounce = new THREE.DirectionalLight(0x8fa2bd, 0.5);
bounce.position.set(70, 34, 95);
scene.add(bounce);
const warmFill = new THREE.PointLight(0xffb877, 6, 30, 2);   // hearth-glow over the plaza
warmFill.position.set(0, 6, 0);
scene.add(warmFill);

// ---------- world ----------
const atmosR = rng(99);
scene.add(makeSky());
scene.add(makeMoon(new THREE.Vector3(-110, 84, -175)));
const clouds = makeClouds(atmosR);
scene.add(clouds.group);
const mist = makeGroundMist(atmosR);
scene.add(mist.group);

const village = buildVillage();
scene.add(village.group);
const updatables = [clouds, mist, ...village.updatables];

// ---------- camera: slow orbit when idle; scene changes go through the moon ----------
const rig = makeCameraRig(camera, renderer.domElement, {
  position: camera.position.clone(),
  target: new THREE.Vector3(0, 3, 0),
  limits: { minDistance: 16, maxDistance: 110, maxPolarAngle: Math.PI / 2 - 0.04 },
  idleSpeed: 0.034,
});
updatables.push(rig);
const skyDir = new THREE.Vector3(-110, 84, -175).normalize();
document.querySelector('#nav a').addEventListener('click', (e) => {
  e.preventDefault();
  rig.depart(skyDir, e.currentTarget.href);
});
rig.arrive(skyDir);

// ---------- post-processing ----------
const fx = makePostFX(renderer, scene, camera);

// ---------- loop ----------
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  for (const u of updatables) u.update(dt);
  fx.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fx.setSize(innerWidth, innerHeight);
});
Object.assign(window, { __cam: camera, __ctl: rig.controls, __rig: rig, __fx: fx, __renderer: renderer });
console.log('scene ready:', fx.mode, renderer.domElement.width + 'x' + renderer.domElement.height, 'objects:', scene.children.length);
