import * as THREE from "three";
import type { Point, Triple } from "../builder.ts";
import { EMITTER_LIGHT, type EmitterKind, type EmitterLight } from "../emitters.ts";
import { merge, NIGHT_FINISH, type Loose } from "../recipes/layout-util.ts";
import type { RecipeOverrides } from "../materials.ts";
import { OUTSIDE, type OutsideOptions } from "../outside.ts";
import type { PropMaker, PropSource } from "../prop.ts";
import { RESIDENT, type ResidentOptions } from "../resident.ts";
import { FURNITURE, SMALL_PROPS } from "./furniture.ts";
import type { InstrumentKind, InstrumentOptions } from "./instrument.ts";
import { OPENINGS, type Panel, type Reach } from "./openings.ts";
import { makeWalls, RIB_POSTS, WALL_NAMES, type Shell, type Wall, type WallName, type Walls } from "./walls.ts";

/* ------------------------------------------------------------------ *
 * A house layout: plain data, and what is done to it before it is
 * built.
 *
 *   name, title, seed
 *   shell       x, z: [from, to] the room on the floor (metres, world);
 *               height, wall (thickness); ribs: [z…] the portal frames
 *               across the room; purlins: [x…]; ribAxis: "x" (the frames
 *               span x, as described) or "z" (a quarter turn: ribs: [x…],
 *               purlins: [z…]) — by default they stand square to the view
 *               toward the moon window; corbels: which walls;
 *               cladding: { <wall>: { depth: [min, max] } }
 *   openings    [{ id, type, wall, u, …options }]   see openings.ts
 *   furniture   [{ id, type, …where, …options, props: [{ type, at: [x, z] }], light: {…} }]
 *               where is one of:
 *                 wall + u (+ out)    against a wall, u metres from its left end as you face it
 *                 on + side           hung on an opening's mount, e.g. a window's left pilaster
 *                 at: [x, z] (+ rot)  free on the floor (world metres; rot in degrees)
 *               see furniture.ts. A prop is one of its small props, or a thing made on its own
 *               (by the makers the house is given), which also takes size and turn.
 *   hangings    [{ id, type, wall, u, y, size, …options }] things made on their own, hung on a wall:
 *               y is the height of its middle. The cladding leaves a bare panel behind each,
 *               `margin` wider than the object, with a `board` set in it (a material's name, or false).
 *   resident    at: [x, z] where the orb floats; plinth, orb
 *   instrument  type, on: <furniture id>, offset: [x, z] on its surface, turn (degrees),
 *               acting: { eyes } how the resident's eyes turn when it works   see instrument.ts
 *   light       moon: { window: <opening id>, disc, from (directions in that window wall's frame: x along,
 *               y up, −z out through the window), color, intensity }, rim, hemi, env,
 *               and fire / lantern / candle: what each kind of emitter gives
 *   outside     the land seen through the window
 *   post        exposure, bloom, grade, beam (the moonbeam in the air)
 *   camera      fov, home: { position, target }   (worked out when left out)
 *   materials   recipe overrides by name                      see materials.ts
 *
 * Walls are "back" (−z), "right" (+x), "front" (+z), "left" (−x).
 * Everything except shell.x, shell.z, one window and the resident has a
 * default. resolveHouse() fills those in; checkHouse() says what
 * collides or falls outside, as warnings: it never refuses to build.
 * ------------------------------------------------------------------ */

export interface OpeningSource {
  readonly id?: string;
  readonly type: string;
  readonly wall: WallName;
  /** Its centre, in metres from the wall's left end as you face it. */
  readonly u: number;
  readonly [option: string]: unknown;
}
export interface Opening extends OpeningSource {
  readonly id: string;
  readonly reach: Reach;
}

export interface FurnitureSource {
  readonly id?: string;
  readonly type: string;
  readonly wall?: WallName;
  readonly u?: number;
  readonly out?: number;
  readonly on?: string;
  readonly side?: string;
  readonly at?: Point;
  readonly rot?: number;
  readonly props?: readonly PropSource[];
  /** What its own flame or lamp gives, over the layout's. */
  readonly light?: Partial<EmitterLight>;
  readonly [option: string]: unknown;
}
export interface Furniture extends FurnitureSource {
  readonly id: string;
}

export interface HangingSource {
  readonly id?: string;
  readonly type: string;
  readonly wall: WallName;
  readonly u: number;
  /** The height of its middle. */
  readonly y?: number;
  readonly margin?: number;
  readonly board?: string | false;
  readonly size?: number;
  readonly [option: string]: unknown;
}
export interface Hanging extends HangingSource {
  readonly id: string;
  readonly y: number;
  readonly margin: number;
  readonly board: string | false;
}

export interface HouseLayout {
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly shell: Shell;
  readonly openings: readonly Opening[];
  readonly furniture: readonly Furniture[];
  readonly hangings: readonly Hanging[];
  readonly resident: ResidentOptions & { readonly at: Point };
  /** What the resident works at, if anything. */
  readonly instrument: InstrumentOptions | null;
  readonly light: Readonly<Record<EmitterKind, EmitterLight>> & {
    readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number };
    readonly moon: { readonly window: string; readonly disc: Triple; readonly from: Triple; readonly color: string; readonly intensity: number; readonly target?: Triple };
    /** Moonlight off the deep sill, rimming the resident from behind. */
    readonly rim: { readonly color: string; readonly intensity: number };
    readonly env: { readonly intensity: number; readonly window: Triple; readonly fire: Triple; readonly dark: string; readonly from?: Triple };
  };
  readonly outside: OutsideOptions;
  readonly post: {
    readonly exposure: number;
    readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
    readonly grade: { readonly vignette: number; readonly grain: number };
    /** The moonbeam in the air. */
    readonly beam: { readonly color: string; readonly strength: number; readonly g: number; readonly dust: number };
  };
  readonly camera: { readonly fov: number; readonly home?: { readonly position: Triple; readonly target: Triple } };
  readonly materials: RecipeOverrides;
}

type Given = "shell" | "openings" | "furniture" | "hangings" | "resident" | "instrument" | "materials";
/** A layout as it is written: only the room's size, a window and where the resident floats must be given. */
export type HouseSource = Loose<Omit<HouseLayout, Given>> & {
  readonly shell: Pick<Shell, "x" | "z"> & Partial<Shell>;
  readonly openings: readonly OpeningSource[];
  readonly furniture?: readonly FurnitureSource[];
  readonly hangings?: readonly HangingSource[];
  readonly resident: Loose<ResidentOptions> & { readonly at: Point };
  readonly instrument?: Loose<Omit<InstrumentOptions, "type" | "on">> & { readonly type: string; readonly on: string; readonly [option: string]: unknown };
  readonly materials?: RecipeOverrides;
};

const SHELL = { height: 3.9, wall: 1.0, corbels: ["left", "right", "back"], cladding: {} } as const satisfies Partial<Shell>;
const INSTRUMENT = { offset: [0, 0], acting: { eyes: { color: "#c49cff", core: "#f8f0ff", light: "#b48cff" } } } as const;

const DEFAULTS: Omit<HouseLayout, Given | "light"> & { readonly light: Omit<HouseLayout["light"], "moon"> & { readonly moon: Omit<HouseLayout["light"]["moon"], "window"> } } = {
  name: "house",
  title: "A house",
  seed: 11,
  light: {
    hemi: { sky: "#223048", ground: "#0c0907", intensity: 0.5 },
    moon: { disc: [0.17, 0.17, -1], from: [0.3, 0.62, -1], color: "#a8bce8", intensity: 2.6 },
    rim: { color: "#9ab0e8", intensity: 4.5 },
    env: { intensity: 0.5, window: [0.35, 0.42, 0.62], fire: [2.5, 0.9, 0.3], dark: "#0b0908" },
    ...EMITTER_LIGHT,
  },
  outside: OUTSIDE,
  post: { exposure: 1.0, ...NIGHT_FINISH, beam: { color: "#9fb4e6", strength: 0.06, g: 0.3, dust: 700 } },
  camera: { fov: 44 },
};

/**
 * A layout with every default filled in, ids given, and each opening's `reach` worked out. Throws on what
 * cannot be built. `instruments`: the makers the house will be given.
 */
export function resolveHouse(source: HouseSource, instruments: Readonly<Record<string, InstrumentKind>> = {}): HouseLayout {
  const { shell, openings: sourceOpenings, furniture: sourceFurniture = [], hangings: sourceHangings = [], resident, instrument: sourceInstrument, materials, ...rest } = source;
  const L = merge<typeof DEFAULTS>(DEFAULTS, rest as Loose<typeof DEFAULTS>);
  const name = L.name;
  for (const k of ["x", "z"] as const) if (!(shell[k][1] > shell[k][0])) throw new Error(`layout "${name}": shell.${k} must be [from, to]`);

  const windows = sourceOpenings.filter((o) => o.type === "window");
  const first = windows[0];
  if (!first) throw new Error(`layout "${name}": a house needs a window for the moon`);
  const moonWindow = rest.light?.moon?.window ?? first.id ?? "window";
  // the ribs frame the view toward the moon window: across it, whichever wall it is in
  const moonWall = (windows.find((w) => (w.id ?? "window") === moonWindow) ?? first).wall;
  const ribAxis = shell.ribAxis ?? (moonWall === "left" || moonWall === "right" ? "z" : "x");
  // ribs about every 3.5 m, the first close to the wall they start from; purlins a quarter in from either side
  const [r0, r1] = ribAxis === "z" ? shell.x : shell.z, [p0, p1] = ribAxis === "z" ? shell.z : shell.x;
  const n = Math.max(1, Math.round((r1 - r0) / 3.5));
  const S: Shell = {
    ...SHELL,
    ...shell,
    ribAxis,
    ribs: shell.ribs ?? Array.from({ length: n }, (_, i) => (n === 1 ? (r0 + r1) / 2 : r0 + 0.9 + (i * (r1 - r0 - 2.3)) / (n - 1))),
    purlins: shell.purlins ?? [p0 + (p1 - p0) * 0.26, p1 - (p1 - p0) * 0.24],
  };

  const count: Record<string, number> = {};
  const idOf = (entry: { readonly id?: string; readonly type: string }): string => {
    const nth = (count[entry.type] = (count[entry.type] ?? 0) + 1);
    return entry.id ?? (nth === 1 ? entry.type : `${entry.type}-${nth}`);
  };
  const openings = sourceOpenings.map((o): Opening => {
    const kind = OPENINGS[o.type];
    if (!kind) throw new Error(`layout "${name}": unknown opening type "${o.type}"`);
    const r = { ...kind.defaults, ...o, id: idOf(o) };
    if (!WALL_NAMES.includes(r.wall)) throw new Error(`layout "${name}": opening "${r.id}" needs a wall (${WALL_NAMES.join(", ")})`);
    return { ...r, reach: kind.reach(r, S.height) };
  });
  const furniture = sourceFurniture.map((f): Furniture => {
    const kind = FURNITURE[f.type];
    if (!kind) throw new Error(`layout "${name}": unknown furniture type "${f.type}"`);
    return { ...kind.defaults, ...f, id: idOf(f) };
  });
  const hangings = sourceHangings.map((h): Hanging => {
    const r = { y: 1.7, margin: 0.1, board: "wood", ...h, id: idOf(h) };
    if (!WALL_NAMES.includes(r.wall) || typeof r.u !== "number") throw new Error(`layout "${name}": hanging "${r.id}" needs a wall (${WALL_NAMES.join(", ")}) and u`);
    return r;
  });

  const ids = [...openings, ...furniture, ...hangings].map((e) => e.id);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) throw new Error(`layout "${name}": the id "${twice}" is used twice`);
  if (!openings.some((w) => w.type === "window" && w.id === moonWindow)) throw new Error(`layout "${name}": light.moon.window "${moonWindow}" is not a window`);

  let instrument: InstrumentOptions | null = null;
  if (sourceInstrument) {
    const kind = instruments[sourceInstrument.type];
    if (!kind) throw new Error(`layout "${name}": unknown instrument "${sourceInstrument.type}"`);
    instrument = merge<InstrumentOptions>({ idle: 0.3, ...INSTRUMENT, ...kind.defaults, type: sourceInstrument.type, on: sourceInstrument.on }, sourceInstrument as Loose<InstrumentOptions>);
    if (!furniture.some((f) => f.id === sourceInstrument.on)) throw new Error(`layout "${name}": instrument.on "${sourceInstrument.on}" is not a piece of furniture`);
  }
  const { at, ...stand } = resident;
  return {
    ...L,
    light: { ...L.light, moon: { ...L.light.moon, window: moonWindow } },
    shell: S,
    openings,
    furniture,
    hangings,
    resident: { ...merge<ResidentOptions>(RESIDENT, stand), at },
    instrument,
    materials: materials ?? {},
  };
}

/** What a built opening offers to hang things on. */
export interface Mounts {
  readonly wall: Wall;
  readonly mounts: Readonly<Record<string, Triple>> | undefined;
}

/**
 * The frame a piece of furniture is built in (its own coordinates → world). `mounts`: what the built openings
 * offer to hang things on, by opening id; only needed for pieces placed with `on`.
 */
export function pieceFrame(f: Furniture, walls: Walls, mounts: Readonly<Record<string, Mounts>> = {}): THREE.Matrix4 {
  if (f.on !== undefined) {
    const host = mounts[f.on], at = host?.mounts?.[f.side ?? "left"];
    if (!host || !at) throw new Error(`"${f.id}": nothing to hang on at "${f.on}" (${f.side ?? "left"})`);
    return host.wall.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(at[0], 0, at[2]));
  }
  if (f.wall !== undefined) return walls[f.wall].frame(f.u ?? 0, f.out ?? 0);
  const [x, z] = f.at ?? [0, 0];
  return new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(f.rot ?? 0)));
}

const over = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - 0.01 && b0 < a1 - 0.01;

/**
 * What is wrong with where something hangs. `rect`: the panel it takes on its wall (known once the object is
 * made); `others`: the panels already taken on that wall, as [id, panel].
 */
export function checkHanging(L: HouseLayout, walls: Walls, h: Hanging, rect: Panel, others: readonly (readonly [string, Panel])[] = []): string[] {
  const warn: string[] = [], wall = walls[h.wall], S = L.shell, [u0, u1, y0, y1] = rect;
  if (u0 < 0.6 || u1 > wall.length - 0.6) warn.push(`${h.id}: reaches into the corner of the ${h.wall} wall`);
  if (y0 < 0.3 || y1 > S.height - (S.corbels.includes(h.wall) ? 1.1 : 0.1)) warn.push(`${h.id}: hangs too ${y0 < 0.3 ? "low" : "high"} on the ${h.wall} wall`);
  for (const o of L.openings) {
    if (o.wall !== h.wall) continue;
    if (o.reach.skip.some(([a, b, c, d]) => over(u0, u1, a, b) && over(y0, y1, c, d))) warn.push(`${h.id} and ${o.id} overlap`);
    else if (o.reach.cut && over(u0, u1, ...o.reach.cut) && !o.reach.skip.some(([a, b]) => over(u0, u1, a, b))) warn.push(`${h.id}: hangs over the pilaster of ${o.id}`);
  }
  const posts = RIB_POSTS[S.ribAxis][h.wall];
  if (posts !== undefined) for (const p of S.ribs) if (over(u0, u1, posts * p - wall.a - 0.34, posts * p - wall.a + 0.34)) warn.push(`${h.id}: hangs over a rib post`);
  for (const [id, [a, b, c, d]] of others) if (over(u0, u1, a, b) && over(y0, y1, c, d)) warn.push(`${h.id} and ${id} overlap`);
  return warn;
}

/**
 * What a resolved layout gets wrong without being unbuildable: things that overlap, stand in a rib, or leave
 * the room. `props`: the makers the house will be given.
 */
export function checkHouse(L: HouseLayout, props: Readonly<Record<string, PropMaker>> = {}): string[] {
  const warn: string[] = [];
  const { x: [x0, x1], z: [z0, z1] } = L.shell;
  const walls = makeWalls(L.shell);
  /** [label, xa, xb, za, zb] of everything that stands on the floor */
  const boxes: [string, number, number, number, number][] = [];
  /** A rectangle in a wall's frame (u0..u1 along, `depth` out) as a box on the floor. */
  const againstWall = (label: string, wall: Wall, u0: number, u1: number, depth: number) => {
    const p = wall.world([wall.a + u0, 0, wall.c]), q = wall.world([wall.a + u1, 0, wall.c + depth]);
    boxes.push([label, Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.z, q.z), Math.max(p.z, q.z)]);
  };

  for (const o of L.openings) {
    const wall = walls[o.wall];
    for (const [u0, u1] of o.reach.skip) if (u0 < 0 || u1 > wall.length) warn.push(`${o.id}: reaches past the end of the ${o.wall} wall`);
    if (o.reach.foot) againstWall(o.id, wall, ...o.reach.foot);
  }
  for (const f of L.furniture) {
    for (const p of f.props ?? []) if (!SMALL_PROPS[p.type] && !props[p.type]) warn.push(`${f.id}: unknown prop "${p.type}"`);
    if (f.on !== undefined) {
      const host = L.openings.find((o) => o.id === f.on);
      if (!host) warn.push(`${f.id}: hangs on "${f.on}", which is not an opening`);
      else if (host.type !== "window" || host.pilasters === false) warn.push(`${f.id}: "${f.on}" has nowhere to hang it (only a window's pilasters do)`);
      continue;
    }
    if (f.wall !== undefined) {
      const wall = walls[f.wall];
      if (!(f.u !== undefined && f.u >= 0 && f.u <= wall.length)) warn.push(`${f.id}: u = ${f.u} is not on the ${f.wall} wall (0 to ${wall.length})`);
    } else if (!f.at) {
      warn.push(`${f.id}: needs a place: "wall" and "u", or "on" and "side", or "at"`);
      continue;
    }
    const foot = FURNITURE[f.type]?.foot(f);
    if (!foot) continue;
    // its footprint, carried into the room by its frame
    const frame = pieceFrame(f, walls), [fx0, fx1, fz0, fz1] = foot;
    const corners = ([[fx0, fz0], [fx0, fz1], [fx1, fz0], [fx1, fz1]] as const).map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(frame));
    boxes.push([f.id, Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x)), Math.min(...corners.map((c) => c.z)), Math.max(...corners.map((c) => c.z))]);
  }
  for (const h of L.hangings) if (!props[h.type]) warn.push(`${h.id}: unknown hanging "${h.type}"`);
  // what the shell itself puts on the floor: rib posts and corner pilasters
  for (const p of L.shell.ribs) {
    const label = `a rib post (${L.shell.ribAxis === "z" ? "x" : "z"} = ${p})`;
    if (L.shell.ribAxis === "z") boxes.push([label, p - 0.32, p + 0.32, z0, z0 + 0.62], [label, p - 0.32, p + 0.32, z1 - 0.62, z1]);
    else boxes.push([label, x0, x0 + 0.62, p - 0.32, p + 0.32], [label, x1 - 0.62, x1, p - 0.32, p + 0.32]);
  }
  const r = L.resident.plinth.radius, [rx, rz] = L.resident.at;
  boxes.push(["the resident", rx - r, rx + r, rz - r, rz + r]);

  const slack = 0.03;
  boxes.forEach(([a, ax0, ax1, az0, az1], i) => {
    if (!a.startsWith("a rib post") && (ax0 < x0 - slack || ax1 > x1 + slack || az0 < z0 - slack || az1 > z1 + slack)) warn.push(`${a}: partly outside the room`);
    for (const [c, bx0, bx1, bz0, bz1] of boxes.slice(i + 1)) {
      if (a.startsWith("a rib post") && c.startsWith("a rib post")) continue;
      if (ax0 < bx1 - slack && bx0 < ax1 - slack && az0 < bz1 - slack && bz0 < az1 - slack) warn.push(`${a} and ${c} overlap`);
    }
  });
  return warn;
}
