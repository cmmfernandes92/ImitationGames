import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Facets, hammeredMaterial, V, type Prop } from "../../../stage/kit/facets.ts";
import { range, rng } from "../../../stage/kit/rng.ts";

/* ------------------------------------------------------------------ *
 * The jester's mask: an object, not a character.
 *
 *  face   — a long, beaked shell of flat hammered plates: arched brows
 *           over two almond eye holes, a ridge down the nose, a chin
 *           drawn out to a point. Open at the back, like any mask.
 *  horns  — three bent, tapering prisms: one either side, rising and
 *           drooping outward, and one in the middle that curls forward
 *           over the brow. Painted red and grey in panels, harlequin.
 *  bells  — a brass crotal on a link at each tip. They hang from their
 *           tips and sway a little.
 *
 * Everything is authored in "design units" where the face is 0.44 wide
 * and the whole mask about 1 tall, then scaled: `size` is its height
 * in metres. The origin is between the eyes, +z out of the face.
 * ------------------------------------------------------------------ */

type Pair = readonly [number, number];

/**
 * A bent, tapering prism: `sides` flat panels swept along `path`, closed at the root, drawn to a point at `tip`.
 * `radii[i]`: [across `ref`, across the other way] at path[i]. `paint(i, j)` → the colour of segment i, panel j.
 */
function horn(F: Facets, path: readonly THREE.Vector3[], radii: readonly Pair[], tip: THREE.Vector3, ref: THREE.Vector3, paint: (i: number, j: number) => THREE.Color, sides = 6): void {
  const at = (i: number) => path[Math.min(Math.max(i, 0), path.length - 1)] as THREE.Vector3;
  const rings = path.map((p, i) => {
    const t = new THREE.Vector3().subVectors(at(i + 1), at(i - 1)).normalize();
    const n = ref.clone().addScaledVector(t, -ref.dot(t)).normalize();
    const b = new THREE.Vector3().crossVectors(t, n);
    const [across, other] = radii[i] as Pair;
    return Array.from({ length: sides }, (_, j) => {
      const a = ((j + 0.5) / sides) * Math.PI * 2; // half a step round: an edge, not a face, leads
      return p.clone().addScaledVector(n, Math.cos(a) * across).addScaledVector(b, Math.sin(a) * other);
    });
  });
  const ring = (i: number, j: number) => (rings[i] as THREE.Vector3[])[j % sides] as THREE.Vector3;
  for (let i = 0; i < rings.length - 1; i++) {
    const inside = at(i).clone().lerp(at(i + 1), 0.5);
    for (let j = 0; j < sides; j++) F.poly([ring(i, j), ring(i, j + 1), ring(i + 1, j + 1), ring(i + 1, j)], paint(i, j), inside);
  }
  const last = rings.length - 1;
  for (let j = 0; j < sides; j++) F.poly([ring(last, j), ring(last, j + 1), tip], paint(last, j), at(last));
  F.poly(rings[0] as THREE.Vector3[], paint(0, 0), at(1), 0); // the root, hidden inside the head
}

/** A crotal bell hanging from the origin: staple, link, a faceted ball with a waist band and a slit. */
function bellGeometry(): { brass: THREE.BufferGeometry; dark: THREE.BufferGeometry } {
  const R = 0.048, y = -0.098;
  const at = <G extends THREE.BufferGeometry>(g: G, px: number, py: number, pz: number): G => {
    g.translate(px, py, pz);
    return g;
  };
  const staple = at(new THREE.BoxGeometry(0.03, 0.022, 0.012), 0, -0.006, 0);
  const link = new THREE.TorusGeometry(0.015, 0.0042, 4, 4);
  link.rotateZ(Math.PI / 4);
  at(link, 0, -0.03, 0);
  const lug = at(new THREE.BoxGeometry(0.014, 0.02, 0.009), 0, y + R + 0.004, 0);
  const ball = at(new THREE.SphereGeometry(R, 10, 7), 0, y, 0);
  const band = at(new THREE.CylinderGeometry(R + 0.0025, R + 0.0025, 0.008, 10, 1, true), 0, y, 0);
  const brass = mergeGeometries([staple, link, lug, ball, band].map((g) => g.toNonIndexed()));
  brass.computeVertexNormals();
  // the slit: a dark seam under the ball from front to back, ending in a round hole either end
  const arc = 0.8 * Math.PI;
  const slit = new THREE.TorusGeometry(R - 0.001, 0.0038, 4, 14, arc);
  slit.rotateZ((Math.PI - arc) / 2);
  slit.rotateX(Math.PI);
  slit.rotateY(Math.PI / 2);
  at(slit, 0, y, 0);
  const holes = [-1, 1].map((s) => at(new THREE.SphereGeometry(0.0085, 8, 6), 0, y - R * Math.cos(arc / 2), s * R * Math.sin(arc / 2)));
  const dark = mergeGeometries([slit, ...holes].map((g) => g.toNonIndexed()));
  return { brass, dark };
}

// ---------- the face: one half, mirrored. Points are [x, y, z]; x = 0 is the middle ridge ----------
const POINTS = {
  F0: [0, 0.215, 0.1], FT: [0.135, 0.19, 0.05], // top of the forehead
  B0: [0, 0.075, 0.168], BP: [0.11, 0.108, 0.158], BO: [0.218, 0.03, 0.06], // the brow arch, standing proud: middle, peak, outer end
  N0: [0, 0.0, 0.178], NT: [0, -0.165, 0.275], U0: [0, -0.2, 0.165], NS: [0.045, -0.105, 0.17], // nose: bridge, tip, under, flank
  // the eye hole, an almond set back under the brow: inner corner, along the top, outer corner, back along the bottom
  EI: [0.04, -0.036, 0.15], E1: [0.085, 0.012, 0.126], E2: [0.14, 0.022, 0.104], EO: [0.186, 0.0, 0.07], E3: [0.14, -0.036, 0.1], E4: [0.085, -0.052, 0.126],
  CM: [0.115, -0.118, 0.13], CK: [0.205, -0.085, 0.05], // cheek: front, bone
  JM: [0.07, -0.275, 0.115], J: [0.165, -0.21, 0.03], // jaw
  C1: [0, -0.305, 0.135], CT: [0, -0.43, 0.1], // the chin's ridge and its point
  T: [0.238, 0.05, -0.02], // temple
  // the rim, turned back
  F0B: [0, 0.26, 0.0], FTB: [0.16, 0.225, -0.04], TB: [0.245, 0.04, -0.09], CB: [0.215, -0.1, -0.05], JB: [0.165, -0.225, -0.04], CTB: [0, -0.425, 0.04],
} as const satisfies Record<string, readonly [number, number, number]>;
type PointName = keyof typeof POINTS;
const EYE: readonly PointName[] = ["EI", "E1", "E2", "EO", "E3", "E4"];
// each plate: its corners, then its paint on the wearer's left (the viewer's right) and on the other side
const G = "grey", R = "red";
const PLATES: readonly (readonly [readonly PointName[], "grey" | "red", "grey" | "red"])[] = [
  [["F0", "B0", "BP"], G, G], [["F0", "BP", "FT"], G, R], [["FT", "BP", "BO"], G, R], [["FT", "BO", "T"], G, G], // forehead
  [["B0", "EI", "E1", "BP"], G, G], [["BP", "E1", "E2"], G, G], [["BP", "E2", "EO", "BO"], G, G], // the brow plate over the eye
  [["B0", "N0", "EI"], G, G], [["N0", "NS", "E4", "EI"], G, G], // beside the nose
  [["E4", "CM", "E3"], G, R], [["NS", "CM", "E4"], G, G], [["E3", "CM", "CK"], G, G], [["E3", "CK", "EO"], G, G], // under the eye
  [["BO", "EO", "CK"], G, G], [["BO", "CK", "T"], G, G], // the eye's outer corner to the temple
  [["N0", "NT", "NS"], G, G], [["NT", "U0", "NS"], G, G], // the beak
  [["NS", "U0", "JM"], G, G], [["U0", "C1", "JM"], G, G], [["NS", "JM", "CM"], G, G], // down to the chin
  [["CM", "JM", "J"], G, R], [["CM", "J", "CK"], G, G],
  [["C1", "CT", "JM"], G, G], [["JM", "CT", "J"], R, G],
  [["F0", "FT", "FTB", "F0B"], G, G], [["FT", "T", "TB", "FTB"], G, G], // the rim
  [["T", "CK", "CB", "TB"], G, G], [["CK", "J", "JB", "CB"], G, G], [["J", "CT", "CTB", "JB"], G, G],
];

export interface JesterMaskOptions {
  /** Its height in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly colors?: { readonly grey?: string; readonly red?: string; readonly brass?: string };
}

export function makeJesterMask({ size = 0.6, seed = 7, colors: { grey = "#77736b", red = "#822823", brass: brassColor = "#7c5e2a" } = {} }: JesterMaskOptions = {}): Prop & { readonly bells: readonly THREE.Group[] } {
  const r = rng(seed);
  const GREY = new THREE.Color(grey), RED = new THREE.Color(red), BLACK = new THREE.Color(0x000000);
  const F = new Facets(r), D = new Facets(r); // painted plates; the dark behind the eyes

  const INSIDE = V(0, -0.05, -0.3);
  for (const side of [1, -1]) {
    const at = (name: PointName) => V(POINTS[name][0] * side, POINTS[name][1], POINTS[name][2]);
    for (const [names, left, right] of PLATES) F.poly(names.map(at), (side > 0 ? left : right) === R ? RED : GREY, INSIDE);
    // the eye: the thickness of the plate round the hole, and darkness behind it
    const hole = EYE.map(at), n = hole.length;
    const centre = hole.reduce((c, p) => c.add(p), V(0, 0, 0)).divideScalar(n);
    const back = hole.map((p) => p.clone().lerp(centre, 0.1).add(V(0, 0, -0.04)));
    const h = (list: readonly THREE.Vector3[], i: number) => list[i % n] as THREE.Vector3;
    for (let i = 0; i < n; i++) D.poly([h(hole, i), h(hole, i + 1), h(back, i + 1), h(back, i)], BLACK, centre, 0);
    D.poly(back, BLACK, INSIDE, 0);
  }

  // ---------- the horns ----------
  // harlequin: long panels that swap colour at the bend, never the same as the panel beside them
  const harlequin = (flip: number) => (i: number, j: number) => ((Math.floor(i / 2) + j + flip) % 2 ? RED : GREY);
  const tips: THREE.Vector3[] = [];
  for (const side of [1, -1]) {
    const m = (x: number, y: number, z: number) => V(x * side, y, z);
    const tip = m(0.428, 0.035, 0.03);
    horn(
      F,
      [m(0.1, 0.1, -0.06), m(0.21, 0.3, -0.05), m(0.36, 0.385, -0.03), m(0.455, 0.3, -0.01), m(0.452, 0.15, 0.015)],
      [[0.075, 0.12], [0.075, 0.115], [0.065, 0.1], [0.05, 0.075], [0.032, 0.045]],
      tip, V(0, 0, 1), harlequin(side > 0 ? 0 : 1),
    );
    tips.push(tip);
  }
  {
    const tip = V(0.062, 0.285, 0.262);
    horn(
      F,
      [V(0, 0.12, -0.07), V(0, 0.36, -0.08), V(0.01, 0.54, -0.01), V(0.035, 0.56, 0.14), V(0.055, 0.42, 0.24)],
      [[0.15, 0.1], [0.135, 0.1], [0.1, 0.085], [0.07, 0.06], [0.04, 0.04]],
      tip, V(1, 0, 0), harlequin(0),
    );
    tips.push(tip);
  }

  // ---------- materials ----------
  const paint = hammeredMaterial("jester-paint", { tile: 0.17, seed: 5 + seed, side: THREE.DoubleSide });
  const bump = paint.bumpMap;
  const dark = new THREE.MeshBasicMaterial({ name: "jester-dark", color: 0x000000, side: THREE.DoubleSide });
  const brass = new THREE.MeshStandardMaterial({ name: "jester-brass", color: brassColor, metalness: 0.9, roughness: 0.48, bumpMap: bump, bumpScale: 0.8, flatShading: true });
  const slit = new THREE.MeshStandardMaterial({ name: "jester-slit", color: 0x030302, roughness: 1 });

  // ---------- assembly ----------
  const group = new THREE.Group();
  group.name = "jester-mask";
  const body = new THREE.Group(); // everything, in design units, scaled once
  const shell = new THREE.Mesh(F.geometry(), paint);
  shell.name = "shell";
  const sockets = new THREE.Mesh(D.geometry(), dark);
  sockets.name = "sockets";
  shell.castShadow = shell.receiveShadow = true;
  body.add(shell, sockets);

  const bellGeo = bellGeometry();
  const swings: { turn: number; phase: number; pace: number }[] = [];
  const bells = tips.map((tip, i) => {
    const bell = new THREE.Group();
    bell.name = `bell-${i}`;
    bell.position.copy(tip);
    const ball = new THREE.Mesh(bellGeo.brass, brass);
    ball.castShadow = ball.receiveShadow = true;
    bell.add(ball, new THREE.Mesh(bellGeo.dark, slit));
    bell.rotation.y = range(r, -0.5, 0.5); // no two slits quite in line
    swings.push({ turn: bell.rotation.y, phase: r() * 6.28, pace: range(r, 0.9, 1.4) });
    body.add(bell);
    return bell;
  });

  // scale to `size` metres tall
  const box = new THREE.Box3().setFromObject(body);
  const k = size / (box.max.y - box.min.y);
  body.scale.setScalar(k);
  group.add(body);

  let t = 0;
  return {
    group,
    bells,
    mount: "wall",
    size: box.getSize(new THREE.Vector3()).multiplyScalar(k),
    /** The bells hang from their tips and sway a little, each at its own pace. */
    update(dt) {
      t += dt;
      bells.forEach((bell, i) => {
        const { phase, pace, turn } = swings[i] as (typeof swings)[number];
        bell.rotation.set(Math.sin(t * pace * 0.83 + phase * 1.7) * 0.035, turn, Math.sin(t * pace + phase) * 0.06);
      });
    },
    dispose() {
      shell.geometry.dispose();
      sockets.geometry.dispose();
      bellGeo.brass.dispose();
      bellGeo.dark.dispose();
      bump?.dispose();
      for (const m of [paint, dark, brass, slit]) m.dispose();
    },
  };
}
