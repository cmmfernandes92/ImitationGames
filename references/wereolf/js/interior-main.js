import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { rng } from './rng.js';
import { buildInterior } from './interior.js';
import { makeSky, makeMoon, makeClouds } from './atmosphere.js';
import { makeMountainRange } from './terrain.js';
import { makePostFX } from './postfx.js';

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('app').appendChild(renderer.domElement);

// ---------- scene & fog: thin enough to leave the room alone, thick enough to dissolve the village ----------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x3b4149, 0.011);

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 600);
camera.position.set(0.9, 1.75, 3.4);

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x4a5462, 0x14151a, 0.55));
// moonlight through the door / window
const moon = new THREE.DirectionalLight(0xc8d8f2, 1.4);
moon.position.set(-8, 14, -30);
moon.target.position.set(0, 0, -2);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
moon.shadow.camera.updateProjectionMatrix();
moon.shadow.bias = -0.0008;
moon.shadow.normalBias = 0.03;
scene.add(moon, moon.target);

// ---------- world ----------
const atmosR = rng(99);
scene.add(makeSky());
scene.add(makeMoon(new THREE.Vector3(-60, 70, -180)));
const clouds = makeClouds(atmosR);
scene.add(clouds.group);
// no ground-mist shells indoors: their translucent cylinders would cut through the room
const mountains = makeMountainRange(rng(5));
mountains.position.z = -40;
scene.add(mountains);

const room = buildInterior(7);
scene.add(room.group);
const updatables = [clouds, room];

// ---------- controls: stay inside the room, drift gently when idle ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(room.focus);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 1.2;
controls.maxDistance = 3.4;
controls.minPolarAngle = 1.15;
controls.maxPolarAngle = 1.62;
controls.minAzimuthAngle = -0.95;
controls.maxAzimuthAngle = 0.95;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.22;
let resumeTimer;
controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(resumeTimer); });
controls.addEventListener('end', () => { resumeTimer = setTimeout(() => (controls.autoRotate = true), 4000); });

// ---------- post-processing: more bloom than outdoors, the room is lit by flame ----------
const fx = makePostFX(renderer, scene, camera, { aoRadius: 0.35, aoIntensity: 0.65, bloomStrength: 0.32, bloomRadius: 0.55, bloomThreshold: 0.8 });

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  for (const u of updatables) u.update(dt);
  // bounce the idle drift off the azimuth limits instead of parking there
  const az = controls.getAzimuthalAngle();
  if (az > 0.93 && controls.autoRotateSpeed > 0) controls.autoRotateSpeed *= -1;
  if (az < -0.93 && controls.autoRotateSpeed < 0) controls.autoRotateSpeed *= -1;
  controls.update();
  fx.render();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fx.setSize(innerWidth, innerHeight);
});
Object.assign(window, { __cam: camera, __ctl: controls, __fx: fx, __scene: scene, __renderer: renderer });
console.log('seer house ready:', fx.mode);
