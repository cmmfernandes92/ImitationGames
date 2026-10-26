import * as THREE from 'three';
import { M } from './materials.js';
import { range, pick } from './rng.js';
import { softTexture } from './atmosphere.js';
import { makeTree } from './trees.js';

/* ------------------------------------------------------------------ *
 * The Seer's house — interior.
 * Room is 9 × 8 m, ~4 m tall, floor at y = 0. The camera lives on the
 * +Z half; the back wall (−Z) carries the open door onto the village.
 * Everything is heavy cast concrete, same palette as the exterior set.
 * ------------------------------------------------------------------ */

const W = 9, D = 8, T = 0.6;          // width (x), depth (z), wall thickness

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(parent, rt, rb, h, mat, x, y, z, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function halo(parent, color, size, opacity, x, y, z) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, dithering: true,
  }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  parent.add(s);
  return s;
}

/* ---------------- shell ---------------- */
function shell(g) {
  // floor + ceiling
  const floor = box(g, W + 2, 0.4, D + 2, M.floor, 0, -0.2, 0);
  floor.castShadow = false;
  // faceted ceiling: three heavy slabs at slightly different pitches
  for (const [x, w, y, tiltZ, tiltX] of [
    [-3.2, 3.4, 4.05, 0.07, 0.0],
    [0.0, 3.4, 4.25, -0.02, 0.025],
    [3.2, 3.4, 3.95, -0.08, -0.01],
  ]) {
    const s = box(g, w, 0.5, D + 2, M.ceiling, x, y, 0);
    s.rotation.z = tiltZ; s.rotation.x = tiltX;
  }
  // heavy transverse beam where the slabs meet
  box(g, 0.45, 0.42, D + 2, M.stoneDark, -1.55, 3.78, 0);
  box(g, 0.45, 0.42, D + 2, M.stoneDark, 1.6, 3.72, 0);

  // back wall (−Z) with the door opening
  const dw = 1.4, dh = 2.7;
  box(g, (W - dw) / 2, 4.6, T, M.wallIn, -(dw / 2 + (W - dw) / 4), 2.3, -D / 2);
  box(g, (W - dw) / 2, 4.6, T, M.wallIn, (dw / 2 + (W - dw) / 4), 2.3, -D / 2);
  box(g, dw + 0.1, 4.6 - dh, T, M.wallIn, 0, dh + (4.6 - dh) / 2, -D / 2);
  // door frame: canted jambs + lintel, brutalist chamfer
  box(g, 0.34, dh + 0.3, T + 0.5, M.stoneDark, -dw / 2 - 0.12, (dh + 0.3) / 2, -D / 2);
  box(g, 0.34, dh + 0.3, T + 0.5, M.stoneDark, dw / 2 + 0.12, (dh + 0.3) / 2, -D / 2);
  box(g, dw + 1.1, 0.4, T + 0.6, M.stoneDark, 0, dh + 0.25, -D / 2);
  box(g, dw + 1.0, 0.16, T + 1.4, M.stoneDark, 0, 0.08, -D / 2);        // threshold
  // door leaf, ajar
  const leaf = box(g, dw * 0.95, dh - 0.1, 0.12, M.timber, 0, dh / 2 - 0.02, 0);
  leaf.geometry.translate(dw * 0.475, 0, 0);
  leaf.position.set(dw / 2 - 0.02, dh / 2, -D / 2 + T / 2 + 0.08);
  leaf.rotation.y = -1.25;
  box(leaf, 0.06, 0.5, 0.05, M.iron, dw * 0.12, 0, 0.1);                 // handle

  // front wall (+Z, behind camera) solid
  box(g, W, 4.6, T, M.wallIn, 0, 2.3, D / 2);

  // left wall (−X) with a lit niche
  box(g, T, 4.6, D, M.wallIn, -W / 2, 2.3, 0);
  box(g, 0.5, 1.1, 1.8, M.wellVoid, -W / 2 + 0.28, 1.95, 1.2);          // niche void
  box(g, 0.2, 0.12, 2.0, M.stoneDark, -W / 2 + 0.36, 1.36, 1.2);         // niche sill
  box(g, 0.2, 0.14, 2.0, M.stoneDark, -W / 2 + 0.36, 2.56, 1.2);         // niche head

  // right wall (+X) with an angular slit window
  const wz0 = -2.4, wz1 = -1.35, wy0 = 1.5, wy1 = 2.6;
  box(g, T, 4.6, D / 2 + wz0, M.wallIn, W / 2, 2.3, (-D / 2 + wz0) / 2);
  box(g, T, 4.6, D / 2 - wz1, M.wallIn, W / 2, 2.3, (D / 2 + wz1) / 2);
  box(g, T, wy0, wz1 - wz0, M.wallIn, W / 2, wy0 / 2, (wz0 + wz1) / 2);
  box(g, T, 4.6 - wy1, wz1 - wz0, M.wallIn, W / 2, wy1 + (4.6 - wy1) / 2, (wz0 + wz1) / 2);
  // splayed reveal blocks around the window
  box(g, T + 0.4, 0.22, wz1 - wz0 + 0.4, M.stoneDark, W / 2, wy0 - 0.1, (wz0 + wz1) / 2);
  box(g, T + 0.4, 0.22, wz1 - wz0 + 0.4, M.stoneDark, W / 2, wy1 + 0.1, (wz0 + wz1) / 2);
  const jamb = box(g, T + 0.4, wy1 - wy0 + 0.44, 0.24, M.stoneDark, W / 2, (wy0 + wy1) / 2, wz0 - 0.1);
  jamb.rotation.x = 0.25;
  box(g, T + 0.4, wy1 - wy0 + 0.44, 0.24, M.stoneDark, W / 2, (wy0 + wy1) / 2, wz1 + 0.1);
}

/* ---------------- fixtures ---------------- */

// Wall lamp: recessed slit tube, halo, and one real light.
function wallLamp(g, x, y, z, ry, light = true) {
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), M.glowLamp);
  tube.position.set(x, y, z);
  g.add(tube);
  const nx = Math.sin(ry), nz = Math.cos(ry);
  box(g, 0.22, 1.1, 0.14, M.stoneDark, x - nx * 0.06, y, z - nz * 0.06, ry);   // backplate
  halo(g, 0xffc98a, 1.6, 0.26, x + nx * 0.12, y, z + nz * 0.12);
  if (light) {
    const l = new THREE.PointLight(0xffb870, 4.5, 7, 2);
    l.position.set(x + nx * 0.3, y, z + nz * 0.3);
    g.add(l);
    return l;
  }
}

function candle(g, x, y, z, h = 0.18, r = 0.035) {
  cyl(g, r, r, h, M.wax, x, y + h / 2, z, 8);
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), M.candleFlame);
  f.scale.y = 2.2;
  f.position.set(x, y + h + 0.035, z);
  g.add(f);
  halo(g, 0xffc27a, 0.5, 0.35, x, y + h + 0.05, z);
}

function jar(g, r, x, y, z) {
  const h = range(r, 0.16, 0.34), rad = range(r, 0.05, 0.09);
  const mat = pick(r, [M.clay, M.glassDark, M.clay, M.iron]);
  cyl(g, rad * 0.85, rad, h, mat, x, y + h / 2, z, 9);
  cyl(g, rad * 0.55, rad * 0.6, 0.06, M.stoneDark, x, y + h + 0.03, z, 8);    // stopper
}

// Bundled herbs: an upturned dead sapling hung from a beam.
function herbs(g, r, x, y, z) {
  const t = makeTree(r, 'deadwood');
  t.scale.setScalar(0.11);
  t.rotation.x = Math.PI;
  t.position.set(x, y, z);
  g.add(t);
  cyl(g, 0.004, 0.004, 0.35, M.iron, x, y + 0.17, z, 4);                    // string
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(range(r, 0.06, 0.1), 1), M.clothDark);
    s.position.set(x + (r() - 0.5) * 0.25, y - range(r, 0.2, 0.45), z + (r() - 0.5) * 0.25);
    s.scale.y = 1.6;
    g.add(s);
  }
}

// Bed alcove on the left wall.
function bed(g) {
  box(g, 2.2, 0.55, 3.2, M.stone, -W / 2 + 1.35, 0.275, 1.0);                // stone plinth
  box(g, 2.0, 0.22, 3.0, M.clothDark, -W / 2 + 1.35, 0.66, 1.0);             // mattress
  const bl = box(g, 1.7, 0.16, 2.1, M.cloth, -W / 2 + 1.5, 0.85, 1.35);      // blanket
  bl.rotation.y = 0.05;
  box(g, 1.2, 0.18, 0.55, M.cloth, -W / 2 + 1.25, 0.86, -0.25, 0.08);        // pillow
  box(g, 0.7, 0.6, 0.6, M.stoneDark, -W / 2 + 0.85, 0.3, 3.1);               // side block
  // lantern on the side block
  const lx = -W / 2 + 0.85, lz = 3.1;
  box(g, 0.28, 0.02, 0.28, M.iron, lx, 0.61, lz);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(g, 0.012, 0.012, 0.42, M.iron, lx + dx * 0.11, 0.82, lz + dz * 0.11, 4);
  box(g, 0.3, 0.05, 0.3, M.iron, lx, 1.05, lz);
  candle(g, lx, 0.62, lz, 0.12, 0.03);
  const l = new THREE.PointLight(0xffb066, 2.2, 4.5, 2);
  l.position.set(lx, 0.85, lz);
  g.add(l);
  // niche contents
  box(g, 0.28, 0.2, 0.6, M.cloth, -W / 2 + 0.32, 1.52, 0.6);                 // folded linens
  box(g, 0.24, 0.32, 0.26, M.clay, -W / 2 + 0.32, 1.58, 1.35);
  for (let i = 0; i < 4; i++) box(g, 0.2, 0.28 - i * 0.03, 0.06, M.clothDark, -W / 2 + 0.32, 1.56, 1.7 + i * 0.075);   // books
  candle(g, -W / 2 + 0.32, 1.42, 1.02, 0.16);
  // cloak on a hook by the door
  const cloak = cyl(g, 0.16, 0.32, 1.45, M.clothDark, -1.55, 1.55, -D / 2 + T / 2 + 0.22, 9);
  cloak.rotation.z = 0.04;
  box(g, 0.05, 0.14, 0.12, M.iron, -1.55, 2.32, -D / 2 + T / 2 + 0.1);
}

// Hearth wall on the right: counter, firebox, cauldron, shelves.
function hearth(g, r) {
  const hx = W / 2 - 0.65;
  // firebox: a real cavity (back, top, hearth floor, two cheeks) opening toward −x
  box(g, 0.35, 1.5, 1.8, M.stone, hx + 0.42, 0.75, 1.2);                     // back
  box(g, 1.3, 0.3, 1.8, M.stone, hx - 0.05, 1.35, 1.2);                      // top
  box(g, 1.3, 0.12, 1.8, M.stoneDark, hx - 0.05, 0.06, 1.2);                 // hearth floor
  box(g, 1.3, 1.5, 0.28, M.stone, hx - 0.05, 0.75, 1.2 - 0.76);              // cheek
  box(g, 1.3, 1.5, 0.28, M.stone, hx - 0.05, 0.75, 1.2 + 0.76);              // cheek
  box(g, 1.5, 0.3, 2.1, M.stoneDark, hx - 0.05, 1.65, 1.2);                   // mantel slab
  box(g, 0.9, 2.3, 1.3, M.stone, hx, 2.9, 1.2);                               // flue
  // embers + logs
  for (let i = 0; i < 3; i++) {
    const l = cyl(g, 0.06, 0.07, 0.6, M.trunk, hx - 0.25, 0.14 + i * 0.09, 1.2 + (i - 1) * 0.16, 6);
    l.rotation.z = Math.PI / 2; l.rotation.y = (i - 1) * 0.35;
  }
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M.ember);
  ember.scale.set(1.6, 0.6, 1.3); ember.position.set(hx - 0.25, 0.22, 1.2); g.add(ember);
  const glow = halo(g, 0xff8a3a, 1.2, 0.5, hx - 0.5, 0.55, 1.2);
  // light sits in the mouth of the cavity, clear of all geometry; no shadow map —
  // a point-light cube map this close to walls seams the whole room
  const fire = new THREE.PointLight(0xff8a3a, 9, 9, 2);
  fire.position.set(hx - 0.75, 0.9, 1.2);
  g.add(fire);
  // cauldron on a hook
  cyl(g, 0.01, 0.01, 0.5, M.iron, hx - 0.25, 1.3, 1.2, 4);
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0.8, 2.4), M.iron);
  pot.position.set(hx - 0.25, 0.9, 1.2); pot.castShadow = true; g.add(pot);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 16), M.iron);
  rim.rotation.x = Math.PI / 2; rim.position.set(hx - 0.25, 1.05, 1.2); g.add(rim);

  // counter along the wall, forward of the hearth
  box(g, 1.1, 0.95, 2.6, M.stone, hx, 0.475, -1.15);
  box(g, 1.25, 0.16, 2.8, M.stoneDark, hx, 1.03, -1.15);
  for (let i = 0; i < 6; i++) jar(g, r, hx + range(r, -0.3, 0.3), 1.11, -2.3 + i * 0.42 + range(r, -0.08, 0.08));
  box(g, 0.5, 0.06, 0.34, M.timber, hx - 0.2, 1.14, -0.55);                   // cutting board
  cyl(g, 0.16, 0.12, 0.09, M.clay, hx + 0.1, 1.16, -1.9, 10);                 // bowl
  // shelves above
  for (const y of [2.15, 2.85]) {
    box(g, 0.5, 0.1, 2.8, M.stoneDark, W / 2 - 0.4, y, -1.15);
    for (let i = 0; i < 5; i++) jar(g, r, W / 2 - 0.4 + range(r, -0.08, 0.08), y + 0.05, -2.3 + i * 0.55 + range(r, -0.1, 0.1));
  }
  // diagonal brace — the brutalist gesture from the reference
  const brace = box(g, 0.34, 3.4, 0.34, M.stoneDark, W / 2 - 0.55, 2.55, 0.05);
  brace.rotation.z = -0.28;
  // hanging tools on hooks
  for (let i = 0; i < 3; i++) {
    const z = 2.5 + i * 0.35;
    box(g, 0.04, 0.5, 0.05, M.iron, W / 2 - 0.35, 1.95, z);
    box(g, 0.05, 0.12, 0.16, M.iron, W / 2 - 0.35, 1.68, z);
  }
  // stool
  box(g, 0.48, 0.08, 0.48, M.timber, 2.3, 0.5, -0.7, 0.4);
  for (const [dx, dz] of [[-1, -1], [1, -1], [0, 1]]) {
    const leg = cyl(g, 0.035, 0.045, 0.48, M.timber, 2.3 + dx * 0.17, 0.24, -0.7 + dz * 0.16, 6);
    leg.rotation.z = -dx * 0.12; leg.rotation.x = dz * 0.12;
  }
  box(g, 0.5, 0.26, 0.4, M.cloth, 2.3, 0.6, -0.7, 0.3);                       // folded rag
  return { fire, glow, ember };
}

// The seer's table — the focal object.
function seerTable(g, r) {
  const tx = 0.9, tz = 0.9;
  box(g, 0.9, 0.7, 0.75, M.stoneDark, tx, 0.35, tz, 0.12);                    // pedestal
  box(g, 2.2, 0.22, 1.25, M.stone, tx, 0.81, tz, 0.12);                       // slab
  // crystal ball on an iron ring stand
  const bx = tx - 0.15, bz = tz + 0.05, by = 0.92;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 24), M.brass);
  ring.rotation.x = Math.PI / 2; ring.position.set(bx, by + 0.05, bz); ring.castShadow = true; g.add(ring);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const f = cyl(g, 0.012, 0.018, 0.16, M.brass, bx + Math.cos(a) * 0.14, by + 0.0, bz + Math.sin(a) * 0.14, 5);
    f.rotation.z = -Math.cos(a) * 0.35; f.rotation.x = Math.sin(a) * 0.35;
  }
  const ballMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6dcec, roughness: 0.04, metalness: 0, transmission: 0.92, thickness: 0.5, ior: 1.52,
    emissive: 0x5b66a8, emissiveIntensity: 0.4, clearcoat: 1, clearcoatRoughness: 0.05,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 32, 24), ballMat);
  ball.position.set(bx, by + 0.27, bz); ball.castShadow = true; g.add(ball);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), new THREE.MeshBasicMaterial({ color: 0xb4bfe6, transparent: true, opacity: 0.45 }));
  core.position.copy(ball.position); g.add(core);
  const ballGlow = halo(g, 0x8f9ee0, 1.3, 0.38, bx, by + 0.27, bz);
  const ballLight = new THREE.PointLight(0x8f9ee0, 4, 6, 2);
  ballLight.position.set(bx, by + 0.6, bz);
  g.add(ballLight);
  // reading cards, fanned
  for (let i = 0; i < 6; i++) {
    const c = box(g, 0.13, 0.006, 0.2, i % 2 ? M.cloth : M.clothDark, tx + 0.55 + i * 0.045, 0.925 + i * 0.006, tz - 0.25 + (i % 2) * 0.03, -0.35 + i * 0.12);
    c.castShadow = false;
  }
  // bones / rune stones scattered
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(range(r, 0.02, 0.035), 0), i % 3 ? M.stoneDark : M.wax);
    s.position.set(tx - 0.65 + r() * 0.5, 0.94, tz - 0.4 + r() * 0.5);
    s.rotation.set(r() * 3, r() * 3, r() * 3); s.castShadow = true; g.add(s);
  }
  candle(g, tx - 0.85, 0.92, tz + 0.35, 0.22);
  candle(g, tx + 0.9, 0.92, tz + 0.4, 0.14);
  cyl(g, 0.13, 0.1, 0.1, M.iron, tx + 0.7, 0.97, tz + 0.15, 10);            // dish
  cyl(g, 0.045, 0.04, 0.16, M.brass, tx + 0.35, 1.0, tz + 0.42, 8);          // cup
  // old rug under the table
  const rug = box(g, 3.2, 0.03, 2.4, M.rug, 0.3, 0.015, 1.7, 0.06);
  rug.castShadow = false;
  return { ball, core, ballGlow, ballLight, ballMat };
}

/* ---------------- exterior glimpsed through the door / window ---------------- */
function outside(g, r) {
  const o = new THREE.Group();
  o.name = 'outside';
  // path away from the door
  const path = box(o, 1.6, 0.1, 22, M.plaza, 0, -0.06, -D / 2 - 11);
  path.castShadow = false;
  // a lamp down the path
  const lamp = box(o, 0.5, 1.1, 0.5, M.stone, 1.6, 0.55, -D / 2 - 7);
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.3, 0.24), M.glowLamp);
  tube.position.set(1.6, 1.9, -D / 2 - 7); o.add(tube);
  halo(o, 0xffd894, 3, 0.3, 1.6, 1.9, -D / 2 - 7);
  const pl = new THREE.PointLight(0xffc26b, 6, 10, 2);
  pl.position.set(1.6, 2.1, -D / 2 - 7); o.add(pl);
  // bare trees, a few spruce beyond
  for (let i = 0; i < 14; i++) {
    const t = makeTree(r, i % 4 === 3 ? 'spruce' : 'bare');
    const x = (r() - 0.5) * 60, z = -D / 2 - 10 - r() * 40;
    if (Math.abs(x) < 2.5 && z > -D / 2 - 20) continue;
    t.position.set(x, -0.2, z);
    t.scale.setScalar(range(r, 0.55, 0.9));
    o.add(t);
  }
  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 32), M.terrain);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = true;
  o.add(ground);
  g.add(o);
}

export function buildInterior(seed = 7) {
  const r = (() => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const g = new THREE.Group();
  g.name = 'seer-house';
  shell(g);
  bed(g);
  const h = hearth(g, r);
  const s = seerTable(g, r);
  outside(g, r);
  // lamps
  const lampA = wallLamp(g, -W / 2 + T / 2 + 0.08, 2.4, -1.2, Math.PI / 2);
  const lampB = wallLamp(g, W / 2 - T / 2 - 0.08, 2.5, 2.9, -Math.PI / 2);
  wallLamp(g, 2.9, 2.35, -D / 2 + T / 2 + 0.08, 0, false);
  // herbs from the beams
  for (const [x, z] of [[1.2, -1.6], [1.9, -1.3], [2.6, -2.0], [-2.2, -2.4]]) herbs(g, r, x, 3.5, z);
  // loose props on the floor
  box(g, 0.5, 0.42, 0.5, M.stoneDark, -2.6, 0.21, -2.6, 0.3);
  box(g, 0.34, 0.26, 0.34, M.timber, -2.25, 0.13, -3.05, -0.2);
  cyl(g, 0.16, 0.2, 0.44, M.clay, 3.6, 0.22, -3.3, 10);
  cyl(g, 0.12, 0.15, 0.36, M.clay, 3.3, 0.18, -3.55, 10);
  // boots by the door
  box(g, 0.14, 0.28, 0.32, M.clothDark, 1.0, 0.14, -D / 2 + 0.7, 0.1);
  box(g, 0.14, 0.28, 0.32, M.clothDark, 1.2, 0.14, -D / 2 + 0.75, -0.15);

  let t = 0;
  const update = (dt) => {
    t += dt;
    const flick = 0.82 + 0.18 * (Math.sin(t * 11.3) * 0.5 + Math.sin(t * 17.1 + 1.3) * 0.3 + Math.sin(t * 5.7) * 0.2);
    h.fire.intensity = 9 * flick;
    h.glow.material.opacity = 0.45 * flick + 0.1;
    M.ember.emissiveIntensity = 1.6 + 1.2 * flick;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.9);
    s.ballMat.emissiveIntensity = 0.25 + 0.35 * pulse;
    s.ballLight.intensity = 2.5 + 3 * pulse;
    s.ballGlow.material.opacity = 0.25 + 0.3 * pulse;
    s.core.scale.setScalar(0.85 + 0.3 * pulse);
    s.core.rotation.y += dt * 0.6;
    lampA.intensity = 4.5 * (0.94 + 0.06 * Math.sin(t * 9.1));
    lampB.intensity = 4.5 * (0.94 + 0.06 * Math.sin(t * 7.7 + 2));
  };
  return { group: g, update, focus: new THREE.Vector3(0.6, 1.25, 0.4) };
}
