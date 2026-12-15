import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { range, rng } from "../../../stage/kit/rng.ts";
import { crumpledFoil } from "../../../stage/kit/textures.ts";

/**
 * Sponsor parachute: silver-foil canopy of billowing scalloped gores, join tapes, shroud lines, and a bronze load
 * clamp at the origin (whatever hangs is attached under y = 0).
 */

export interface ParachuteColors {
  readonly foil?: THREE.ColorRepresentation;
  readonly tape?: THREE.ColorRepresentation;
  readonly line?: THREE.ColorRepresentation;
  readonly clamp?: THREE.ColorRepresentation;
}

export interface ParachuteOptions {
  /** Canopy widest radius in metres. */
  readonly radius?: number;
  readonly gores?: number;
  /** Crown-to-widest height as a share of radius. */
  readonly depth?: number;
  /** Hem inward tuck under the widest point. */
  readonly tuck?: number;
  /** Outward swell of each gore between shroud lines. */
  readonly billow?: number;
  /** Upward arch of the hem between shroud lines. */
  readonly scallop?: number;
  /** Hem-to-load line length as a share of radius. */
  readonly lines?: number;
  readonly seed?: number;
  readonly colors?: ParachuteColors;
}

export interface Parachute {
  readonly group: THREE.Group;
  readonly radius: number;
  readonly mount: "air";
  /** Height of the canopy's sway centre over the origin (metres). */
  readonly centre: number;
  /** Height of the crown over the origin (metres). */
  readonly top: number;
  /** Height of the hem over the origin (metres). */
  readonly hem: number;
  update(dt: number): void;
  dispose(): void;
}

/** Default settings for a sponsor parachute. */
export const PARACHUTE_DEFAULTS = {
  radius: 1.4,
  gores: 12,
  depth: 0.84,
  tuck: 0.12,
  billow: 0.1,
  scallop: 0.11,
  lines: 0.7,
  seed: 3,
  colors: { foil: "#dfe3e8", tape: "#8d9299", line: "#d6d8dc", clamp: "#7a5a2c" },
} as const;

/** Builds a scalloped silver-foil parachute with its load clamp at the origin. */
export function makeParachute(options: ParachuteOptions = {}): Parachute {
  const O = { ...PARACHUTE_DEFAULTS, ...options, colors: { ...PARACHUTE_DEFAULTS.colors, ...options.colors } };
  const r = rng(O.seed * 13 + 5);
  const G = O.gores;
  const TAU = Math.PI * 2;
  const smooth = (a: number, b: number, v: number): number => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const sweep = (Math.PI / 2) * (1 + O.tuck);
  const cord = (v: number): [number, number] => [Math.sin(v * sweep) ** 0.9, O.depth * Math.cos(v * sweep)];
  const V0 = 0.035;
  const hemY = cord(1)[1];
  const hang = O.lines - hemY;
  const sheet = (g: number, f: number, v: number): [number, number, number] => {
    const [out, y] = cord(v);
    const a = ((g + f) / G) * TAU;
    const swell = Math.sin(Math.PI * f);
    const rad = out * (1 + O.billow * v ** 1.3 * swell);
    return [Math.sin(a) * rad, y + hang + O.scallop * swell * smooth(0.7, 1, v) ** 1.5, Math.cos(a) * rad];
  };

  // Canopy gores (separate sheets so gore seams stay sharp)
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const NF = 10;
  const NV = 20;
  const PANELS = 5;
  for (let g = 0; g < G; g++) {
    const first = pos.length / 3;
    const shift = r() * 5;
    const panels = Array.from({ length: PANELS + 1 }, () => 1 + range(r, -0.1, 0.06));
    for (let j = 0; j <= NV; j++) {
      const v = V0 + ((1 - V0) * j) / NV;
      const width = (TAU / G) * cord(v)[0];
      const tone = panels[Math.floor((j * PANELS) / (NV + 1))] as number;
      for (let i = 0; i <= NF; i++) {
        const f = i / NF;
        const k = tone * (0.86 + 0.14 * Math.sin(Math.PI * f));
        pos.push(...sheet(g, f, v));
        uv.push((f - 0.5) * width + shift, v * 1.75 + shift);
        col.push(k, k, k);
      }
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NF; i++) {
        const a = first + j * (NF + 1) + i;
        const b = a + 1;
        const c = a + NF + 1;
        const d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
  }
  // Seam tapes proud of the foil
  const TAPE = 0.009;
  for (let g = 0; g < G; g++) {
    const first = pos.length / 3;
    const a = (g / G) * TAU;
    for (let j = 0; j <= NV; j++) {
      const v = V0 + ((1 - V0) * j) / NV;
      const [out, y] = cord(v);
      const half = TAPE / Math.max(out, 0.05);
      for (const s of [-1, 1]) {
        pos.push(Math.sin(a + s * half) * (out + 0.004), y + hang + 0.002, Math.cos(a + s * half) * (out + 0.004));
        uv.push(s * TAPE, v * 1.75);
        col.push(0.5, 0.52, 0.55);
      }
    }
    for (let j = 0; j < NV; j++) {
      const p = first + j * 2;
      index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
    }
  }
  // Crown cap
  {
    const first = pos.length / 3;
    const [out, y] = cord(V0 * 1.6);
    const n = G * 2;
    pos.push(0, O.depth + hang + 0.012, 0);
    uv.push(0, 0);
    col.push(0.5, 0.52, 0.55);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      pos.push(Math.sin(a) * out, y + hang + 0.006, Math.cos(a) * out);
      uv.push(Math.sin(a) * out, Math.cos(a) * out);
      col.push(0.5, 0.52, 0.55);
    }
    for (let i = 0; i < n; i++) index.push(first, first + 1 + i, first + 2 + i);
  }
  const canopyGeo = new THREE.BufferGeometry();
  canopyGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  canopyGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  canopyGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  canopyGeo.setIndex(index);
  canopyGeo.computeVertexNormals();

  const foil = crumpledFoil({ seed: 7 + O.seed });
  foil.normal.repeat.set(1 / 1.5, 1 / 1.5);
  foil.normal.anisotropy = 8;
  const foilMat = new THREE.MeshStandardMaterial({
    name: "parachute-foil",
    color: O.colors.foil,
    vertexColors: true,
    metalness: 0.85,
    roughness: 0.44,
    envMapIntensity: 0.8,
    normalMap: foil.normal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(canopyGeo, foilMat);
  canopy.name = "parachute-canopy";
  canopy.castShadow = canopy.receiveShadow = true;

  // Shroud lines
  const UP = new THREE.Vector3(0, 1, 0);
  const to = new THREE.Vector3(0, 0.03, 0);
  const lineGeo = mergeGeometries(Array.from({ length: G }, (_, g) => {
    const from = new THREE.Vector3(...sheet(g, 0, 1));
    const run = new THREE.Vector3().subVectors(from, to);
    const length = run.length();
    const m = new THREE.Matrix4().compose(to.clone().lerp(from, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, run.normalize()), new THREE.Vector3(1, length, 1));
    return new THREE.CylinderGeometry(0.0032, 0.0032, 1, 5, 1, true).applyMatrix4(m);
  }));
  const lineMat = new THREE.MeshStandardMaterial({ name: "parachute-line", color: O.colors.line, roughness: 0.7, metalness: 0.1 });
  const lines = new THREE.Mesh(lineGeo, lineMat);
  lines.name = "parachute-lines";
  lines.castShadow = true;

  // Load clamp
  const clampGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.02, 0.028, 0.05, 8).translate(0, 0.03, 0),
    new THREE.CylinderGeometry(0.04, 0.05, 0.022, 8).translate(0, -0.004, 0),
  ]);
  const clampMat = new THREE.MeshStandardMaterial({ name: "parachute-clamp", color: O.colors.clamp, roughness: 0.45, metalness: 0.85, flatShading: true });
  const clamp = new THREE.Mesh(clampGeo, clampMat);
  clamp.castShadow = true;

  const group = new THREE.Group();
  group.name = "parachute";
  const rig = new THREE.Group();
  rig.add(canopy, lines, clamp);
  rig.scale.setScalar(O.radius);
  group.add(rig);

  let t = r() * 10;
  return {
    group,
    radius: O.radius,
    mount: "air",
    centre: (hang + O.depth * 0.45) * O.radius,
    top: (hang + O.depth) * O.radius,
    hem: O.lines * O.radius,
    update(dt) {
      t += dt;
      const s = 1 + 0.012 * Math.sin(t * 1.4) + 0.006 * Math.sin(t * 2.3 + 1);
      rig.scale.set(O.radius * s, O.radius * (2 - s), O.radius * s);
    },
    dispose() {
      for (const g of [canopyGeo, lineGeo, clampGeo]) g.dispose();
      for (const m of [foilMat, lineMat, clampMat]) m.dispose();
      foil.normal.dispose();
    },
  };
}
