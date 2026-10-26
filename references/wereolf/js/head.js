/* Character head — faceted low-poly war-helm whose visor IS the face:
 * a flush display band set into the front facets, no head inside. */

const TAU = Math.PI * 2;
const N = 12;                       // radial facets (30° each) — chunky low-poly
const VISOR_ROW = 5;                // quad row between rings[5] and rings[6]
const VISOR_QUADS = [10, 11, 0, 1]; // front span, −60°…+60°, left → right

// y, half-width, half-depth, front keel (nose/crest ridge push)
const RINGS = [
  { y:  0.430, rx: 0.030, rz: 0.034, keel: 0.004 },
  { y:  0.398, rx: 0.072, rz: 0.078, keel: 0.008 },
  { y:  0.345, rx: 0.118, rz: 0.122, keel: 0.010 },
  { y:  0.285, rx: 0.145, rz: 0.147, keel: 0.008 },
  { y:  0.243, rx: 0.152, rz: 0.157, keel: 0.004 },  // brow shelf
  { y:  0.228, rx: 0.150, rz: 0.153, keel: 0.000 },  // visor top
  { y:  0.172, rx: 0.147, rz: 0.150, keel: 0.000 },  // visor bottom
  { y:  0.140, rx: 0.146, rz: 0.146, keel: 0.012 },
  { y:  0.075, rx: 0.132, rz: 0.140, keel: 0.016 },
  { y:  0.020, rx: 0.100, rz: 0.116, keel: 0.014 },
  { y: -0.010, rx: 0.062, rz: 0.072, keel: 0.008 },
];

const vert = (ring, i) => {
  const a = (i % N) * TAU / N;
  const kf = Math.max(0, Math.cos(a));
  return [ring.rx * Math.sin(a), ring.y, ring.rz * Math.cos(a) + ring.keel * kf ** 3];
};

function screenTexture(THREE) {
  const w = 1024, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');

  g.fillStyle = '#04060a';
  g.fillRect(0, 0, w, h);

  // faint horizon band + scanlines: a display that is idling, not a face
  const band = g.createLinearGradient(0, 0, 0, h);
  band.addColorStop(0, 'rgba(70,140,220,0.10)');
  band.addColorStop(0.55, 'rgba(30,70,130,0.04)');
  band.addColorStop(1, 'rgba(10,20,40,0)');
  g.fillStyle = band;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(140,200,255,0.055)';
  for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);

  // tick marks along the bottom edge
  g.fillStyle = 'rgba(150,205,255,0.22)';
  for (let x = 40; x < w - 40; x += 34) g.fillRect(x, h - 26, 3, 10);

  for (const cx of [w * 0.335, w * 0.665]) {
    const cy = h * 0.46;
    const halo = g.createRadialGradient(cx, cy, 0, cx, cy, 118);
    halo.addColorStop(0, 'rgba(226,244,255,1)');
    halo.addColorStop(0.16, 'rgba(150,214,255,0.95)');
    halo.addColorStop(0.42, 'rgba(50,132,235,0.45)');
    halo.addColorStop(1, 'rgba(12,40,90,0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(cx, cy, 118, 0, TAU); g.fill();

    const core = g.createRadialGradient(cx, cy, 0, cx, cy, 34);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.5, 'rgba(215,238,255,0.9)');
    core.addColorStop(1, 'rgba(120,190,255,0)');
    g.fillStyle = core;
    g.beginPath(); g.arc(cx, cy, 34, 0, TAU); g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildHead(THREE) {
  const group = new THREE.Group();
  group.name = 'character-head';

  const mat = (name, o) => Object.assign(new THREE.MeshStandardMaterial(o), { name });
  const plate     = mat('helm-plate',      { color: 0xc3c8cf, roughness: 0.40, metalness: 0.34, flatShading: true });
  const plateDark = mat('helm-plate-dark', { color: 0x7e858e, roughness: 0.48, metalness: 0.32, flatShading: true });
  const slot      = mat('helm-slot',       { color: 0x0a0d12, roughness: 0.55, metalness: 0.20 });
  const screenTex = screenTexture(THREE);
  const screen    = mat('visor-screen', {
    color: 0x04060a, roughness: 0.16, metalness: 0.10,
    emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 1.35, map: screenTex,
  });

  // ---- shell: faceted rings, visor quads left open for the display ----
  const light = [], dark = [];
  const push = (arr, ...pts) => { for (const p of pts) arr.push(p[0], p[1], p[2]); };

  for (let r = 0; r < RINGS.length - 1; r++) {
    for (let i = 0; i < N; i++) {
      if (r === VISOR_ROW && VISOR_QUADS.includes(i)) continue;
      const A = vert(RINGS[r], i), B = vert(RINGS[r + 1], i);
      const C = vert(RINGS[r + 1], i + 1), D = vert(RINGS[r], i + 1);
      const cosMid = Math.cos((i + 0.5) * TAU / N);
      const isLight = cosMid > 0.45 ? true
        : cosMid > -0.2 ? (r + i) % 2 === 0
        : r % 2 === 0 && i % 3 === 0;
      const arr = isLight ? light : dark;
      push(arr, A, B, C);
      push(arr, A, C, D);
    }
  }
  // crown cap + closed underside
  const apex = [0, 0.452, 0.008], base = [0, -0.026, 0.004];
  for (let i = 0; i < N; i++) {
    const t0 = vert(RINGS[0], i), t1 = vert(RINGS[0], i + 1);
    push(i % 2 ? dark : light, apex, t0, t1);
    const bLast = RINGS[RINGS.length - 1];
    push(dark, base, vert(bLast, i + 1), vert(bLast, i));
  }

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute([...light, ...dark], 3));
  shellGeo.addGroup(0, light.length / 3, 0);
  shellGeo.addGroup(light.length / 3, dark.length / 3, 1);
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, [plate, plateDark]);
  shell.name = 'helm-shell';
  group.add(shell);

  // ---- visor display: fills the aperture flush with the helmet surface ----
  const pos = [], uv = [];
  VISOR_QUADS.forEach((i, k) => {
    const u0 = k / VISOR_QUADS.length, u1 = (k + 1) / VISOR_QUADS.length;
    const A = vert(RINGS[VISOR_ROW], i), B = vert(RINGS[VISOR_ROW + 1], i);
    const C = vert(RINGS[VISOR_ROW + 1], i + 1), D = vert(RINGS[VISOR_ROW], i + 1);
    const out = (p) => {                       // nudge outward: no seam, tiny bright rim
      const l = Math.hypot(p[0], p[2]) || 1;
      return [p[0] * (1 + 0.014 / l * 0.14), p[1], p[2] * (1 + 0.014 / l * 0.14)];
    };
    for (const [p, t] of [[A, [u0, 1]], [B, [u0, 0]], [C, [u1, 0]], [A, [u0, 1]], [C, [u1, 0]], [D, [u1, 1]]]) {
      const q = out(p);
      pos.push(q[0], q[1], q[2]);
      uv.push(t[0], t[1]);
    }
  });
  const visorGeo = new THREE.BufferGeometry();
  visorGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  visorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  visorGeo.computeVertexNormals();
  const visor = new THREE.Mesh(visorGeo, screen);
  visor.name = 'visor-screen';
  group.add(visor);

  // ---- engraved vents flanking the nose keel ----
  for (const sx of [-1, 1]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.088, 0.03), slot);
    v.name = `face-vent-${sx < 0 ? 'l' : 'r'}`;
    v.position.set(sx * 0.031, 0.088, 0.121);
    v.rotation.x = -0.16;
    group.add(v);
  }

  // ---- neck column + stacked gorget plates ----
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.070, 0.09, 8), plateDark);
  neck.name = 'neck';
  neck.position.y = -0.055;
  neck.rotation.y = Math.PI / 8;
  group.add(neck);

  const collars = [
    { rt: 0.104, rb: 0.136, h: 0.055, y: -0.082, seg: 6, rot: 0,            m: plate },
    { rt: 0.150, rb: 0.186, h: 0.050, y: -0.132, seg: 6, rot: Math.PI / 6,  m: plateDark },
  ];
  collars.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(c.rt, c.rb, c.h, c.seg, 1, false), c.m);
    m.name = `gorget-${i + 1}`;
    m.geometry.computeVertexNormals();
    m.position.y = c.y;
    m.rotation.y = c.rot;
    group.add(m);
  });

  return { group, screen, screenTex };
}
