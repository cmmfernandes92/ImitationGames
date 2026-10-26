import * as THREE from 'three';
import { M } from './materials.js';
import { range } from './rng.js';
import { softTexture } from './atmosphere.js';

function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------- circular paved plaza with concentric inlay rings + edge steps ----------
export function makePlaza(radius = 24) {
  const g = new THREE.Group();
  g.name = 'plaza';
  const disc = mesh(g, new THREE.CylinderGeometry(radius, radius + 0.8, 0.5, 96), M.plaza, 0, -0.25, 0);
  disc.castShadow = false;
  for (const rr of [3.6, 7.2, 10.8, 14.2]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rr - 0.18, rr + 0.18, 128), M.ringInlay);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.013;
    ring.receiveShadow = true;
    g.add(ring);
  }
  // two shallow steps down to the terrain
  mesh(g, new THREE.CylinderGeometry(radius + 1.7, radius + 2.2, 0.34, 96), M.stoneDark, 0, -0.33, 0).castShadow = false;
  mesh(g, new THREE.CylinderGeometry(radius + 3.1, radius + 3.6, 0.18, 96), M.stoneDark, 0, -0.41, 0).castShadow = false;
  return g;
}

// ---------- central well: stone ring + timber A-frame winch ----------
export function makeWell() {
  const g = new THREE.Group();
  g.name = 'well';
  mesh(g, new THREE.CylinderGeometry(2.3, 2.5, 0.3, 24), M.stoneDark, 0, 0.15, 0);
  mesh(g, new THREE.CylinderGeometry(1.5, 1.65, 1.15, 20), M.stone, 0, 0.85, 0);
  const voidDisc = new THREE.Mesh(new THREE.CircleGeometry(1.32, 20), M.wellVoid);
  voidDisc.rotation.x = -Math.PI / 2;
  voidDisc.position.y = 1.44;
  g.add(voidDisc);
  // two A-frames + crossbar
  const apexY = 3.9, legLen = 4.4;
  for (const sx of [-1.45, 1.45]) {
    for (const sz of [-1, 1]) {
      const leg = mesh(g, new THREE.BoxGeometry(0.24, legLen, 0.24), M.timber, sx, apexY / 2, sz * 1.1 / 2);
      leg.rotation.x = -sz * Math.atan2(1.1, apexY);
      leg.position.z = sz * 0.62;
    }
    mesh(g, new THREE.BoxGeometry(0.2, 0.2, 1.5), M.timber, sx, apexY * 0.55, 0); // tie beam
  }
  mesh(g, new THREE.BoxGeometry(3.6, 0.26, 0.26), M.timber, 0, apexY, 0);        // crossbar
  mesh(g, new THREE.CylinderGeometry(0.02, 0.02, 1.9, 4), M.timber, 0, apexY - 1, 0); // rope
  mesh(g, new THREE.BoxGeometry(0.42, 0.4, 0.42), M.timber, 0, apexY - 2.05, 0);     // bucket
  return g;
}

// ---------- brutalist lamp pillar with glowing tube ----------
export function makeLamp({ withLight = true } = {}) {
  const g = new THREE.Group();
  g.name = 'lamp';
  mesh(g, new THREE.BoxGeometry(0.85, 0.5, 0.85), M.stoneDark, 0, 0.25, 0);
  mesh(g, new THREE.BoxGeometry(0.55, 1.15, 0.55), M.stone, 0, 1.05, 0);
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.5, 0.26), M.glowLamp);
  tube.position.y = 2.35;
  g.add(tube);
  mesh(g, new THREE.BoxGeometry(0.5, 0.14, 0.5), M.stoneDark, 0, 3.15, 0);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softTexture(), color: 0xffd894, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  halo.scale.setScalar(2.6);
  halo.position.y = 2.35;
  g.add(halo);
  if (withLight) {
    const l = new THREE.PointLight(0xffc26b, 9, 13, 2);
    l.position.y = 2.5;
    g.add(l);
  }
  return g;
}

// ---------- low stone bench ----------
export function makeBench(r) {
  const g = new THREE.Group();
  g.name = 'bench';
  const L = range(r, 1.9, 2.5);
  mesh(g, new THREE.BoxGeometry(L, 0.26, 0.6), M.stone, 0, 0.56, 0);
  for (const sx of [-1, 1]) mesh(g, new THREE.BoxGeometry(0.42, 0.45, 0.5), M.stoneDark, sx * (L / 2 - 0.35), 0.22, 0);
  return g;
}

// ---------- scattered crates / rubble blocks ----------
export function makeBlock(r) {
  const g = new THREE.Group();
  g.name = 'block';
  const s = range(r, 0.55, 1.0);
  mesh(g, new THREE.BoxGeometry(s, s * 0.8, s), M.stoneDark, 0, s * 0.4, 0);
  if (r() > 0.55) mesh(g, new THREE.BoxGeometry(s * 0.6, s * 0.5, s * 0.6), M.stone, s * 0.55, s * 0.25, s * 0.2);
  return g;
}
