import * as THREE from "three";
import type { GeodesicDome } from "../../../../../stage/kit/geometry/geodesic.ts";
import { applyDomePaneShader, LINE_FRAG, LINE_VERT } from "./shaders.ts";
import type { ResolvedDomeOptions } from "./types.ts";

/** Built geometry, materials, cell-state texture, and light backing a force-field dome. */
export interface DomeStructure {
  readonly group: THREE.Group;
  readonly field: THREE.Group;
  readonly state: Float32Array;
  readonly cellTex: THREE.DataTexture;
  readonly shared: {
    readonly tCells: { value: THREE.DataTexture };
    readonly uTime: { value: number };
    readonly uInside: { value: number };
    readonly uStrength: { value: number };
  };
  readonly color: THREE.Color;
  readonly seatMat: THREE.MeshStandardMaterial;
  readonly light: THREE.PointLight;
  readonly glow: THREE.Color;
  readonly touching: readonly (readonly number[])[];
  dispose(): void;
}

/** Builds the dome's adjacency graph, edge ribbons, reflective panes, brass seat, and point light. */
export function buildDomeStructure(lattice: GeodesicDome, O: ResolvedDomeOptions): DomeStructure {
  const R = O.radius;
  const { nodes, edges, cells } = lattice;
  const N = cells.length;

  const edgeKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const edgeIndex = new Map(edges.map((e, i) => [edgeKey(e.a, e.b), i]));
  const edgeCells: number[][] = edges.map(() => []);
  cells.forEach((cell, ci) => {
    const c = cell.corners;
    for (let k = 0; k < c.length; k++) {
      const ei = edgeIndex.get(edgeKey(c[k] as number, c[(k + 1) % c.length] as number)) as number;
      (edgeCells[ei] as number[]).push(ci);
    }
  });
  const neighbours = cells.map(() => new Set<number>());
  for (const [a, b] of edgeCells) {
    if (a !== undefined && b !== undefined) {
      (neighbours[a] as Set<number>).add(b);
      (neighbours[b] as Set<number>).add(a);
    }
  }
  const touching = neighbours.map((s) => [...s]);

  const group = new THREE.Group();
  group.name = "dome";
  const field = new THREE.Group();
  field.scale.setScalar(R);
  field.visible = false;
  group.add(field);

  const state = new Float32Array(N * 4);
  const cellTex = new THREE.DataTexture(state, N, 1, THREE.RGBAFormat, THREE.FloatType);
  cellTex.minFilter = cellTex.magFilter = THREE.NearestFilter;
  cellTex.needsUpdate = true;

  const shared = {
    tCells: { value: cellTex },
    uTime: { value: 0 },
    uInside: { value: O.inside ? 1 : 0 },
    uStrength: { value: 1 },
  };
  const color = new THREE.Color(O.color);
  const flash = new THREE.Color(O.flash);
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
  const mark = (mesh: THREE.Mesh, order: number, name: string): THREE.Mesh => {
    mesh.frustumCulled = false;
    mesh.userData.noRays = true;
    mesh.renderOrder = order;
    mesh.name = name;
    field.add(mesh);
    return mesh;
  };
  const inst = (array: Float32Array, size: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(array, size);

  // Edge ribbons
  const lineGeo = new THREE.InstancedBufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  lineGeo.setIndex([0, 1, 2, 0, 2, 3]);
  lineGeo.instanceCount = edges.length;
  lineGeo.setAttribute("aA", inst(Float32Array.from(edges.flatMap((e) => nodes[e.a] as readonly [number, number, number])), 3));
  lineGeo.setAttribute("aB", inst(Float32Array.from(edges.flatMap((e) => nodes[e.b] as readonly [number, number, number])), 3));
  lineGeo.setAttribute("aCells", inst(Float32Array.from(edgeCells.flatMap(([a, b]) => [a as number, b ?? (a as number)])), 2));
  const lineMat = new THREE.ShaderMaterial({
    name: "dome-lines",
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    side: THREE.DoubleSide,
    ...additive,
    uniforms: {
      ...shared,
      uColor: { value: color },
      uFlashColor: { value: flash },
      uCore: { value: O.lines.core },
      uHalo: { value: O.lines.halo },
      uGain: { value: O.lines.gain },
      uGlow: { value: O.lines.glow },
      uFlash: { value: O.lines.flash },
      uUneven: { value: new THREE.Vector2(O.lines.uneven[0], O.lines.uneven[1]) },
    },
  });
  mark(new THREE.Mesh(lineGeo, lineMat), 6, "dome-lines");

  // Translucent reflective panes
  const pos: number[] = [];
  const nor: number[] = [];
  const cellOf: number[] = [];
  const within: number[] = [];
  cells.forEach((cell, ci) => {
    const pts = cell.corners.map((i) => nodes[i] as readonly [number, number, number]);
    const mean = [0, 1, 2].map((k) => pts.reduce((s, p) => s + (p[k] as number), 0) / pts.length) as [number, number, number];
    const l = Math.hypot(mean[0], mean[1], mean[2]);
    const mid: [number, number, number] = [mean[0] / l, mean[1] / l, mean[2] / l];
    for (let i = 0; i < pts.length; i++) {
      for (const p of [mid, pts[i] as readonly [number, number, number], pts[(i + 1) % pts.length] as readonly [number, number, number]]) {
        pos.push(p[0], p[1], p[2]);
        nor.push(cell.centre[0], cell.centre[1], cell.centre[2]);
        cellOf.push(ci);
      }
      within.push(1, 0, 0);
    }
  });
  const paneGeo = new THREE.BufferGeometry();
  paneGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  paneGeo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  paneGeo.setAttribute("aCell", new THREE.Float32BufferAttribute(cellOf, 1));
  paneGeo.setAttribute("aWithin", new THREE.Float32BufferAttribute(within, 1));
  const G = O.panes;
  const paneUniforms = {
    uTint: { value: color },
    uClear: { value: G.clear },
    uEdge: { value: G.edge },
    uSoft: { value: G.soft },
    uTurned: { value: G.turned },
    uPaneFlash: { value: G.flash },
  };
  const paneMat = new THREE.MeshPhysicalMaterial({
    name: "dome-panes",
    color: 0x000000,
    roughness: G.roughness,
    metalness: 0,
    ior: G.ior,
    envMapIntensity: G.reflect,
    side: O.inside ? THREE.BackSide : THREE.DoubleSide,
    ...additive,
  });
  applyDomePaneShader(paneMat, shared, paneUniforms);
  mark(new THREE.Mesh(paneGeo, paneMat), 5, "dome-panes");

  // Brass seat torus
  const seatMat = new THREE.MeshStandardMaterial({ name: "dome-seat", color: 0xb98a3a, roughness: 0.34, metalness: 0.9, emissive: color, emissiveIntensity: 0 });
  const seat = new THREE.Mesh(new THREE.TorusGeometry(R, O.seat, 6, 240), seatMat);
  seat.rotation.x = Math.PI / 2;
  seat.position.y = 0.002;
  seat.name = "dome-seat";
  group.add(seat);

  const light = new THREE.PointLight(color, 0, O.light.reach, 2);
  light.position.set(0, R * 0.55, 0);
  group.add(light);
  const glow = new THREE.Color(0);

  return {
    group,
    field,
    state,
    cellTex,
    shared,
    color,
    seatMat,
    light,
    glow,
    touching,
    dispose() {
      for (const g of [lineGeo, paneGeo, seat.geometry]) g.dispose();
      for (const m of [lineMat, paneMat, seatMat]) m.dispose();
      cellTex.dispose();
    },
  };
}
