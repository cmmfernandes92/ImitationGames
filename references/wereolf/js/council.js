import * as THREE from 'three';
import { M } from './materials.js';
import { rng, range } from './rng.js';
import { makeForest, makeTree } from './trees.js';
import { makeMountainRange, makeTerrain } from './terrain.js';

/* ------------------------------------------------------------------ *
 * The wolf council: a clearing deep in the dead wood, a ring of leaning
 * monoliths around a low slab where the night's victim is chosen.
 * No village in sight — only bare trees, the ridges, and the moon.
 * ------------------------------------------------------------------ */

export const COUNCIL = {
  seed: 13,
  seats: 7,
  ringRadius: 6.5,
  forest: { inner: 22, outer: 150, count: 300, understoryInner: 20, understory: 200 },
  elders: 5,         // oversized dead trees framing the clearing
  eyes: 6,           // pairs of eyes watching from the treeline
  seatOverrides: null,   // { [seat]: (angle) => Object3D } — swap a monolith for something else
};

function block(g, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

/** One council seat: a leaning board-formed monolith with a stepped footing. */
function makeMonolith(r) {
  const g = new THREE.Group();
  g.name = 'monolith';
  const h = range(r, 2.6, 4.4), w = range(r, 0.9, 1.5), d = range(r, 0.45, 0.7);
  block(g, w + 0.5, 0.35, d + 0.5, M.stoneDark, 0, 0.12, 0);
  const slab = block(g, w, h, d, r() > 0.35 ? M.stoneDark : M.stone, 0, h / 2 + 0.3, 0);
  if (r() > 0.5) block(g, w * 0.55, 0.16, d + 0.08, M.stoneDark, 0, h * range(r, 0.55, 0.8), 0);   // cut band
  slab.rotation.z = range(r, -0.07, 0.07);
  g.rotation.x = range(r, -0.05, 0.03);
  return g;
}

/** The judgement slab: low, heavy, with a dark slot cut along its spine. */
function makeAltar() {
  const g = new THREE.Group();
  g.name = 'altar';
  block(g, 3.6, 0.3, 2.3, M.stoneDark, 0, 0.1, 0);
  block(g, 2.9, 0.55, 1.5, M.stone, 0, 0.52, 0);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.16), M.wellVoid);
  slot.position.y = 0.8;
  g.add(slot);
  return g;
}

/** Pairs of eyes low in the treeline; each blinks on its own clock. */
function makeEyes(r, count) {
  const g = new THREE.Group();
  g.name = 'eyes';
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb04a).multiplyScalar(5), fog: false });
  const geo = new THREE.SphereGeometry(0.06, 8, 6);
  const pairs = [];
  for (let i = 0; i < count; i++) {
    const pair = new THREE.Group();
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(geo, mat);
      e.position.x = s * 0.1;
      e.scale.set(1.3, 0.7, 1);
      e.userData.noAO = true;
      pair.add(e);
    }
    const a = (i / count) * Math.PI * 2 + range(r, -0.3, 0.3);
    const d = range(r, 17, 21);
    pair.position.set(Math.sin(a) * d, range(r, 0.55, 0.9), Math.cos(a) * d);
    pair.lookAt(0, pair.position.y, 0);
    g.add(pair);
    pairs.push({ pair, next: range(r, 1, 6), shut: 0 });
  }
  return {
    group: g,
    update(dt) {
      for (const p of pairs) {
        p.next -= dt;
        if (p.next < 0) { p.shut = 0.16; p.next = range(Math.random, 2.5, 8); }
        p.shut = Math.max(0, p.shut - dt);
        p.pair.scale.y = p.shut > 0 ? 0.08 : 1;
      }
    },
  };
}

export function buildCouncil(cfg = COUNCIL) {
  const r = rng(cfg.seed);
  const g = new THREE.Group();
  g.name = 'council';
  const updatables = [];

  g.add(makeTerrain());

  // Dead wood only: bare canopy, deadwood + saplings beneath.
  const forest = makeForest(r, {
    ...cfg.forest,
    canopyMix: () => ({ bare: 1 }),
    understoryMix: () => ({ deadwood: 0.7, sapling: 0.15, scrub: 0.15 }),
  });
  forest.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  g.add(forest);

  // A few ancient trees just outside the stones, to frame the clearing.
  for (let i = 0; i < cfg.elders; i++) {
    const t = makeTree(r, 'bare');
    const a = ((i + 0.5) / cfg.elders) * Math.PI * 2 + range(r, -0.4, 0.4);   // off-axis: keep the opening view clear
    const d = range(r, 10.5, 12.5);
    t.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    t.scale.setScalar(range(r, 1.4, 1.8));
    t.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    g.add(t);
  }

  const mountains = makeMountainRange(rng(5));
  mountains.traverse((o) => { if (o.isMesh) o.material.color.multiplyScalar(0.45); });
  g.add(mountains);

  // Seats face the altar.
  const seats = [];
  for (let i = 0; i < cfg.seats; i++) {
    const a = (i / cfg.seats) * Math.PI * 2;
    let m = makeMonolith(r);                  // always built, so later seats keep their seeded shapes
    if (cfg.seatOverrides?.[i]) m = cfg.seatOverrides[i](a);
    m.position.set(Math.sin(a) * cfg.ringRadius, 0, Math.cos(a) * cfg.ringRadius);
    m.rotation.y = a;
    m.userData.seat = i;
    g.add(m);
    seats.push({ group: m, angle: a });
  }
  g.add(makeAltar());

  const eyes = makeEyes(r, cfg.eyes);
  g.add(eyes.group);
  updatables.push(eyes);

  return { group: g, updatables, seats, ringRadius: cfg.ringRadius, focus: new THREE.Vector3(0, 2.2, 0) };
}
