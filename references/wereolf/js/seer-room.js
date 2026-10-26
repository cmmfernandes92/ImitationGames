import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hewnStone, weatheredStone, weave } from './textures.js';
import { rng, range } from './rng.js';

/* ------------------------------------------------------------------ *
 * The seer's house: one stone room around a deep octagonal window.
 *
 * Medieval-brutalist: walls clad in tall slabs standing proud by different
 * depths, slot niches, polygonal ribs (post, 45° haunch, beam) with corbel
 * bands stepping out under the ceiling, and the window as an embrasure of
 * concentric octagonal rings stepping back into a thick wall.
 *
 * Everything is built from hewn blocks in world space, then merged into
 * one mesh per material (a dozen draw calls for the whole room). UVs are
 * projected per face in metres, so textures keep one scale on any block;
 * each block carries its own tone in a vertex colour, so slabs differ.
 *
 * The room only frames the seer: walls, beams and furniture sit back in
 * shadow, and the middle of the floor is left for the orb, its seat and
 * the table with the crystal ball.
 * ------------------------------------------------------------------ */

export const ROOM = {
  x: [-4, 4], z: [-4, 5], height: 3.9, wall: 1.0,
  /** Octagonal window in the back wall (z = −4): the innermost opening (centre, half sizes, corner cut),
   *  `rings` and `step`: how many bands step out around it and how wide, `inset`: how deep its face sits. */
  window: { cx: 0.7, cy: 2.0, hw: 1.15, hh: 1.2, cut: 0.48, rings: 2, step: 0.2, inset: 0.44 },
  fire: new THREE.Vector3(3.55, 0.62, -1.2),     // the heart of the flames
  lantern: new THREE.Vector3(-1.47, 1.85, -3.48),   // on the pilaster left of the window
  candle: new THREE.Vector3(-3.68, 2.11, -1.6),     // the flame's foot, at the end of the book shelf
  table: new THREE.Vector3(-0.85, 0, -0.3),      // centre of the floor under it: beside the seer, on its left
  seat: new THREE.Vector3(0.3, 0, -1.05),        // the orb's plinth, in front of the window
};

/** The window outline, counter-clockwise, in the wall plane; `grow` offsets it outward (the rings). */
export function windowOutline({ cx, cy, hw, hh, cut } = ROOM.window, grow = 0) {
  hw += grow; hh += grow; cut += grow * (2 - Math.SQRT2);   // a 45° edge offset by d moves its corners d(2 − √2)
  return [
    [cx - hw + cut, cy - hh], [cx + hw - cut, cy - hh], [cx + hw, cy - hh + cut], [cx + hw, cy + hh - cut],
    [cx + hw - cut, cy + hh], [cx - hw + cut, cy + hh], [cx - hw, cy + hh - cut], [cx - hw, cy - hh + cut],
  ];
}

// ---------------- materials ----------------
/** `tone`: multiply by the per-block vertex colour (only for materials built through the Builder). */
function stoneMat(name, tex, tile, { color = 0xffffff, bump = 1.2, rough = 1, metal = 0, tone = false } = {}) {
  for (const t of [tex.map, tex.bump, tex.rough]) t.repeat.set(1 / tile, 1 / tile);
  return new THREE.MeshStandardMaterial({
    name, color, map: tex.map, bumpMap: tex.bump, bumpScale: bump, roughnessMap: tex.rough, roughness: rough, metalness: metal, vertexColors: tone,
  });
}

function makeMaterials() {
  const cloth = (name, tint, color, pitch = 5) => new THREE.MeshStandardMaterial({ name, color, map: weave({ tint, pitch }), roughness: 1 });
  return {
    // weathered dark grey-brown, low in colour: the lights bring the warmth, not the stone
    wall:  stoneMat('wall',  hewnStone({ rows: 7, tint: [54, 51, 48], seed: 3 }), 3.2, { tone: true }),
    slab:  stoneMat('slab',  weatheredStone({ tint: [70, 66, 62], seed: 5, grain: 'v', contrast: 1.2, pits: 0.7 }), 1.6, { bump: 2.5, tone: true }),
    hewn:  stoneMat('hewn',  weatheredStone({ tint: [74, 70, 65], seed: 8, grain: 'h', pits: 0.7 }), 1.8, { bump: 2.5, tone: true }),
    beam:  stoneMat('beam',  weatheredStone({ tint: [58, 55, 51], seed: 12, grain: 'h', dust: 1.3 }), 1.8, { bump: 2.5, tone: true }),
    floor: stoneMat('floor', weatheredStone({ tint: [60, 58, 56], seed: 21, grain: 'h', contrast: 0.9, dust: 0.6, pits: 0.5 }), 1.8, { bump: 1.6, rough: 0.6, tone: true }),
    grout: new THREE.MeshStandardMaterial({ name: 'grout', color: 0x0d0c0b, roughness: 1, vertexColors: true }),
    soot:  stoneMat('soot',  hewnStone({ rows: 5, tint: [30, 26, 24], seed: 33 }), 1.6, { bump: 1.0, tone: true }),
    wood:  new THREE.MeshStandardMaterial({ name: 'wood', color: 0x3a2c22, map: weave({ tint: '#7a6a5c', pitch: 9 }), roughness: 0.85 }),
    iron:  new THREE.MeshStandardMaterial({ name: 'iron', color: 0x161514, roughness: 0.7, metalness: 0.7 }),
    blanket: cloth('blanket', '#6e5a4c', 0x4a3a32, 4),
    linen: cloth('linen', '#8a8076', 0x6a6058, 6),
    clay:  new THREE.MeshStandardMaterial({ name: 'clay', color: 0x3e342c, roughness: 0.8 }),
    books: [0x4a2a22, 0x2c3426, 0x3c3226, 0x22283a, 0x5a4630].map((c, i) => new THREE.MeshStandardMaterial({ name: `book-${i}`, color: c, roughness: 0.85 })),
    wax:   new THREE.MeshStandardMaterial({ name: 'wax', color: 0xcbb898, roughness: 0.6 }),
    lanternGlass: new THREE.MeshStandardMaterial({ name: 'lantern-glass', color: 0x000000, emissive: 0xffa04a, emissiveIntensity: 4 }),
    ember: new THREE.MeshStandardMaterial({ name: 'ember', color: 0x120a06, emissive: 0xff5a14, emissiveIntensity: 1.6, roughness: 1 }),
    log:   new THREE.MeshStandardMaterial({ name: 'log', color: 0x1a120c, roughness: 1 }),
  };
}

// ---------------- geometry helpers ----------------
/** Planar UVs in metres, the plane chosen per vertex from its normal. */
function metreUVs(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

class Builder {
  constructor(seed) { this.parts = new Map(); this.r = rng(seed); }
  /** A stone's own tone: a little lighter or darker, a hair warmer or cooler. */
  tone() {
    const r = this.r, k = range(r, 0.78, 1.12), h = range(r, -0.035, 0.035);
    return [k * (1 + h), k, k * (1 - h)];
  }
  add(mat, geo, { uv = true, tone = [1, 1, 1] } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (uv) metreUVs(g);
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(tone, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return g;
  }
  /** A hewn block: w×h×d at centre (x,y,z), worn edges, a touch of skew so nothing is quite square. */
  block(mat, [w, h, d], [x, y, z], { rx = 0, ry = 0, rz = 0, round = 0.035, skew = 0.012, tone = this.tone() } = {}) {
    const r = this.r;
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 2.2, h / 2.2, d / 2.2));
    g.rotateX(rx + (r() - 0.5) * skew); g.rotateY(ry + (r() - 0.5) * skew); g.rotateZ(rz + (r() - 0.5) * skew);
    g.translate(x, y, z);
    return this.add(mat, g, { tone });
  }
  /**
   * Clad a wall in tall slabs. The wall runs from `origin` along `along` for `length`, `normal` into the room.
   * Each column of slabs is split once or twice up its height and stands proud by its own depth.
   * `skip`: [u0, u1, y0, y1] rectangles left bare (openings, the fireplace, niches).
   */
  clad(mat, { origin, along, normal, length, height, skip = [], depth = [0.04, 0.14], deep = 0.1 }) {
    const r = this.r;
    const cuts = [0, length, ...skip.flatMap(([u0, u1]) => [u0, u1]).filter((u) => u > 0 && u < length)].sort((a, b) => a - b);
    const cols = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      let u = cuts[i];
      const end = cuts[i + 1];
      while (end - u > 0.05) {
        let w = range(r, 0.45, 1.05);
        if (end - u - w < 0.35) w = end - u;
        cols.push([u, u + w]);
        u += w;
      }
    }
    const ry = Math.atan2(-along.z, along.x), gap = 0.022;
    for (const [ua, ub] of cols) {
      // the column's free stretches of height, around whatever is skipped here
      let free = [[0, height]];
      for (const [s0, s1, y0, y1] of skip) {
        if (s0 >= ub - 1e-3 || s1 <= ua + 1e-3) continue;
        free = free.flatMap(([a, b]) => [[a, Math.min(b, y0)], [Math.max(a, y1), b]]).filter(([a, b]) => b - a > 0.12);
      }
      for (const [ya, yb] of free) {
        const n = 1 + (r() < 0.6) + (r() < 0.25);
        const ys = [ya, ...Array.from({ length: n - 1 }, () => range(r, ya + 0.4, yb - 0.4)).sort((a, b) => a - b), yb];
        for (let k = 0; k < n; k++) {
          const y0 = ys[k], y1 = ys[k + 1];
          if (y1 - y0 < 0.12) continue;
          const d = r() < deep ? depth[1] + range(r, 0.06, 0.12) : range(r, ...depth);
          const uc = (ua + ub) / 2, yc = (y0 + y1) / 2;
          const at = origin.clone().addScaledVector(along, uc).addScaledVector(normal, d / 2).setY(yc);
          this.block(mat, [ub - ua - gap, y1 - y0 - gap, d], [at.x, at.y, at.z], { ry, round: 0.016, skew: 0.006 });
        }
      }
    }
  }
  /** One extruded octagonal band of the window embrasure: outline `outer` minus `inner`, `depth` deep, front face at `front`. */
  ring(mat, outer, inner, front, depth) {
    const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    g.translate(0, 0, front - depth);
    return this.add(mat, g, { tone: this.tone() });
  }
  /** Stacked blocks up a pilaster, each a little different. */
  pilaster(mat, [w, d], [x, z], from, to, courses) {
    const r = this.r;
    const h = (to - from) / courses;
    for (let i = 0; i < courses; i++) {
      const jw = w * range(r, 0.92, 1.06), jd = d * range(r, 0.9, 1.08);
      this.block(mat, [jw, h - 0.012, jd], [x + range(r, -0.02, 0.02), from + h * (i + 0.5), z + range(r, -0.02, 0.02)], { round: 0.022 });
    }
  }
  build(name) {
    const g = new THREE.Group();
    g.name = name;
    for (const [mat, geos] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.name = `${name}-${mat.name}`;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      for (const geo of geos) geo.dispose();
    }
    return g;
  }
}

/** A plain box mesh (not merged), for things that may move or carry their own state. */
function box(mat, [w, h, d], [x, y, z]) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.02, w / 3, h / 3, d / 3)), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------------- the room ----------------
export function buildSeerRoom(seed = 11) {
  const M = makeMaterials();
  const b = new Builder(seed);
  const r = b.r;
  const { x: [x0, x1], z: [z0, z1], height: H, wall: T } = ROOM;
  const W = ROOM.window;
  const group = new THREE.Group();
  group.name = 'seer-room';

  // floor: flagstones laid in staggered courses over a dark bed; each one a little proud, a little tilted,
  // so the wet sheen breaks up flag by flag
  b.block(M.grout, [x1 - x0 + 2 * T, 0.3, z1 - z0 + 2 * T], [0, -0.17, (z0 + z1) / 2], { round: 0.01, skew: 0 });
  for (let z = z0; z < z1 - 0.05;) {
    let d = range(r, 0.6, 1.15);
    if (z1 - z - d < 0.4) d = z1 - z;
    for (let x = x0 - range(r, 0, 0.6); x < x1 - 0.05;) {
      let w = range(r, 0.7, 1.45);
      if (x1 - x - w < 0.4) w = x1 - x;
      const xa = Math.max(x, x0), xb = Math.min(x + w, x1);
      b.block(M.floor, [xb - xa - 0.025, 0.1, d - 0.025], [(xa + xb) / 2, -0.05 + range(r, -0.004, 0.006), z + d / 2], { round: 0.012, skew: 0.008 });
      x += w;
    }
    z += d;
  }
  b.block(M.beam, [x1 - x0 + 2 * T, 0.3, z1 - z0 + 2 * T], [0, H + 0.15, (z0 + z1) / 2], { round: 0.01, skew: 0 });

  // ---- the back wall and its embrasure: the opening at the wall face is the outermost ring;
  //      bands step in toward the innermost opening, which runs on through the rest of the wall ----
  const rings = Array.from({ length: W.rings + 1 }, (_, i) => windowOutline(W, i * W.step));   // [inner … outer]
  const outer = rings[W.rings];
  {
    const s = new THREE.Shape();
    s.moveTo(x0 - T, -0.3); s.lineTo(x1 + T, -0.3); s.lineTo(x1 + T, H + 0.3); s.lineTo(x0 - T, H + 0.3); s.closePath();
    s.holes.push(new THREE.Path(outer.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false });
    g.translate(0, 0, z0 - T);
    b.add(M.wall, g, { tone: [0.85, 0.85, 0.85] });
    const stepIn = W.inset / W.rings;
    for (let i = W.rings; i > 0; i--) {
      const front = z0 - stepIn * (W.rings - i + 1);
      b.ring(M.hewn, rings[i], rings[i - 1], front, front - (z0 - T));
    }
  }
  // side and front walls (seen only in the seams between the slabs)
  b.block(M.wall, [T, H + 0.6, z1 - z0 + 2 * T], [x0 - T / 2, H / 2, (z0 + z1) / 2], { round: 0.01, skew: 0 });
  b.block(M.wall, [T, H + 0.6, z1 - z0 + 2 * T], [x1 + T / 2, H / 2, (z0 + z1) / 2], { round: 0.01, skew: 0 });
  b.block(M.wall, [x1 - x0 + 2 * T, H + 0.6, T], [0, H / 2, z1 + T / 2], { round: 0.01, skew: 0 });

  // ---- the window face: eight angled frame stones round the outer ring, a stone bench below ----
  const frameW = 0.34;
  {
    for (let i = 0; i < 8; i++) {
      const [ax, ay] = outer[i], [bx, by] = outer[(i + 1) % 8];
      const len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
      // outward normal of a CCW outline is (dy, −dx)
      const nx = (by - ay) / len, ny = -(bx - ax) / len;
      b.block(M.hewn, [len + frameW * 0.83, frameW, 0.4], [(ax + bx) / 2 + nx * frameW / 2, (ay + by) / 2 + ny * frameW / 2, z0 + 0.12], { rz: ang, round: 0.05 });
    }
    // the bench: flush with the outer ring's bottom step, running the width of the frame
    const benchTop = outer[0][1];
    const benchW = outer[1][0] - outer[0][0] + 2 * frameW + 0.4;
    b.block(M.hewn, [benchW, benchTop, 0.5], [W.cx, benchTop / 2, z0 + 0.22], { round: 0.04 });
    // a cup and a bowl left on the deep inner sill
    const sillY = W.cy - W.hh;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 14), M.clay);
    cup.position.set(W.cx - 0.55, sillY + 0.055, z0 - W.inset - 0.2);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.07, 0.06, 18), M.clay);
    bowl.position.set(W.cx - 0.2, sillY + 0.03, z0 - W.inset - 0.3);
    for (const m of [cup, bowl]) { m.castShadow = m.receiveShadow = true; group.add(m); }
  }
  const winSpan = [outer[6][0] - frameW - 0.04, outer[3][0] + frameW + 0.04];   // the window's reach across the back wall

  // ---- slab cladding: every wall, around its openings ----
  const fz = ROOM.fire.z;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  b.clad(M.slab, {   // left: the bed wall, two slot niches above the cloak
    origin: V3(x0, 0, z0), along: V3(0, 0, 1), normal: V3(1, 0, 0), length: z1 - z0, height: H, depth: [0.04, 0.12],
    skip: [[2.5, 2.74, 1.55, 2.8], [3.5, 3.74, 1.55, 2.8]],
  });
  b.clad(M.slab, {   // right: around the fireplace
    origin: V3(x1, 0, z0), along: V3(0, 0, 1), normal: V3(-1, 0, 0), length: z1 - z0, height: H,
    skip: [[fz - z0 - 1.3, fz - z0 + 1.3, 0, H]],
  });
  b.clad(M.slab, {   // back: either side of the window
    origin: V3(x0, 0, z0), along: V3(1, 0, 0), normal: V3(0, 0, 1), length: x1 - x0, height: H,
    skip: [[winSpan[0] - x0, winSpan[1] - x0, 0, H]],
  });
  b.clad(M.slab, {   // front: around the door
    origin: V3(x0, 0, z1), along: V3(1, 0, 0), normal: V3(0, 0, -1), length: x1 - x0, height: H,
    skip: [[0.75, 2.45, 0, 2.62]],
  });

  // ---- pilasters: the window-wall corners, and either side of the window (one carries the lantern) ----
  b.pilaster(M.hewn, [0.6, 0.6], [x0 + 0.3, z0 + 0.3], 0, H, 5);
  b.pilaster(M.hewn, [0.6, 0.6], [x1 - 0.3, z0 + 0.3], 0, H, 5);
  b.pilaster(M.hewn, [0.42, 0.34], [winSpan[0] - 0.24, z0 + 0.17], 0, H, 4);
  b.pilaster(M.hewn, [0.42, 0.34], [winSpan[1] + 0.24, z0 + 0.17], 0, H, 4);
  b.pilaster(M.hewn, [0.6, 0.6], [x0 + 0.3, z1 - 0.3], 0, H, 5);
  b.pilaster(M.hewn, [0.6, 0.6], [x1 - 0.3, z1 - 0.3], 0, H, 5);

  // ---- ribs: polygonal portal frames across the room — post, 45° haunch, beam, a stepped soffit ----
  const RIBS = [z0 + 0.9, 0.6, 3.6];
  for (const z of RIBS) {
    const zj = z + range(r, -0.04, 0.04);
    for (const side of [-1, 1]) {
      const wx = side < 0 ? x0 : x1;
      b.pilaster(M.beam, [0.62, 0.56], [wx - side * 0.31, zj], 0, H - 0.95, 4);
      // the haunch climbs from the post into the beam at 45°
      b.block(M.beam, [1.25, 0.44, 0.52], [wx - side * 0.82, H - 0.72, zj], { rz: -side * Math.PI / 4, round: 0.025 });
    }
    b.block(M.beam, [x1 - x0, 0.46, 0.56], [0, H - 0.23, zj], { round: 0.025 });
    b.block(M.beam, [x1 - x0 - 2.5, 0.12, 0.32], [0, H - 0.52, zj], { round: 0.03 });   // the soffit, a step under the beam
  }
  // purlins running the length of the room, over the ribs: the ceiling falls into deep coffers
  for (const x of [-1.9, 2.1]) b.block(M.beam, [0.42, 0.34, z1 - z0], [x, H - 0.17, (z0 + z1) / 2], { round: 0.05 });

  // ---- corbel bands: two courses stepping out under the ceiling, between the ribs ----
  const bays = [[z0 + 0.62, RIBS[0] - 0.34], [RIBS[0] + 0.34, RIBS[1] - 0.34], [RIBS[1] + 0.34, RIBS[2] - 0.34], [RIBS[2] + 0.34, z1 - 0.62]];
  for (const side of [-1, 1]) {
    const wx = side < 0 ? x0 : x1;
    for (const [za, zb] of bays) {
      if (side > 0 && za < fz + 1.3 && zb > fz - 1.3) continue;   // the chimney rises through here
      b.block(M.beam, [0.34, 0.2, zb - za], [wx - side * 0.17, H - 1.02, (za + zb) / 2], { round: 0.03 });
      b.block(M.beam, [0.52, 0.46, zb - za], [wx - side * 0.26, H - 0.69, (za + zb) / 2], { round: 0.04 });
    }
  }
  for (const [xa, xb] of [[x0 + 0.62, winSpan[0] - 0.46], [winSpan[1] + 0.46, x1 - 0.62]]) {   // back wall, beside the window
    b.block(M.beam, [xb - xa, 0.2, 0.34], [(xa + xb) / 2, H - 1.02, z0 + 0.17], { round: 0.03 });
    b.block(M.beam, [xb - xa, 0.46, 0.52], [(xa + xb) / 2, H - 0.69, z0 + 0.26], { round: 0.04 });
  }

  // ---- fireplace: a breast standing out of the right wall, a hood, a sooty box ----
  {
    const F = ROOM.fire;
    const fz = F.z, depth = 0.75, xf = x1 - depth;           // xf: the breast's front face
    const ow = 1.15, oh = 0.95, hearth = 0.32;               // opening
    b.block(M.hewn, [1.2, hearth, 2.5], [x1 - 0.6, hearth / 2, fz], { round: 0.04 });                     // hearth slab
    for (const s of [-1, 1]) b.block(M.hewn, [depth, oh, 0.5], [x1 - depth / 2, hearth + oh / 2, fz + s * (ow / 2 + 0.25)], { round: 0.05 });   // jambs
    b.block(M.hewn, [depth + 0.15, 0.36, ow + 1.2], [x1 - (depth + 0.15) / 2, hearth + oh + 0.18, fz], { round: 0.05 });   // lintel / mantel
    // the hood: a heavy block standing out over the mantel, its lower front edge cut away at 45°
    const hoodY = hearth + oh + 0.36, hoodD = 1.05, hoodH = 0.8;
    b.block(M.hewn, [hoodD, hoodH, ow + 1.0], [x1 - hoodD / 2, hoodY + hoodH / 2 + 0.06, fz], { round: 0.03 });
    b.block(M.hewn, [0.3, 0.3, ow + 0.96], [x1 - hoodD + 0.02, hoodY + 0.1, fz], { rz: Math.PI / 4, round: 0.02 });
    b.block(M.hewn, [0.55, H - (hearth + oh + 1.2), ow + 0.6], [x1 - 0.275, (H + hearth + oh + 1.2) / 2, fz], { round: 0.03 });   // chimney, stepping back above the hood
    // inside the box: soot
    b.block(M.soot, [0.08, oh, ow], [x1 - 0.04, hearth + oh / 2, fz], { round: 0.01 });
    for (const s of [-1, 1]) b.block(M.soot, [depth, oh, 0.06], [x1 - depth / 2, hearth + oh / 2, fz + s * (ow / 2 - 0.03)], { round: 0.01 });
    b.block(M.soot, [depth, 0.06, ow], [x1 - depth / 2, hearth + oh - 0.03, fz], { round: 0.01 });
    // logs and embers
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.75, 9), i === 1 ? M.ember : M.log);
      log.rotation.set(Math.PI / 2, 0, (i - 1) * 0.35);
      log.position.set(x1 - 0.38 + (i - 1) * 0.06, hearth + 0.07 + (i === 1 ? 0.07 : 0), fz + (i - 1) * 0.1);
      group.add(log);
    }
    const bed = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), M.ember);
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(x1 - 0.38, hearth + 0.005, fz);
    group.add(bed);
  }

  // ---- the bed, low against the left wall in the dark ----
  {
    const bz = -1.6, bx = x0 + 0.68;   // between the ribs' posts
    b.block(M.hewn, [1.1, 0.42, 2.3], [bx, 0.21, bz], { round: 0.05 });
    b.block(M.hewn, [0.5, 0.5, 0.5], [bx + 0.25, 0.25, bz + 1.45], { round: 0.05 });     // a block stool at its foot
    const mattress = box(M.linen, [1.0, 0.16, 2.15], [bx, 0.5, bz]);
    const blanket = box(M.blanket, [1.08, 0.08, 1.5], [bx + 0.02, 0.6, bz + 0.3]);
    blanket.rotation.z = 0.03;
    const pillow = box(M.linen, [0.6, 0.12, 0.38], [bx, 0.63, bz - 0.82]);
    group.add(mattress, blanket, pillow);
  }

  // ---- a shelf of books above it ----
  {
    const sx = x0 + 0.29, sy = 1.95, sz = -2.1;   // clear of the slabs behind, short of the niche
    b.block(M.hewn, [0.34, 0.07, 1.2], [sx, sy, sz], { round: 0.02 });
    for (const dz of [-0.48, 0.48]) b.block(M.hewn, [0.26, 0.22, 0.08], [sx - 0.03, sy - 0.14, sz + dz], { round: 0.02, rz: 0 });
    let z = sz - 0.55;
    while (z < sz + 0.02) {
      const t = range(r, 0.04, 0.08), h = range(r, 0.2, 0.3);
      const book = box(M.books[Math.floor(r() * M.books.length)], [0.22, h, t], [sx + 0.02, sy + 0.035 + h / 2, z + t / 2]);
      book.rotation.x = range(r, -0.04, 0.04);
      group.add(book);
      z += t + 0.006;
    }
    const lean = box(M.books[2], [0.22, 0.26, 0.06], [sx + 0.02, sy + 0.16, z + 0.08]);
    lean.rotation.x = -0.35;
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 14), M.clay);
    jar.position.set(sx + 0.02, sy + 0.135, sz + 0.3);
    group.add(lean, jar);
    // a candle burnt low at the shelf's end, in a clay dish
    const C = ROOM.candle;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.02, 14), M.clay);
    dish.position.set(C.x, sy + 0.045, C.z);
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, C.y - sy - 0.055, 12), M.wax);
    wax.position.set(C.x, (C.y + sy + 0.055) / 2, C.z);
    group.add(dish, wax);
  }

  // ---- a cloak on a peg, between the bed and the table ----
  {
    const g = new THREE.PlaneGeometry(0.62, 1.15, 12, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const v = 0.5 - y / 1.15;                                       // 0 at the peg, 1 at the hem
      const pinch = 1 - 0.65 * (1 - v) ** 3;                          // gathered at the peg
      const fold = Math.sin(x * 26 + v * 2) * 0.035 * v + Math.sin(x * 11) * 0.02;
      p.setXYZ(i, x * pinch, y, fold + v * 0.06);
    }
    g.computeVertexNormals();
    const cloak = new THREE.Mesh(g, M.blanket);
    cloak.material = M.blanket.clone();
    cloak.material.side = THREE.DoubleSide;
    cloak.rotation.y = Math.PI / 2;
    cloak.position.set(x0 + 0.18, 1.62, -0.85);
    cloak.castShadow = cloak.receiveShadow = true;
    const peg = box(M.wood, [0.2, 0.04, 0.04], [x0 + 0.16, 2.2, -0.85]);
    group.add(cloak, peg);
  }

  // ---- lantern on the pilaster beside the window ----
  const lantern = new THREE.Group();
  {
    const L = ROOM.lantern;
    lantern.position.copy(L);
    const cage = [
      [[0.18, 0.025, 0.18], [0, 0.21, 0]], [[0.16, 0.02, 0.16], [0, -0.2, 0]],
      ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, c]) => [[0.018, 0.4, 0.018], [a * 0.07, 0, c * 0.07]]),
      [[0.03, 0.12, 0.03], [0, 0.28, 0]], [[0.025, 0.025, 0.26], [0, 0.33, -0.13]],   // hanger and bracket into the pilaster
    ];
    for (const [s, p] of cage) lantern.add(box(M.iron, s, p));
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 12), M.lanternGlass);
    lantern.add(glass);
    group.add(lantern);
  }

  // ---- the table: an octagonal slab on a squat block, echoing the window ----
  const tableTop = 0.74;
  {
    const T0 = ROOM.table;
    const top = new THREE.CylinderGeometry(0.5, 0.48, 0.12, 8);
    top.rotateY(Math.PI / 8);
    top.translate(T0.x, tableTop - 0.06, T0.z);
    b.add(M.hewn, top);
    b.block(M.hewn, [0.38, tableTop - 0.2, 0.38], [T0.x, (tableTop - 0.2) / 2 + 0.08, T0.z], { ry: Math.PI / 4, round: 0.05 });
    b.block(M.hewn, [0.66, 0.12, 0.66], [T0.x, 0.06, T0.z], { ry: Math.PI / 4, round: 0.04 });
    b.block(M.hewn, [0.5, 0.06, 0.5], [T0.x, tableTop - 0.15, T0.z], { ry: Math.PI / 4, round: 0.03 });
    // two old books stacked at the table's edge
    const bk1 = box(M.books[0], [0.3, 0.06, 0.22], [T0.x - 0.2, tableTop + 0.03, T0.z + 0.22]);
    bk1.rotation.y = 0.4;
    const bk2 = box(M.books[3], [0.26, 0.05, 0.19], [T0.x - 0.19, tableTop + 0.085, T0.z + 0.21]);
    bk2.rotation.y = 0.15;
    group.add(bk1, bk2);
  }

  // ---- the door, in the front wall (seen only looking back) ----
  {
    const dx = x0 + 1.6;
    for (let i = 0; i < 5; i++) b.block(M.wood, [0.24, 2.2, 0.08], [dx - 0.48 + i * 0.24, 1.1, z1 - 0.04], { round: 0.015, skew: 0.004 });
    for (const y of [0.45, 1.75]) b.block(M.iron, [1.2, 0.06, 0.03], [dx, y, z1 - 0.1], { round: 0.01, skew: 0 });
    b.block(M.hewn, [1.6, 0.36, 0.3], [dx, 2.38, z1 - 0.12], { round: 0.05 });
  }

  group.add(b.build('room'));
  return {
    group,
    materials: M,
    tableTop,
    lanternGlass: M.lanternGlass,
    ember: M.ember,
  };
}
