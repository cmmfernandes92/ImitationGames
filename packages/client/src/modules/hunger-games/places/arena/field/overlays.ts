/**
 * Ground-draped Capitol hex borders, outer marble apron or plain surround, and debug slot/corner guides for the field.
 */
import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { CLEAR, type BoardHex } from "../../../board/geometry.ts";
import { cornerOutline, CORNERS, slotOffset, slotOutline, SLOTS } from "../../../board/recipes/slots.ts";
import { makeApron } from "./apron.ts";
import type { FieldLayout } from "./layout.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Builds the Capitol's gold hex border lines draped over the sector terrain. */
export function buildHexBorders(params: {
  readonly layout: FieldLayout;
  readonly hexes: readonly BoardHex[];
  readonly outline: readonly [number, number][];
  readonly landAt: (x: number, z: number) => number;
  readonly scene: THREE.Scene;
}): { readonly mesh: THREE.Mesh; dispose(): void } {
  const { layout: L, hexes, outline, landAt, scene } = params;
  const B = L.hex.border;
  const half = B.width / 2;
  const seen = new Set<string>();
  const pos: number[] = [];
  const idx: number[] = [];
  const id = (x: number, z: number): string => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const [ax, az] = outline[i] as [number, number];
      const [bx, bz] = outline[(i + 1) % 6] as [number, number];
      const A: [number, number] = [h.centre[0] + ax, h.centre[1] + az];
      const Bp: [number, number] = [h.centre[0] + bx, h.centre[1] + bz];
      const edge = [id(A[0], A[1]), id(Bp[0], Bp[1])].sort().join("|");
      if (seen.has(edge)) continue;
      seen.add(edge);
      const len = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]);
      const n = Math.max(2, Math.ceil(len / 0.2));
      const tx = (Bp[0] - A[0]) / len;
      const tz = (Bp[1] - A[1]) / len;
      const nx = -tz * half;
      const nz = tx * half;
      const base = pos.length / 3;
      let prevUnder = true;
      for (let j = 0; j <= n; j++) {
        const u = -0.02 + (j / n) * (len + 0.04);
        const x = A[0] + tx * u;
        const z = A[1] + tz * u;
        const ground = Math.max(landAt(x + nx * 4, z + nz * 4), landAt(x - nx * 4, z - nz * 4), landAt(x, z));
        pos.push(x + nx, ground + B.lift, z + nz, x - nx, ground + B.lift, z - nz);
        const under = ground > B.under;
        if (j && !under && !prevUnder) {
          const a = base + (j - 1) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        prevUnder = under;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);
  const material = new THREE.MeshStandardMaterial({
    name: "hex-line", color: "#c9983c", roughness: B.glow ? 0.45 : 0.3, metalness: 1,
    emissive: "#c9983c", emissiveIntensity: B.glow, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "hex-lines";
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, dispose() { geometry.dispose(); material.dispose(); } };
}

/** Builds the perimeter apron (when a dome screen is configured) or flat surround outside the hex rim. */
export function buildSurround(params: {
  readonly layout: FieldLayout;
  readonly hexes: readonly BoardHex[];
  readonly outline: readonly [number, number][];
  readonly scene: THREE.Scene;
}): { readonly mesh: THREE.Object3D; readonly rim: [number, number][]; dispose(): void } {
  const { layout: L, hexes, outline, scene } = params;
  const seen = new Map<string, number>();
  const edges: { e: string; A: [number, number]; B: [number, number] }[] = [];
  const id = (x: number, z: number): string => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const [ax, az] = outline[i] as [number, number];
      const [bx, bz] = outline[(i + 1) % 6] as [number, number];
      const A: [number, number] = [h.centre[0] + ax, h.centre[1] + az];
      const Bp: [number, number] = [h.centre[0] + bx, h.centre[1] + bz];
      const e = [id(A[0], A[1]), id(Bp[0], Bp[1])].sort().join("|");
      seen.set(e, (seen.get(e) ?? 0) + 1);
      edges.push({ e, A, B: Bp });
    }
  }
  const rim = edges.filter((x) => seen.get(x.e) === 1);
  const next = new Map(rim.map((x) => [id(x.A[0], x.A[1]), x]));
  const loop: [number, number][] = [];
  const first = rim[0]!;
  for (let at: (typeof rim)[number] | undefined = first; at && loop.length <= rim.length; at = next.get(id(at.B[0], at.B[1]))) {
    loop.push(at.A);
    if (id(at.B[0], at.B[1]) === id(first.A[0], first.A[1])) break;
  }
  if (L.screen) {
    const apron = makeApron({ loop, radius: L.screen.radius + L.screen.margin, ...(L.screen.plate ? { stone: L.screen.plate } : {}) });
    scene.add(apron.group);
    return { mesh: apron.group, rim: loop, dispose: apron.dispose };
  }
  const shape = new THREE.Shape().absarc(0, 0, L.hex.surround.radius, 0, Math.PI * 2);
  shape.holes.push(new THREE.Path(loop.map(([x, z]) => new THREE.Vector2(x, -z))));
  const geometry = new THREE.ShapeGeometry(shape, 64).rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({ name: "beyond", color: L.hex.surround.color, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "beyond";
  mesh.position.y = -0.012;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, rim: loop, dispose() { geometry.dispose(); material.dispose(); } };
}

/** Builds toggleable debug guide lines showing slot outlines, clearance rings, and corner pads. */
export function buildGuides(params: {
  readonly hexes: readonly BoardHex[];
  readonly focus: readonly SectorId[];
  readonly hexSize: number;
  readonly heightAt: (x: number, z: number) => number;
  readonly scene: THREE.Scene;
}): { readonly group: THREE.Group; dispose(): void } {
  const { hexes, focus, hexSize: S, heightAt, scene } = params;
  const group = new THREE.Group();
  group.name = "guides";
  group.visible = false;
  const mats = new Map<string, THREE.LineBasicMaterial>();
  const mat = (color: number, opacity: number): THREE.LineBasicMaterial => {
    const k = `${color}:${opacity}`;
    let m = mats.get(k);
    if (!m) {
      m = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity, fog: false });
      mats.set(k, m);
    }
    return m;
  };
  const draped = (points: readonly [number, number][], cx: number, cz: number, color: number, opacity = 0.9, closed = true): void => {
    const pts: THREE.Vector3[] = [];
    const ring = closed ? [...points, points[0]!] : points;
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, az] = ring[i] as [number, number];
      const [bx, bz] = ring[i + 1] as [number, number];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
      for (let j = 0; j < n; j++) {
        const x = cx + ax + ((bx - ax) * j) / n;
        const z = cz + az + ((bz - az) * j) / n;
        pts.push(V(x, heightAt(x, z) + 0.04, z));
      }
    }
    pts.push(pts[0]!.clone());
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat(color, opacity));
    line.renderOrder = 20;
    group.add(line);
  };
  const circle = (r: number): [number, number][] => Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * Math.PI * 2) * r, Math.sin((i / 24) * Math.PI * 2) * r]);
  for (const h of hexes) {
    if (h.sector && !focus.includes(h.sector)) continue;
    const [cx, cz] = h.centre;
    for (const s of SLOTS) {
      draped(slotOutline(s, S), cx, cz, s === 0 ? 0xffc84a : 0x7fb4ff);
      const [sx, sz] = slotOffset(s, S);
      draped(circle(CLEAR).map(([x, z]): [number, number] => [sx + x, sz + z]), cx, cz, 0xff6a5a, 0.55);
    }
    for (const c of CORNERS) draped(cornerOutline(c, S), cx, cz, 0xe8dcc0, 0.6);
  }
  scene.add(group);
  return {
    group,
    dispose() {
      group.traverse((o) => {
        const line = o as THREE.Line;
        line.geometry?.dispose();
      });
      for (const m of mats.values()) m.dispose();
    },
  };
}
