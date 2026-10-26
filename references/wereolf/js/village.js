import * as THREE from 'three';
import { rng, range, pick } from './rng.js';
import { makeHouse, HOUSE_KINDS } from './houses.js';
import { makePlaza, makeWell, makeLamp, makeBench, makeBlock } from './plaza.js';
import { makeForest } from './trees.js';
import { makeMountainRange, makeTerrain } from './terrain.js';
import { makeSmokeColumn } from './atmosphere.js';

// One config object drives the whole composition.
export const CONFIG = {
  seed: 7,
  plazaRadius: 16,
  houseRing:   { count: 10, radius: 24, scale: 0.95 },  // modest homes circling the well
  backRing:    { count: 8, radius: 34, scale: 0.72 },
  lamps:       { count: 6, radius: 13 },
  benches:     { count: 10 },
  blocks:      { count: 7 },
  forest:      { inner: 46, outer: 160, count: 340, understoryInner: 40, understory: 480 },
  smokeChance: 0.65,
  maxLampLights: 5,
};

export function buildVillage(cfg = CONFIG) {
  const r = rng(cfg.seed);
  const g = new THREE.Group();
  g.name = 'village';
  const updatables = [];

  g.add(makeTerrain(), makePlaza(cfg.plazaRadius), makeWell(), makeMountainRange(r));
  g.add(makeForest(r, cfg.forest));

  const placeRing = (i, count, radius, jitterA, jitterR) => {
    const a = (i / count) * Math.PI * 2 + range(r, -jitterA, jitterA);
    const d = radius + range(r, -jitterR, jitterR);
    return { a, x: Math.sin(a) * d, z: Math.cos(a) * d };
  };

  const addSmoke = (house) => {
    for (const anchor of house.userData.smokeAnchors) {
      if (r() > cfg.smokeChance) continue;
      const smoke = makeSmokeColumn(r);
      smoke.group.position.copy(anchor);
      house.add(smoke.group);
      updatables.push(smoke);
    }
  };

  // Front ring: houses face the well, kinds alternated for rhythm.
  const { count, radius } = cfg.houseRing;
  for (let i = 0; i < count; i++) {
    const kind = HOUSE_KINDS[i % HOUSE_KINDS.length];
    const p = placeRing(i, count, radius, 0.05, 1.1);
    const h = makeHouse(kind, r);
    h.position.set(p.x, -0.5, p.z);
    h.rotation.y = p.a + Math.PI + range(r, -0.08, 0.08);
    h.scale.setScalar(cfg.houseRing.scale * range(r, 0.94, 1.06));
    addSmoke(h);
    g.add(h);
  }
  // Back ring: smaller, looser, half-hidden in fog.
  for (let i = 0; i < cfg.backRing.count; i++) {
    const kind = pick(r, HOUSE_KINDS);
    const p = placeRing(i, cfg.backRing.count, cfg.backRing.radius, 0.22, 4.0);
    const h = makeHouse(kind, r);
    h.position.set(p.x, -0.5, p.z);
    h.rotation.y = p.a + Math.PI + range(r, -0.4, 0.4);
    h.scale.setScalar(cfg.backRing.scale * range(r, 0.9, 1.1));
    addSmoke(h);
    g.add(h);
  }

  // Lamps — only the first few carry real point lights (perf budget).
  for (let i = 0; i < cfg.lamps.count; i++) {
    const p = placeRing(i, cfg.lamps.count, cfg.lamps.radius, 0.3, 4.5);
    const lamp = makeLamp({ withLight: i < cfg.maxLampLights });
    lamp.position.set(p.x, 0, p.z);
    g.add(lamp);
  }
  // Benches along the inlay rings, tangent to them.
  for (let i = 0; i < cfg.benches.count; i++) {
    const a = r() * Math.PI * 2;
    const d = pick(r, [6, 9.5, 13]) + range(r, -0.7, 0.7);
    const b = makeBench(r);
    b.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    b.rotation.y = a + Math.PI / 2 + range(r, -0.15, 0.15);
    g.add(b);
  }
  // Scattered blocks near the plaza edge.
  for (let i = 0; i < cfg.blocks.count; i++) {
    const a = r() * Math.PI * 2;
    const d = range(r, 13.5, 15.5);
    const b = makeBlock(r);
    b.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    b.rotation.y = r() * Math.PI * 2;
    g.add(b);
  }

  return { group: g, updatables };
}
