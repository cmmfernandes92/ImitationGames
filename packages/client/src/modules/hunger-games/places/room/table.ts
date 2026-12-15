import * as THREE from "three";
import { makeFrames, type FrameLamp } from "../../../../stage/kit/building/wall-frame.ts";
import type { Builder, Point } from "../../../../stage/kit/builder.ts";
import { hexOutline } from "../../board.ts";
import type { ArenaTableSpec } from "../../layout.ts";

/**
 * Hexagonal Gamemakers' table plinth carrying the arena board, with corner kite posts, brass edge trim, slanted
 * aprons, recessed under-lamps, and additive light pools thrown onto the floor (`makePool`).
 */

export interface TableLightBar {
  readonly a: [number, number];
  readonly b: [number, number];
  readonly out: [number, number];
}

export interface BuiltTable {
  readonly radius: number;
  readonly apothem: number;
  outline(r: number): [number, number][];
  readonly lamps: readonly FrameLamp[];
  readonly bars: readonly TableLightBar[];
  readonly materials: readonly THREE.MeshStandardMaterial[];
}

export interface PoolOptions {
  readonly reach?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly gain?: number;
  readonly feather?: number;
  readonly y?: number;
}

export interface LightPool {
  readonly mesh: THREE.Mesh;
  dispose(): void;
}

/** Builds the hexagonal Gamemakers' table into `b` with circumradius `radius` metres. */
export function buildTable(
  b: Builder,
  M: Readonly<Record<string, THREE.MeshStandardMaterial>>,
  T: ArenaTableSpec,
  radius: number,
): BuiltTable {
  const hex = (r: number): [number, number][] => hexOutline([0, 0], r);
  const cos30 = Math.cos(Math.PI / 6);
  const stone = M[T.stone];
  const capitolBase = M.capitol;
  if (!stone) throw new Error(`table: missing material "${T.stone}"`);
  if (!capitolBase) throw new Error('table: missing material "capitol"');
  const top = T.height;
  const under = top - T.slab;
  const P = T.post;
  const A = T.apron;
  const t = T.trim;
  const lamps: FrameLamp[] = [];
  const bars: TableLightBar[] = [];

  const own: Record<string, THREE.MeshStandardMaterial> = { ...M };
  const ownCapitol = capitolBase.clone();
  ownCapitol.name = "capitol-table";
  own.capitol = ownCapitol;
  const { wall } = makeFrames(b, own, { lamps });

  const lid = (outline: readonly Point[], y: number): void => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z))));
    g.rotateX(Math.PI / 2);
    g.translate(0, y, 0);
    b.add(stone, g, { tone: b.tone() });
  };

  const body = hex(radius - T.inset / cos30);
  b.prism(stone, body, T.float, under);
  lid(body, T.float);
  b.prism(stone, hex(radius), under, top);
  lid(hex(radius), under);

  const corners = hex(radius);
  const posts = hex(radius - P.inset / cos30);
  const inner = hex(radius - (P.inset + P.depth) / cos30);
  for (let i = 0; i < 6; i++) {
    const [ax, az] = corners[i] as [number, number];
    const [bx, bz] = corners[(i + 1) % 6] as [number, number];
    const along: [number, number] = [(bx - ax) / radius, (bz - az) / radius];
    const mid: [number, number] = [(ax + bx) / 2, (az + bz) / 2];
    const ml = Math.hypot(mid[0], mid[1]);
    const out: [number, number] = [mid[0] / ml, mid[1] / ml];
    const W = wall([ax, az], along, out);

    // Corner kite post
    {
      const [px, pz] = posts[i] as [number, number];
      const [qx, qz] = posts[(i + 1) % 6] as [number, number];
      const [rx, rz] = posts[(i + 5) % 6] as [number, number];
      const toward = ([x, z]: [number, number]): [number, number] => {
        const l = Math.hypot(x - px, z - pz);
        return [px + ((x - px) / l) * P.width, pz + ((z - pz) / l) * P.width];
      };
      const kite: [number, number][] = [[px, pz], toward([qx, qz]), inner[i] as [number, number], toward([rx, rz])];
      const cx = kite.reduce((s, p) => s + p[0], 0) / 4;
      const cz = kite.reduce((s, p) => s + p[1], 0) / 4;
      kite.sort((p, q) => Math.atan2(p[0] - cx, p[1] - cz) - Math.atan2(q[0] - cx, q[1] - cz));
      b.prism(stone, kite, 0, under);
    }

    // Top and bottom brass edge trim
    W.block("capitol", [0, radius], [top - t, top + 0.001], [-t * 0.5, t * 0.5], 0.002);
    W.block("capitol", [0, radius], [under - 0.001, under + t], [-t * 0.5, t * 0.4], 0.002);

    // Slanted apron and lower brass line
    const u0 = P.width + A.gap;
    const u1 = radius - P.width - A.gap;
    const face = -T.inset + A.proud;
    W.sheet(T.stone, [[u0, under - 0.015], [u1, under - 0.015], [u1 - A.slant, A.low], [u0 + A.slant, A.low]], -T.inset - 0.01, face);
    W.block("capitol", [u0 + A.slant, u1 - A.slant], [A.low - t, A.low], [face - t, face + 0.003], 0.002);

    // Under-table lamps
    const L = T.lamp;
    const y = T.float - 0.01;
    const d = -T.inset - L.back;
    for (const [la, lb] of [[u0 - 0.02, u0 - 0.02 + L.length], [u1 + 0.02 - L.length, u1 + 0.02]] as const) {
      W.lamp("underglow", [la, y, d], [lb, y, d], L.width, [0, -1, 0.25]);
      const a = W.at(la, 0, d);
      const c = W.at(lb, 0, d);
      bars.push({ a: [a[0], a[2]], b: [c[0], c[2]], out });
    }
  }
  return { radius, apothem: radius * cos30, outline: hex, lamps, bars, materials: [stone, ownCapitol] };
}

/** Builds an additive floor light-pool mesh projecting outward from each under-table lamp bar. */
export function makePool(
  bars: readonly TableLightBar[],
  { reach = 0.7, color = "#ffb061", gain = 0.3, feather = 0.3, y = 0.004 }: PoolOptions = {},
): LightPool {
  const pos: number[] = [];
  const col: number[] = [];
  const nu = 8;
  const nv = 6;
  const smooth = (x: number): number => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
  };
  for (const bar of bars) {
    const dx = bar.b[0] - bar.a[0];
    const dz = bar.b[1] - bar.a[1];
    const length = Math.hypot(dx, dz);
    const ux = dx / length;
    const uz = dz / length;
    const whole = length + 2 * feather;
    const at = (i: number, j: number): { p: [number, number, number]; c: number } => {
      const u = -feather + (whole * i) / nu;
      const v = (reach * j) / nv;
      const ends = smooth(Math.min(u + feather, length + feather - u) / feather);
      const fall = 1 - j / nv;
      return { p: [bar.a[0] + ux * u + bar.out[0] * v, y, bar.a[1] + uz * u + bar.out[1] * v], c: ends * fall * fall * fall };
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = at(i, j);
        const b2 = at(i + 1, j);
        const c = at(i + 1, j + 1);
        const d = at(i, j + 1);
        for (const q of [a, b2, c, a, c, d]) {
          pos.push(q.p[0], q.p[1], q.p[2]);
          col.push(q.c, q.c, q.c);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const material = new THREE.MeshBasicMaterial({
    name: "table-pool",
    color: new THREE.Color(color).multiplyScalar(gain),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "table-pool";
  mesh.userData.noRays = true;
  mesh.renderOrder = 1;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
