/* Character head — geometry taken from the uploaded low-poly helm
 * ("Medieval Low Poly Helmet" by samflorencio, CC BY), then:
 *   · the eye slit opened up taller
 *   · the aperture filled flush with a display panel — the face IS a screen,
 *     sitting on the helmet surface, nothing behind it. */

const TAU = Math.PI * 2;

// Raw FBX vertices (helmet's own axes: +z up, -y forward, x across).
const V = [
  -0.392,0.325,-0.613, -0.049,-0.070,-0.242, -0.288,0.087,-0.181, -0.296,0.087,-0.110,
   0.000,-0.068,-0.142, -0.380,0.130,-0.201, -0.389,0.218,-0.006, -0.242,0.113,0.216,
   0.000,0.282,0.384, -0.106,0.000,-1.019, 0.000,-0.051,0.138, 0.000,0.771,0.267,
   0.000,0.873,-0.058, -0.005,0.815,-0.500, -0.325,0.687,-0.000, -0.272,0.509,0.284,
  -0.288,0.612,-0.560, 0.392,0.325,-0.613, 0.049,-0.070,-0.242, 0.288,0.087,-0.181,
   0.296,0.087,-0.110, 0.380,0.130,-0.201, 0.389,0.218,-0.006, 0.242,0.113,0.216,
   0.106,0.000,-1.019, 0.325,0.687,-0.000, 0.272,0.509,0.284, 0.288,0.612,-0.560,
  -0.313,0.328,-0.626, -0.041,-0.007,-0.207, -0.241,0.125,-0.156, -0.248,0.125,-0.097,
  -0.000,-0.005,-0.123, -0.085,0.069,-0.951, -0.004,0.720,-0.536, -0.231,0.558,-0.583,
   0.313,0.328,-0.626, 0.041,-0.007,-0.207, 0.241,0.125,-0.156, 0.247,0.125,-0.097,
   0.085,0.069,-0.951, 0.231,0.558,-0.583,
];

// Polygons, outward-wound. Indices ≥ 28 are the inner shell rim.
const F = [
  [1,2,3,4,10,7,6,5,0,9], [14,16,6], [5,16,0], [5,6,16], [14,6,15], [11,15,8],
  [11,14,15], [12,14,11], [13,14,12], [14,13,16], [25,22,27], [21,17,27],
  [21,27,22], [25,26,22], [11,8,26], [11,26,25], [12,11,25], [13,12,25],
  [25,27,13], [8,10,23], [7,10,8], [4,20,19,18,24,17,21,22,23,10], [22,26,23],
  [23,26,8], [7,8,15], [6,7,15], [3,2,30,31], [18,19,38,37], [20,4,32,39],
  [27,17,36,41], [19,20,39,38], [1,9,33,29], [4,3,31,32], [16,13,34,35],
  [17,24,40,36], [24,18,37,40], [13,27,41,34], [0,16,35,28], [9,0,28,33], [2,1,29,30],
];

const BROW = [3, 4, 20, 31, 32, 39];        // slit's upper lip — raised
const CHEEK = [1, 2, 18, 19, 29, 30, 37, 38]; // slit's lower lip — dropped
const OPEN_UP = 0.046, OPEN_DOWN = 0.028;
const SCALE = 0.40;

/** helmet axes → world (y up, +z front), scaled to a wearable size */
const world = (v) => [v[0] * SCALE, v[2] * SCALE, -v[1] * SCALE];

/* Eye expressions: each shapes the clip region + size of the two glows.
 * `lid(o)` returns [outerY, innerY] of the upper-lid line relative to eye centre;
 * negative = lid higher (more open). */
export const EXPRESSIONS = {
  neutral:    { halo: 104, core: 30, cy: 0.46, lid: null,        band: null,     gain: 1.0 },
  angry:      { halo: 104, core: 28, cy: 0.50, lid: [-70, -6],   band: null,     gain: 1.15 },
  surprised:  { halo: 130, core: 44, cy: 0.42, lid: null,        band: null,     gain: 1.25 },
  suspicious: { halo: 104, core: 26, cy: 0.48, lid: null,        band: [-20, 22], gain: 0.9 },
  sad:        { halo: 100, core: 28, cy: 0.52, lid: [-6, -70],   band: null,     gain: 0.85 },
  sleepy:     { halo: 96,  core: 26, cy: 0.50, lid: null,        band: [-6, 70],  gain: 0.6 },
  focused:    { halo: 68,  core: 16, cy: 0.46, lid: null,        band: null,     gain: 1.3 },
};

export function screenTexture(THREE, expression = 'neutral') {
  const E = EXPRESSIONS[expression] ?? EXPRESSIONS.neutral;
  const w = 1024, h = 232;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');

  g.fillStyle = '#04060a';
  g.fillRect(0, 0, w, h);
  const band = g.createLinearGradient(0, 0, 0, h);
  band.addColorStop(0, 'rgba(70,140,220,0.12)');
  band.addColorStop(0.6, 'rgba(30,70,130,0.04)');
  band.addColorStop(1, 'rgba(10,20,40,0)');
  g.fillStyle = band;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(140,200,255,0.05)';
  for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  g.fillStyle = 'rgba(150,205,255,0.20)';
  for (let x = 30; x < w - 30; x += 36) g.fillRect(x, h - 22, 3, 9);

  for (const side of [-1, 1]) {
    const cx = w * (0.5 + side * 0.20), cy = h * E.cy;
    g.save();
    g.beginPath();
    if (E.lid) {                                   // slanted upper lid: outer → inner
      const [oy, iy] = E.lid, R = 150;
      g.moveTo(cx - side * R, cy + oy); g.lineTo(cx + side * R, cy + iy);
      g.lineTo(cx + side * R, cy + R); g.lineTo(cx - side * R, cy + R); g.closePath();
    } else if (E.band) {                           // horizontal squint
      g.rect(cx - 160, cy + E.band[0], 320, E.band[1] - E.band[0]);
    } else g.rect(0, 0, w, h);
    g.clip();
    const halo = g.createRadialGradient(cx, cy, 0, cx, cy, E.halo);
    halo.addColorStop(0, `rgba(228,245,255,${E.gain})`);
    halo.addColorStop(0.17, `rgba(150,214,255,${0.95 * E.gain})`);
    halo.addColorStop(0.44, `rgba(50,132,235,${0.42 * E.gain})`);
    halo.addColorStop(1, 'rgba(12,40,90,0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(cx, cy, E.halo, 0, TAU); g.fill();
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, E.core);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.5, 'rgba(215,238,255,0.9)');
    core.addColorStop(1, 'rgba(120,190,255,0)');
    g.fillStyle = core;
    g.beginPath(); g.arc(cx, cy, E.core, 0, TAU); g.fill();
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Swap the visor to another expression in place. */
export function setExpression(THREE, screen, name) {
  const old = screen.map;
  const tex = screenTexture(THREE, name);
  screen.map = screen.emissiveMap = tex;
  screen.needsUpdate = true;
  if (old) old.dispose();
}

export function buildHelmet(THREE, opts = {}) {
  // ---- vertices, with the eye slit opened ----
  const P = [];
  for (let i = 0; i < V.length / 3; i++) {
    let z = V[i * 3 + 2];
    if (BROW.includes(i)) z += OPEN_UP;
    if (CHEEK.includes(i)) z -= OPEN_DOWN;
    P.push([V[i * 3], V[i * 3 + 1], z]);
  }
  const w = (i) => world(P[i]);

  // ---- shell ----
  const shellTris = [], rimTris = [];
  for (const f of F) {
    let tris;
    if (f.length === 3) tris = [[0, 1, 2]];
    else if (f.length === 4) tris = [[0, 1, 2], [0, 2, 3]];
    else {
      // the two big side plates: notched around the slit, so ear-clip them
      // on the (|x|, up) projection where the outline stays simple.
      const flat = f.map(i => new THREE.Vector2(Math.abs(P[i][0]), P[i][2]));
      tris = THREE.ShapeUtils.triangulateShape(flat, []);
      if (THREE.ShapeUtils.isClockWise(flat)) tris = tris.map(t => [t[0], t[2], t[1]]);
    }
    const target = Math.max(...f) >= 28 ? rimTris : shellTris;
    for (const t of tris) for (const k of t) target.push(...w(f[k]));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...shellTris, ...rimTris], 3));
  geo.addGroup(0, shellTris.length / 3, 0);
  geo.addGroup(shellTris.length / 3, rimTris.length / 3, 1);
  geo.computeVertexNormals();

  const mat = (name, o) => Object.assign(new THREE.MeshStandardMaterial(o), { name });
  const plate = opts.plate ?? mat('helm-plate', {
    color: 0xc0c5cc, roughness: 0.40, metalness: 0.34,
    flatShading: true, side: THREE.DoubleSide,
  });
  const rim = opts.rim ?? mat('helm-rim', {
    color: 0x5c626b, roughness: 0.52, metalness: 0.30,
    flatShading: true, side: THREE.DoubleSide,
  });
  const shell = new THREE.Mesh(geo, [plate, rim]);
  shell.name = 'helm-shell';

  // ---- visor display: fills the slit aperture, flush with the plates ----
  const tex = screenTexture(THREE);
  const screen = mat('visor-screen', {
    color: 0x04060a, roughness: 0.15, metalness: 0.08, side: THREE.DoubleSide,
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.35,
  });
  const pos = [], uv = [];
  const quad = (corners) => {
    const [a, b, c, d] = corners;
    for (const [i, t] of [a, b, c, a, c, d]) {
      const p = w(i);
      pos.push(p[0], p[1], p[2]);
      uv.push(t[0], t[1]);
    }
  };
  quad([[2, [0, 0]], [1, [0.5, 0]], [4, [0.5, 1]], [3, [0, 1]]]);
  quad([[4, [0.5, 1]], [18, [0.5, 0]], [19, [1, 0]], [20, [1, 1]]]);
  for (const [i, t] of [[1, [0.45, 0]], [18, [0.55, 0]], [4, [0.5, 1]]]) {   // bridge between the eyes
    const p = w(i); pos.push(p[0], p[1], p[2]); uv.push(t[0], t[1]);
  }
  const visorGeo = new THREE.BufferGeometry();
  visorGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  visorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  visorGeo.computeVertexNormals();
  const visor = new THREE.Mesh(visorGeo, screen);
  visor.name = 'visor-screen';

  // ---- recessed throat between the cheek blades, so the helm reads solid ----
  const dark = mat('helm-void', { color: 0x0b0e13, roughness: 0.7, metalness: 0.12, side: THREE.DoubleSide });
  const back = (i, d) => { const p = w(i); return [p[0], p[1], p[2] - d]; };
  const tp = [];
  for (const i of [1, 9, 24, 1, 24, 18]) tp.push(...back(i, 0.014));
  const throatGeo = new THREE.BufferGeometry();
  throatGeo.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
  throatGeo.computeVertexNormals();
  const throat = new THREE.Mesh(throatGeo, dark);
  throat.name = 'helm-throat';

  const group = new THREE.Group();
  group.name = 'character-head';
  group.add(shell, visor, throat);
  return { group, screen };
}
