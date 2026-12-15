import {
  archBlocks, boxBlock, pillarBlocks, ruinLine, stood, wallBlocks, type MasonryBlock,
} from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import type { PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FramePointRef, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { RuinConfig, RuinsWallSpec } from "./config.ts";
import type { RuinsLand } from "./land-spec.ts";

/**
 * Standing architectural stonework (walls, tower, arches, pillars, beams) and block metadata store.
 */

const DEG = Math.PI / 180;

/** Per-block layer, role label, rain ledge height, and lazy paint variation seeds. */
export interface BlockMeta {
  layer: "ground" | PlotLayer;
  what: string;
  ledge?: number;
  hue?: number;
  sort?: number;
}

/** Shared collection of laid masonry blocks and their metadata. */
export interface StoneworkStore {
  readonly laid: MasonryBlock[];
  readonly meta: WeakMap<MasonryBlock, BlockMeta>;
  metaOf(b: MasonryBlock): BlockMeta;
  lay(blocks: MasonryBlock[], layer: "ground" | PlotLayer, what: string): MasonryBlock[];
}

/** Creates an empty stonework store and populates walls, towers, arches, pillars, and beams. */
export function buildStructures({
  O, frame, land, rseed,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly rseed: () => number;
}): StoneworkStore {
  const M = O.stonework;
  const { point } = frame;
  const { height } = land;

  const laid: MasonryBlock[] = [];
  const meta = new WeakMap<MasonryBlock, BlockMeta>();
  const metaOf = (b: MasonryBlock): BlockMeta => {
    let m = meta.get(b);
    if (!m) {
      m = { layer: "major", what: "stone" };
      meta.set(b, m);
    }
    return m;
  };
  const lay = (blocks: MasonryBlock[], layer: "ground" | PlotLayer, what: string): MasonryBlock[] => {
    for (const b of blocks) {
      meta.set(b, { layer, what });
      laid.push(b);
    }
    return blocks;
  };

  const wall = (
    w: Omit<RuinsWallSpec, "from" | "to"> & { readonly from?: FramePointRef; readonly to?: FramePointRef },
    { from = point(w.from!), to = point(w.to!), datum = null }: { from?: readonly [number, number]; to?: readonly [number, number]; datum?: number | null } = {},
  ): MasonryBlock[] => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const dx = (to[0] - from[0]) / len;
    const dz = (to[1] - from[1]) / len;
    const ground = (s: number): number => height(from[0] + dx * s, from[1] + dz * s);
    let low = Infinity;
    for (let i = 0; i <= 12; i++) low = Math.min(low, ground((len * i) / 12));
    const zero = (datum ?? low) - 0.3;
    const lift = (datum ?? low) - zero;
    const top = ruinLine(w.top, { ragged: w.ragged ?? 0.15, bites: w.bites ?? 0.7, seed: rseed() });
    const blocks = wallBlocks({
      bonded: w.bonded ?? false,
      length: len,
      thick: w.thick ?? 0.7,
      height: (s) => top(s) + lift,
      foot: (s) => ground(s) - zero,
      course: w.course ?? M.course,
      long: w.long ?? M.long,
      wear: M.wear,
      cell: M.cell,
      seed: rseed(),
      openings: (w.openings ?? []).map((o) => ({ ...o, y: [o.y[0] + lift, o.y[1] + lift] as [number, number] })),
      strings: (w.strings ?? []).map((y) => y + lift),
    });
    return lay(stood(blocks, { at: [from[0], zero, from[1]], turn: Math.atan2(dz, dx) }), w.layer ?? "major", w.name);
  };

  for (const w of O.walls) wall(w);

  for (const t of O.towers) {
    const [cx, cz] = point(t.at);
    const a = t.turn * DEG;
    const u1: [number, number] = [Math.cos(a), Math.sin(a)];
    const u2: [number, number] = [-Math.sin(a), Math.cos(a)];
    const h = t.side / 2;
    const mid = h - t.thick / 2;
    const short = h - t.thick;
    const at = (p: number, q: number): [number, number] => [cx + u1[0] * p + u2[0] * q, cz + u1[1] * p + u2[1] * q];
    let low = Infinity;
    for (const [p, q] of [[-h, -h], [h, -h], [h, h], [-h, h], [0, 0]] as const) {
      const [ax, az] = at(p, q);
      low = Math.min(low, height(ax, az));
    }
    const each = { thick: t.thick, name: t.name, layer: "major" as const, ragged: 0.12, bites: 0.5, bonded: true };
    wall({ ...each, ...t.east }, { from: at(mid, -h), to: at(mid, h), datum: low });
    wall({ ...each, ...t.south }, { from: at(short, mid), to: at(-short, mid), datum: low });
    wall({ ...each, ...t.west }, { from: at(-mid, h), to: at(-mid, -h), datum: low });
    wall({ ...each, ...t.north }, { from: at(-short, -mid), to: at(short, -mid), datum: low });
  }

  for (const a of O.arches) {
    const [x, z] = point(a.at);
    const top = ruinLine(a.top, { ragged: a.ragged ?? 0.15, bites: a.bites ?? 0.45, seed: rseed() });
    const blocks = archBlocks({
      span: a.span, pier: a.pier, thick: a.thick, spring: a.spring, ring: a.ring, voussoirs: a.voussoirs, attic: a.attic,
      height: top, course: M.course, wear: M.wear * 1.1, cell: M.cell, seed: rseed(),
    });
    lay(stood(blocks, { at: [x, a.base - 0.04, z], turn: a.turn * DEG }), "major", a.name);
  }

  for (const p of O.pillars) {
    const [x, z] = point(p.at);
    const side = p.side ?? 0.8;
    const base = p.base ?? Math.min(height(x, z), height(x - side / 2, z - side / 2), height(x + side / 2, z + side / 2));
    const blocks = stood(
      pillarBlocks({ side, height: p.height + 0.3, seed: rseed(), wear: M.wear * 1.2, cell: M.cell, broken: p.whole ? 0 : 0.3 }),
      { at: [x, base, z], turn: (p.turn ?? 0) * DEG },
    );
    for (const b of blocks) b.round = true;
    lay(blocks, "major", "a pillar");
  }

  for (const b of O.beams) {
    const from = point(b.from);
    const to = point(b.to);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const base = Math.min(height(from[0], from[1]), height(to[0], to[1]));
    const beam = boxBlock({ s: [-b.over, len + b.over], y: [0, b.size[0]], t: [-b.size[1] / 2, b.size[1] / 2], wear: M.wear * 1.6, tone: 0.2, cell: M.cell, loose: true, whole: true });
    lay(stood([beam], { at: [from[0], base + b.y, from[1]], turn: Math.atan2(to[1] - from[1], to[0] - from[0]) }), "major", "a beam");
  }

  return { laid, meta, metaOf, lay };
}
