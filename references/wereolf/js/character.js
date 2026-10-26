/* Unit 01 — Warden: full figure.
 * Head from helmet.js; body after the reference — a tall chamfered robe pillar
 * split by a dark central channel, two free-hanging block arms, no neck.
 * Everything is carved from one procedural knapped-stone material. */
import { buildHelmet } from './helmet.js';

// ---- deterministic rng so the stone is the same every load ----
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Knapped-stone maps: toroidal Voronoi facets → colour + bump, tileable. */
function stoneMaps(THREE, { size = 512, cells = 64, seed = 7 } = {}) {
  const r = rng(seed);
  const pts = [], shade = [], height = [];
  for (let i = 0; i < cells; i++) {
    pts.push([r() * size, r() * size]);
    shade.push(0.90 + r() * 0.16);       // graphite: low facet contrast
    height.push(0.45 + r() * 0.5);
  }
  const col = document.createElement('canvas'); col.width = col.height = size;
  const bmp = document.createElement('canvas'); bmp.width = bmp.height = size;
  const gc = col.getContext('2d'), gb = bmp.getContext('2d');
  const ic = gc.createImageData(size, size), ib = gb.createImageData(size, size);
  const half = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let d1 = 1e9, d2 = 1e9, k = 0;
    for (let i = 0; i < cells; i++) {
      let dx = Math.abs(x - pts[i][0]), dy = Math.abs(y - pts[i][1]);
      if (dx > half) dx = size - dx;
      if (dy > half) dy = size - dy;
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; k = i; } else if (d < d2) d2 = d;
    }
    const edge = Math.sqrt(d2) - Math.sqrt(d1);          // 0 on a facet ridge
    let s = shade[k];
    if (edge < 1.2) s *= 0.72;                           // fine cleavage seam
    else if (edge < 3.5) s *= 1.05;                      // soft sheen beside it
    // in-facet gradient: each flake tilts slightly
    const gx = (x - pts[k][0]) / size, gy = (y - pts[k][1]) / size;
    s += (gx * 0.35 + gy * 0.2) * (shade[k] - 0.98) * 4;
    const g = Math.max(0, Math.min(255, 120 * s));
    const o = (y * size + x) * 4;
    ic.data[o] = g - 2; ic.data[o + 1] = g; ic.data[o + 2] = g + 4; ic.data[o + 3] = 255;  // cool, blue-black
    let h = height[k] * 255 - (edge < 1.8 ? 40 : 0);
    ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = Math.max(0, h); ib.data[o + 3] = 255;
  }
  gc.putImageData(ic, 0, 0);
  gb.putImageData(ib, 0, 0);
  // pitting + soot: the reference stone is peppered with dark pores
  // graphite flake glints: sparse tiny bright specks over a smooth dark body
  for (let i = 0; i < size * size * 0.006; i++) {
    const v = r() > 0.35 ? 255 : 0;
    gc.fillStyle = `rgba(${v},${v},${v},${0.06 + r() * 0.14})`;
    const px = r() * size, py = r() * size, w = 0.8 + r() * 1.2;
    gc.fillRect(px, py, w, w);
  }
  for (let i = 0; i < 14; i++) {                          // broad damp staining
    const px = r() * size, py = r() * size, rad = size * (0.1 + r() * 0.18);
    const g = gc.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(0,0,0,0.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    gc.fillStyle = g; gc.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  const wrap = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(col, true), bump: wrap(bmp, false) };
}

/** Box-projected UVs per triangle (non-indexed geometry), `scale` = tiles per unit. */
function boxUV(THREE, geo, scale = 2.2) {
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const v = [a, b, c][k];
      let u, w;
      if (ax >= ay && ax >= az) { u = v.z; w = v.y; }
      else if (ay >= az) { u = v.x; w = v.z; }
      else { u = v.x; w = v.y; }
      uv[(i + k) * 2] = u * scale; uv[(i + k) * 2 + 1] = w * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Chamfered prism from a top-view outline, extruded along world Y (bottom at y0). */
function pillar(THREE, shape, height, y0, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 2 * bevel, bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 1, bevelOffset: -bevel, curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);                    // shape y → -z, extrusion → +y
  geo.translate(0, y0 + bevel, 0);
  return geo;
}
function chamferedRect(THREE, w, d, c, notch) {
  const hw = w / 2, hd = d / 2, s = new THREE.Shape();
  s.moveTo(-hw + c, hd); s.lineTo(hw - c, hd); s.lineTo(hw, hd - c); s.lineTo(hw, -hd + c); s.lineTo(hw - c, -hd);
  if (notch) {                                   // front channel (front = -y here)
    const [cw, cd] = notch;
    s.lineTo(cw / 2, -hd); s.lineTo(cw / 2, -hd + cd); s.lineTo(-cw / 2, -hd + cd); s.lineTo(-cw / 2, -hd);
  }
  s.lineTo(-hw + c, -hd); s.lineTo(-hw, -hd + c); s.lineTo(-hw, hd - c); s.closePath();
  return s;
}

/** Carved lettering decal: recessed dark glyphs with a lit lower edge, transparent elsewhere. */
function carvedText(THREE, text, w = 256, h = 1024) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.translate(w / 2, h / 2); g.rotate(Math.PI / 2);          // read top → bottom
  g.font = `600 ${w * 0.62}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.letterSpacing = `${w * 0.16}px`;
  g.fillStyle = 'rgba(200,205,215,0.55)'; g.fillText(text, 3, 4);    // catch-light on the lower lip
  g.fillStyle = 'rgba(0,0,0,0.9)';        g.fillText(text, -2, -2);  // shadowed upper lip
  g.fillStyle = '#14161a';                g.fillText(text, 0, 0);    // floor of the cut
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const b = document.createElement('canvas'); b.width = w; b.height = h;
  const gb = b.getContext('2d');
  gb.fillStyle = '#fff'; gb.fillRect(0, 0, w, h);
  gb.translate(w / 2, h / 2); gb.rotate(Math.PI / 2);
  gb.font = g.font; gb.textAlign = 'center'; gb.textBaseline = 'middle'; gb.letterSpacing = g.letterSpacing;
  gb.fillStyle = '#000'; gb.fillText(text, 0, 0);
  const bump = new THREE.CanvasTexture(b);
  return { map, bump };
}

export function buildCharacter(THREE) {
  const { map, bump } = stoneMaps(THREE);
  const std = (name, o) => Object.assign(new THREE.MeshStandardMaterial(o), { name });
  const stone = std('graphite', {
    color: 0x8e9299, map, bumpMap: bump, bumpScale: 0.35,
    roughness: 0.38, metalness: 0.55, flatShading: true, side: THREE.DoubleSide,
  });
  const stoneDark = std('graphite-inner', {
    color: 0x4a4d53, map, bumpMap: bump, bumpScale: 0.25,
    roughness: 0.5, metalness: 0.45, flatShading: true, side: THREE.DoubleSide,
  });
  const voidMat = std('robe-void', { color: 0x0a0a0b, roughness: 0.85, metalness: 0.05 });
  const onyx = std('onyx', { color: 0x0b0c0f, roughness: 0.28, metalness: 0.35 });

  // ---- head (materials swapped to the stone) ----
  const { group: head, screen } = buildHelmet(THREE, { plate: stone, rim: stoneDark });
  for (const m of head.children) {
    if ([].concat(m.material).some((x) => x === stone || x === stoneDark)) m.geometry = boxUV(THREE, m.geometry, 3);
  }

  // ---- proportions (head cap ≈ 0.38 tall, sits straight on the shoulders) ----
  const W = 0.44, D = 0.28, H = 1.10, TOP = -0.30, ZC = -0.17;   // torso (head clears the shoulders)
  const CW = 0.10, CD = 0.06;                                     // channel
  const AW = 0.12, AD = 0.13, AH = 0.62, GAP = 0.03;              // arms

  const torsoGeo = boxUV(THREE, pillar(THREE, chamferedRect(THREE, W, D, 0.05, [CW, CD]), H, TOP - H, 0.03));
  torsoGeo.translate(0, 0, ZC);
  const torso = new THREE.Mesh(torsoGeo, stone); torso.name = 'robe';

  // channel back wall reads as a black slot, not lit stone
  const slot = new THREE.Mesh(new THREE.BoxGeometry(CW - 0.02, H - 0.05, 0.012), voidMat);
  slot.position.set(0, TOP - H / 2, ZC + D / 2 - CD + 0.008); slot.name = 'robe-slot';

  const armShape = chamferedRect(THREE, AW, AD, 0.03);
  const arms = [-1, 1].map((side) => {
    const g = boxUV(THREE, pillar(THREE, armShape, AH, TOP - AH, 0.025));
    g.translate(side * (W / 2 + GAP + AW / 2), 0, ZC + 0.01);
    const m = new THREE.Mesh(g, stone); m.name = side < 0 ? 'arm-left' : 'arm-right';
    return m;
  });

  // ---- nape: fills the hollow between the back of the helm and the shoulders ----
  const nape = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.19), stoneDark);
  nape.position.set(0, TOP + 0.07, -0.145); nape.name = 'nape';
  nape.geometry = boxUV(THREE, nape.geometry, 3);

  // ---- chest insignia: carved WARDEN down the right slab, onyx medallion on the left ----
  const FRONT = ZC + D / 2, SLAB = (CW / 2 + W / 2 - 0.05) / 2;   // centre of the flat face, inside the chamfer
  const t = carvedText(THREE, 'WARDEN');
  const inscription = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.44), std('inscription', {
    map: t.map, transparent: true, bumpMap: t.bump, bumpScale: -1.2,
    roughness: 0.55, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  inscription.position.set(SLAB, TOP - 0.30, FRONT + 0.001); inscription.name = 'inscription';

  const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 48), onyx);
  medallion.rotation.x = Math.PI / 2;
  medallion.position.set(-SLAB, TOP - 0.20, FRONT + 0.002); medallion.name = 'medallion-logo-slot';
  const bezel = new THREE.Mesh(new THREE.RingGeometry(0.046, 0.055, 48), voidMat);
  bezel.position.set(-SLAB, TOP - 0.20, FRONT + 0.001); bezel.name = 'medallion-bezel';

  // faint visor spill on the cheek blades and chest
  const glow = new THREE.PointLight(0x7cb8ff, 0.5, 0.9, 2);
  glow.position.set(0, 0.02, 0.12); glow.name = 'visor-glow';

  const group = new THREE.Group();
  group.name = 'warden';
  group.add(head, nape, torso, slot, ...arms, inscription, medallion, bezel, glow);
  return { group, screen, glow };
}
