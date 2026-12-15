import * as THREE from "three";
import { bar, Facets, lathe, V } from "../../../../stage/kit/facets.ts";
import type { Random } from "../../../../stage/kit/rng.ts";
import type { BodyRig, JackerMaterials, PieceBuilder } from "./types.ts";

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const BALL = new THREE.IcosahedronGeometry(1, 1);

/** Creates the per-wasp piece builder that accumulates faceted stone and gold meshes. */
export function createPieceBuilder(
  r: Random,
  mat: THREE.Material,
  goldMat: THREE.Material,
  geos: THREE.BufferGeometry[],
): PieceBuilder {
  return (
    name: string,
    parent: THREE.Object3D,
    at: THREE.Vector3,
    build: (F: Facets, G: Facets) => void,
    material: THREE.Material = mat,
    wear = 0.3,
  ): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    g.position.copy(at);
    const F = new Facets(r, { wear });
    const G = new Facets(r, { wear: 0.22 });
    build(F, G);
    for (const [facets, m] of [[F, material], [G, goldMat]] as const) {
      if (facets.empty) continue;
      const geometry = facets.geometry();
      geos.push(geometry);
      g.add(new THREE.Mesh(geometry, m));
    }
    parent.add(g);
    return g;
  };
}

/** Builds the tracker jacker thorax, head, compound eyes, antennae, segmented abdomen, and sting. */
export function buildBody(
  frame: THREE.Group,
  piece: PieceBuilder,
  seed: number,
  materials: JackerMaterials,
): BodyRig {
  const { STONE, GOLD, DEEP, WHITE, eyeMat } = materials;

  const stoneCut = (
    centre: THREE.Vector3,
    radii: THREE.Vector3,
    pick: (mid: THREE.Vector3) => readonly [Facets, THREE.Color],
    { rough = 0.1, tone = 0.16 }: { rough?: number; tone?: number } = {},
  ): void => {
    const p = BALL.getAttribute("position");
    const key = seed * 1.7;
    const push = (d: THREE.Vector3): number => {
      const h = Math.sin(Math.round(d.x * 1e3) * 12.9898 + Math.round(d.y * 1e3) * 78.233 + Math.round(d.z * 1e3) * 37.719 + key) * 43758.5453;
      return 1 + rough * ((h - Math.floor(h)) * 2 - 1);
    };
    for (let i = 0; i < p.count; i += 3) {
      const way = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
      const mid = (way[0] as THREE.Vector3).clone().add(way[1] as THREE.Vector3).add(way[2] as THREE.Vector3).normalize();
      const [into, color] = pick(mid);
      into.poly(way.map((d) => d.clone().multiplyScalar(push(d)).multiply(radii).add(centre)), color, centre, tone);
    }
  };

  const shard = (F: Facets, base: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3], tip: THREE.Vector3, color: THREE.Color, tone = 0.1): void => {
    const inside = base[0].clone().add(base[1]).add(base[2]).add(tip).multiplyScalar(0.25);
    for (let i = 0; i < 3; i++) F.poly([base[i] as THREE.Vector3, base[(i + 1) % 3] as THREE.Vector3, tip], color, inside, tone);
    F.poly(base, color, inside, tone);
  };

  // Thorax and waist
  piece("thorax", frame, V(0, 0, 0), (F, G) => {
    stoneCut(V(0, 0.335, 0.155), V(0.112, 0.118, 0.14), () => [F, STONE], { rough: 0.12 });
    stoneCut(V(0, 0.325, 0.045), V(0.078, 0.08, 0.065), () => [F, STONE], { rough: 0.12 });
    lathe(G, [[0.036, 0], [0.044, 0.02], [0.036, 0.05]], 6, DEEP, { matrix: new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.315, 0.005) });
  });

  // Head, eyes and antennae
  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 0.325, 0.285);
  frame.add(head);
  piece("skull", head, V(0, 0, 0), (F, G) => {
    stoneCut(V(0, -0.015, 0.075), V(0.086, 0.098, 0.074), (d) => (d.z > 0.5 && d.y < 0 ? [G, DEEP] : [F, STONE]), { rough: 0.1 });
    for (const s of [-1, 1]) shard(G, [V(s * 0.055, -0.085, 0.09), V(s * 0.024, -0.09, 0.13), V(s * 0.018, -0.075, 0.08)], V(s * 0.008, -0.185, 0.14), DEEP);
  });
  piece("eyes", head, V(0, 0, 0), (F) => {
    for (const s of [-1, 1]) stoneCut(V(s * 0.06, 0.002, 0.098), V(0.034, 0.064, 0.05), () => [F, WHITE], { rough: 0.05, tone: 0.2 });
  }, eyeMat, 0.38);
  const feelers = [-1, 1].map((s) => piece(`feeler-${s < 0 ? "right" : "left"}`, head, V(s * 0.026, 0.065, 0.125), (_F, G) => {
    const path = [V(0, 0, 0), V(s * 0.02, 0.075, 0.04), V(s * 0.045, 0.1, 0.13), V(s * 0.065, 0.06, 0.24), V(s * 0.078, -0.04, 0.33)];
    path.slice(1).forEach((p, i) => bar(G, path[i] as THREE.Vector3, p, 0.014 - i * 0.002, i ? GOLD : DEEP));
  }));

  // Segmented abdomen and sting
  const RADIUS = [0.085, 0.14, 0.156, 0.146, 0.122, 0.092, 0.058] as const;
  const LENGTH = [0.075, 0.09, 0.09, 0.085, 0.078, 0.066] as const;
  const alongBack = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  const rings: THREE.Group[] = [];
  LENGTH.forEach((length, i) => {
    const parent = i ? (rings[i - 1] as THREE.Group) : frame;
    const at = i ? V(0, 0, -(LENGTH[i - 1] as number)) : V(0, 0.315, 0.0);
    const a = RADIUS[i] as number;
    const b = RADIUS[i + 1] as number;
    const mid = lerp(a, b, 0.5) * 1.03;
    rings.push(piece(`ring-${i + 1}`, parent, at, (F, G) => {
      lathe(F, [[a * 0.7, -0.012], [a, 0.004], [mid, length * 0.46], [mid * 0.9, length * 0.5]], 8, STONE, { matrix: alongBack, tone: 0.14 });
      lathe(G, [[mid * 0.9, length * 0.44], [mid * 1.05, length * 0.5], [b * 1.12, length], [b * 0.8, length]], 8, GOLD, { matrix: alongBack, tone: 0.14 });
    }));
  });
  const sting = piece("sting", rings[5] as THREE.Group, V(0, 0, -LENGTH[5]), (_F, G) => {
    lathe(G, [[0.046, -0.01], [0.058, 0.004], [0.05, 0.03], [0.042, 0.034], [0.036, 0.06], [0.024, 0.064]], 8, (band) => (band === 2 || band === 4 ? DEEP.clone().multiplyScalar(0.55) : DEEP), { matrix: alongBack });
    lathe(G, [[0.026, 0.05], [0.018, 0.12], [0, 0.25]], 6, GOLD, { matrix: alongBack, tone: 0.06 });
  });

  return { head, feelers, rings, sting };
}
