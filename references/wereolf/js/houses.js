import * as THREE from 'three';
import { M } from './materials.js';
import { range } from './rng.js';

/* ------------------------------------------------------------------ *
 * Brutalist / medieval-futurist dwellings.
 * Every variant is built in local space with its FRONT FACE toward +Z
 * (the village well), stands on y = 0, and reports:
 *   userData.smokeAnchors : Vector3[]  chimney mouths, for smoke columns
 *   userData.footprint    : {w, d}     plinth size chosen by the builder
 * Add a variant to VARIANTS and the whole village picks it up.
 * ------------------------------------------------------------------ */

// ---------- primitives ----------
function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Triangular prism: base width along X, apex up, extruded along Z, centered.
function prism(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Inclined roof slab — the signature ramp of the reference silhouette.
function slab(parent, w, len, thick, mat, { x = 0, y = 0, z = 0, tilt = 0 } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, thick, len), mat);
  m.position.set(x, y, z);
  m.rotation.x = tilt;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Narrow glowing slit, laid flat against a wall face.
// Offset along the wall normal keeps the pane from co-planar z-fighting.
const PANE_LIFT = 0.06;
function pane(parent, w, h, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.glowWindow);
  m.position.set(x + Math.sin(ry) * PANE_LIFT, y, z + Math.cos(ry) * PANE_LIFT);
  m.rotation.y = ry;
  parent.add(m);
  return m;
}
// Recessed doorway: dark void plus a heavy lintel.
function door(parent, w, h, x, z, ry = 0) {
  const v = box(parent, w, h, 0.3, M.wellVoid, x, h / 2, z);
  v.rotation.y = ry;
  const l = box(parent, w + 0.5, 0.32, 0.5, M.stoneDark, x, h + 0.16, z);
  l.rotation.y = ry;
}
function chimney(parent, x, y, z, h = 1.3, w = 0.42) {
  box(parent, w, h, w, M.stoneDark, x, y + h / 2, z);
  box(parent, w + 0.2, 0.16, w + 0.2, M.stoneDark, x, y + h + 0.08, z);
  parent.userData.smokeAnchors.push(new THREE.Vector3(x, y + h + 0.3, z));
}
// Vertical pilaster strips — brutalist wall relief.
function pilasters(parent, count, spanW, h, d, z, mat = M.stoneDark) {
  for (let i = 0; i < count; i++) {
    const x = -spanW / 2 + (spanW / (count - 1)) * i;
    box(parent, 0.3, h, d, mat, x, h / 2, z);
  }
}

/* ------------------------------------------------------------------ *
 * Variants — modest village scale: ridges 4.5–7 m, towers to ~8 m.
 * ------------------------------------------------------------------ */

// 1. Slab tower: blank concrete shaft, cap slab, low annex. The watchtower.
function tower(g, r) {
  const h = range(r, 6.4, 7.6), w = range(r, 2.5, 2.9);
  box(g, w, h, w, M.stone, 0, h / 2, 0);
  box(g, w + 0.7, 0.42, w + 0.7, M.stoneDark, 0, h + 0.21, 0);      // cap slab
  box(g, w + 0.3, 0.3, w + 0.3, M.stoneDark, 0, h * 0.62, 0);       // string course
  const aw = 2.0, ah = 2.3, ad = 2.2;
  box(g, aw, ah, ad, M.stone, w / 2 + aw / 2 - 0.15, ah / 2, 0.35); // annex
  slab(g, aw + 0.5, ad + 0.5, 0.26, M.roof, { x: w / 2 + aw / 2 - 0.15, y: ah + 0.13, z: 0.35 });
  for (const wy of [2.0, 3.7, h - 1.4]) pane(g, 0.26, 1.0, range(r, -0.45, 0.45), wy, w / 2 + 0.02);
  pane(g, 0.3, 0.85, aw * 0.15 + w / 2, 1.15, 0.35 + ad / 2 + 0.02);
  pane(g, 0.24, 0.8, -w / 2 - 0.02, 3.1, 0.15, -Math.PI / 2);
  door(g, 0.95, 1.9, 0, w / 2 + 0.02);
  chimney(g, -w / 2 + 0.4, h + 0.42, -w / 2 + 0.4, 1.0, 0.36);
  g.userData.footprint = { w: w + aw + 1.4, d: w + 1.6 };
}

// 2. Ramp house: vertical rear wall + one huge slab roof raking to the ground.
function ramp(g, r) {
  const w = range(r, 4.4, 5.0), d = range(r, 4.2, 4.8);
  const wallH = range(r, 4.6, 5.4);
  box(g, w, wallH, 1.0, M.stone, 0, wallH / 2, -d / 2 + 0.5);        // tall rear wall
  box(g, w, 2.3, d, M.stone, 0, 1.15, 0);                            // living block
  const runLen = Math.hypot(wallH - 0.4, d + 1.6);
  const tilt = Math.atan2(wallH - 0.4, d + 1.6);
  slab(g, w + 0.9, runLen, 0.42, M.roof,
    { y: wallH / 2 + 0.2, z: (d + 1.6) / 2 - d / 2 + 0.1, tilt });   // the ramp
  box(g, 0.42, wallH, 1.2, M.stoneDark, -w / 2 - 0.1, wallH / 2, -d / 2 + 0.6); // buttresses
  box(g, 0.42, wallH, 1.2, M.stoneDark,  w / 2 + 0.1, wallH / 2, -d / 2 + 0.6);
  door(g, 1.0, 1.85, -w * 0.22, d / 2 + 0.02);
  pane(g, 0.28, 1.15, w * 0.24, 1.15, d / 2 + 0.02);
  pane(g, 0.24, 0.95, w / 2 + 0.02, 1.3, -0.4, Math.PI / 2);
  pane(g, 0.55, 0.45, 0, wallH - 0.9, -d / 2 + 0.02, Math.PI);
  chimney(g, w * 0.3, wallH + 0.1, -d / 2 + 0.5, 1.35);
  g.userData.footprint = { w: w + 1.8, d: d + 2.4 };
}

// 3. A-frame: heavy tent of two raking slabs, ridge toward the plaza.
function aframe(g, r) {
  const w = range(r, 4.2, 4.8), h = range(r, 5.0, 5.8), d = range(r, 4.4, 5.0);
  prism(g, w, h, d, M.roof, 0, 0, 0);
  box(g, w + 0.5, 0.34, 0.55, M.stoneDark, 0, 0.17, d / 2 + 0.2);    // eave beam
  door(g, 1.05, 1.8, 0, d / 2 + 0.04);
  pane(g, 0.18, 1.2, -0.9, 1.0, d / 2 + 0.05);
  pane(g, 0.18, 1.2, 0.9, 1.0, d / 2 + 0.05);
  pane(g, 0.3, 0.42, 0, h * 0.56, d / 2 + 0.05);                     // loft slit
  box(g, w + 1.1, 0.4, 1.3, M.stoneDark, 0, 0.2, d / 2 + 0.75);      // threshold slab
  box(g, 0.34, h * 0.62, 0.34, M.stoneDark, -w / 2 + 0.5, h * 0.31, -d / 2 - 0.1);
  chimney(g, 0.3, h - 0.9, -d / 4, 1.2);
  g.userData.footprint = { w: w + 1.6, d: d + 2.4 };
}

// 4. Longhouse: low skillion-roofed hall, ridge line parallel to the plaza.
function longhouse(g, r) {
  const L = range(r, 5.6, 6.6), hi = 3.2, lo = 2.1, d = 3.3;
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(d / 2, lo); s.lineTo(-d / 2, hi); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
  geo.rotateY(-Math.PI / 2); geo.translate(L / 2, 0, 0);
  const body = new THREE.Mesh(geo, M.stone);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  const roof = box(g, L + 0.8, 0.3, d + 0.9, M.roof, 0, (hi + lo) / 2 + 0.14, 0);
  roof.rotation.x = Math.atan2(hi - lo, d);
  pilasters(g, 4, L - 0.8, lo * 0.92, 0.26, d / 2 + 0.13);
  door(g, 1.0, 1.7, -L / 4, d / 2 + 0.04);
  for (const wx of [0.5, L / 4 + 0.7]) pane(g, 0.26, 0.8, wx, 1.1, d / 2 + 0.16);
  pane(g, 0.26, 0.6, -L / 2 - 0.02, 1.3, 0, -Math.PI / 2);
  chimney(g, L / 3, lo + 0.75, -d / 4, 1.25);
  g.userData.footprint = { w: L + 2.0, d: d + 2.2 };
}

// 5. Stepped block: terraced flat-roofed masses — the most futurist of the set.
function stepped(g, r) {
  const w = range(r, 4.6, 5.2), d = range(r, 3.6, 4.2);
  const h1 = 2.4, h2 = 4.0, h3 = range(r, 5.4, 6.4);
  box(g, w, h1, d, M.stone, 0, h1 / 2, 0);
  box(g, w * 0.72, h2, d * 0.78, M.stone, -w * 0.1, h2 / 2, -d * 0.14);
  box(g, w * 0.4, h3, d * 0.5, M.stone, -w * 0.2, h3 / 2, -d * 0.24);
  for (const [bw, bh, bd, bx, bz] of [
    [w + 0.5, h1, d + 0.5, 0, 0],
    [w * 0.72 + 0.45, h2, d * 0.78 + 0.45, -w * 0.1, -d * 0.14],
    [w * 0.4 + 0.4, h3, d * 0.5 + 0.4, -w * 0.2, -d * 0.24],
  ]) box(g, bw, 0.26, bd, M.stoneDark, bx, bh + 0.13, bz);           // parapet slabs
  door(g, 1.0, 1.8, w * 0.22, d / 2 + 0.02);
  pane(g, 0.26, 1.0, -w * 0.24, 1.2, d / 2 + 0.02);
  pane(g, 0.26, 0.9, -w * 0.1 + w * 0.36 + 0.02, 3.0, -d * 0.14, Math.PI / 2);
  pane(g, 0.22, 0.85, -w * 0.2, h3 - 1.3, -d * 0.24 + d * 0.25 + 0.02);
  chimney(g, w * 0.3, h1, d * 0.1, 1.4, 0.38);
  g.userData.footprint = { w: w + 1.7, d: d + 1.7 };
}

const VARIANTS = { tower, ramp, aframe, longhouse, stepped };
export const HOUSE_KINDS = Object.keys(VARIANTS);

export function makeHouse(kind, r) {
  const g = new THREE.Group();
  g.name = `house-${kind}`;
  g.userData.smokeAnchors = [];
  g.userData.footprint = { w: 6, d: 5 };
  (VARIANTS[kind] ?? ramp)(g, r);
  const { w, d } = g.userData.footprint;
  // The plinth is deliberately tall and sunk: houses sit at y = -0.5, so a
  // shallow plinth would put its top face exactly on the terrain plane and
  // z-fight along the whole floor outline. This one buries its base instead.
  box(g, w, 1.3, d, M.stoneDark, 0, 0.05, 0.2);                      // stone plinth
  return g;
}
