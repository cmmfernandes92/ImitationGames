import * as THREE from "three";
import type { Point, Triple } from "../builder.ts";
import { EMITTER_LIGHT, type EmitterKind, type EmitterLight, type Surface } from "../emitters.ts";
import { merge, NIGHT_FINISH, type Loose } from "../recipes/layout-util.ts";
import type { RecipeOverrides } from "../materials.ts";
import { OUTSIDE, type OutsideOptions } from "../outside.ts";
import { RESIDENT, type ResidentOptions } from "../resident.ts";
import type { PropEntry, PropMaker, PropSource } from "../prop.ts";
import { PIECES } from "./pieces.ts";

/* ------------------------------------------------------------------ *
 * A court layout: plain data, and what is done to it before it is
 * built. A court is out of doors: paving under the moon, and on it
 * whatever pieces the layout names.
 *
 *   name, title, seed
 *   court       radius of the paving
 *   pieces      [{ id, type, at: [x, z], rot (degrees), …options, props, light }]   see pieces.ts
 *               at is on the ground (world metres; +z is toward the audience), or, with
 *               `on: <piece id>`, on that piece's top, measured from its middle
 *               (`level`: which of its heights, lowest 0; default the top).
 *               A piece must come after the piece it stands on.
 *               props: things made on their own (the makers the court is given), either
 *                 { type, face: [x, y] }  hung on the piece's front face, or
 *                 { type, at: [x, z] }    stood on its top;
 *               both take size, turn (degrees) and an id (default: the type).
 *               light: { at: [x, y, z] from the prop's origin, color, intensity } a small lamp of its own.
 *   resident    at: [x, z] (and on, level) where the orb floats over its stand; plinth, orb
 *   emblem      the id of the prop the court is about (the "emblem" shot looks at it)
 *   light       moon: { disc (the direction the moon is in), from (where its light comes from), color,
 *               intensity }, rim: { at (from the resident), color, intensity }, hemi, env,
 *               and fire / lantern / candle: what each kind of emitter gives
 *   outside     the land behind the court
 *   post        exposure, bloom, grade
 *   camera      fov, home: { position, target }, shots: { <name>: { position, target } }
 *   materials   recipe overrides by name                      see materials.ts
 *
 * Only `pieces` and `resident.at` have no default. resolveCourt() fills
 * the rest in; checkCourt() says what collides or hangs on nothing, as
 * warnings: it never refuses to build.
 * ------------------------------------------------------------------ */

/** Where something stands: on the ground, or on a piece's top. */
export interface Standing {
  readonly at: Point;
  readonly rot?: number;
  readonly on?: string;
  readonly level?: number;
}

export interface PieceSource extends Partial<Standing> {
  readonly id?: string;
  readonly type: string;
  readonly props?: readonly PropSource[];
  /** What its own fire or lamp gives, over the layout's. */
  readonly light?: Partial<EmitterLight>;
  readonly [option: string]: unknown;
}
export interface Piece extends PieceSource, Standing {
  readonly id: string;
  readonly at: Point;
  readonly props: readonly PropEntry[];
}

export interface CourtLayout {
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly court: { readonly radius: number };
  readonly pieces: readonly Piece[];
  readonly resident: ResidentOptions & Standing;
  readonly emblem: string | null;
  readonly light: Readonly<Record<EmitterKind, EmitterLight>> & {
    readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number };
    readonly moon: { readonly disc: Triple; readonly from: Triple; readonly color: string; readonly intensity: number };
    readonly rim: { readonly at: Triple; readonly color: string; readonly intensity: number };
    readonly env: { readonly intensity: number; readonly sky: string; readonly moon: Triple; readonly fire: Triple };
  };
  readonly outside: OutsideOptions;
  readonly post: { readonly exposure: number; readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number }; readonly grade: { readonly vignette: number; readonly grain: number } };
  readonly camera: {
    readonly fov: number;
    readonly home: { readonly position: Triple; readonly target: Triple };
    readonly shots: Readonly<Record<string, { readonly position: Triple; readonly target: Triple }>>;
  };
  readonly materials: RecipeOverrides;
}

/** A layout as it is written: only the pieces and where the resident stands must be given. */
export type CourtSource = Loose<Omit<CourtLayout, "pieces" | "resident" | "materials">> & {
  readonly pieces: readonly PieceSource[];
  readonly resident: Loose<ResidentOptions> & Standing;
  readonly materials?: RecipeOverrides;
};

const DEFAULTS: Omit<CourtLayout, "pieces" | "resident" | "materials"> = {
  name: "court",
  title: "A court",
  seed: 23,
  court: { radius: 13 },
  emblem: null,
  light: {
    hemi: { sky: "#26344e", ground: "#0c0907", intensity: 0.55 },
    moon: { disc: [0.335, 0.36, -0.87], from: [0.45, 0.7, -0.75], color: "#a8bce8", intensity: 1.6 },
    rim: { at: [0.5, 1.5, -1.0], color: "#9ab0e8", intensity: 3 },
    env: { intensity: 0.5, sky: "#0a0e16", moon: [0.5, 0.6, 0.9], fire: [2.5, 0.9, 0.3] },
    ...EMITTER_LIGHT,
    fire: { ...EMITTER_LIGHT.fire, intensity: 16 }, // out of doors a fire has more dark to fill
  },
  outside: { ...OUTSIDE, valley: -4 },
  post: { exposure: 1.0, ...NIGHT_FINISH },
  camera: { fov: 40, home: { position: [0.2, 1.5, 7.6], target: [0, 2.25, 0] }, shots: {} },
};

/** A layout with every default filled in and ids given. Throws on what cannot be built. */
export function resolveCourt(source: CourtSource): CourtLayout {
  const { pieces: sourcePieces, resident, materials, ...rest } = source;
  const L = merge<typeof DEFAULTS>(DEFAULTS, rest);
  const count: Record<string, number> = {}, seen = new Set<string>();
  const pieces = sourcePieces.map((p): Piece => {
    const kind = PIECES[p.type];
    if (!kind) throw new Error(`court "${L.name}": unknown piece type "${p.type}"`);
    const nth = (count[p.type] = (count[p.type] ?? 0) + 1);
    const id = p.id ?? (nth === 1 ? p.type : `${p.type}-${nth}`);
    if (seen.has(id)) throw new Error(`court "${L.name}": the id "${id}" is used twice`);
    if (p.on !== undefined && !seen.has(p.on)) throw new Error(`court "${L.name}": "${id}" stands on "${p.on}", which must come before it`);
    seen.add(id);
    return { at: [0, 0], ...kind.defaults, ...p, id, props: (p.props ?? []).map((q) => ({ ...q, id: q.id ?? q.type })) };
  });
  if (resident.on !== undefined && !seen.has(resident.on)) throw new Error(`court "${L.name}": the resident stands on "${resident.on}", which is not a piece`);
  const { at, rot, on, level, ...stand } = resident;
  return {
    ...L,
    materials: materials ?? {},
    pieces,
    resident: { ...merge<ResidentOptions>(RESIDENT, stand), at, ...(rot !== undefined && { rot }), ...(on !== undefined && { on }), ...(level !== undefined && { level }) },
  };
}

const turnY = (degrees: number | undefined) => new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(degrees ?? 0));

/**
 * The frame something is built in (its own coordinates → world): on the ground at `at`, or on the top of the
 * piece it names with `on`. `surfaces`: the tops of what is already built, by id (see emitters.ts).
 */
export function standFrame(f: Standing & { readonly id?: string }, surfaces: Readonly<Record<string, Surface>> = {}): THREE.Matrix4 {
  const [x, z] = f.at;
  if (f.on === undefined) return new THREE.Matrix4().makeTranslation(x, 0, z).multiply(turnY(f.rot));
  const s = surfaces[f.on];
  if (!s) throw new Error(`"${f.id ?? "the resident"}": "${f.on}" has no top to stand on`);
  const y = f.level !== undefined ? (s.levels?.[f.level] ?? s.y) : s.y;
  return s.frame.clone().multiply(new THREE.Matrix4().makeTranslation(s.at[0] + x, y, s.at[1] + z)).multiply(turnY(f.rot));
}

/** What a resolved layout gets wrong without being unbuildable. `props`: the makers the court will be given. */
export function checkCourt(L: CourtLayout, props: Readonly<Record<string, PropMaker>> = {}): string[] {
  const warn: string[] = [];
  const byId = new Map(L.pieces.map((p) => [p.id, p]));
  // where each piece stands on the ground, following `on` down to it (tops are level, so only the turn and the place matter)
  const frameOf = (f: Standing): THREE.Matrix4 => {
    const own = new THREE.Matrix4().makeTranslation(f.at[0], 0, f.at[1]).multiply(turnY(f.rot));
    const host = f.on !== undefined ? byId.get(f.on) : undefined;
    return host ? frameOf(host).multiply(own) : own;
  };
  const height = (f: Standing) => (f.on === undefined ? "ground" : `${f.on}:${f.level ?? "top"}`);
  /** [label, where it stands, xa, xb, za, zb] of every solid thing */
  const boxes: [string, string, number, number, number, number][] = [];
  for (const p of L.pieces) {
    const kind = PIECES[p.type];
    if (!kind) continue;
    const options = p as Record<string, unknown>;
    for (const q of p.props) {
      if (!props[q.type]) warn.push(`${p.id}: unknown prop "${q.type}"`);
      else if (!q.face && !q.at) warn.push(`${p.id}: prop "${q.id}" needs a place: "face": [x, y] or "at": [x, z]`);
      else if (q.face && !["pier", "buttress", "frame"].includes(p.type)) warn.push(`${p.id}: has no face to hang "${q.id}" on`);
    }
    const host = p.on !== undefined ? byId.get(p.on) : undefined;
    if (host) {
      if (!["dais", "block"].includes(host.type)) warn.push(`${p.id}: "${host.id}" has no top to stand on`);
      else if (host.type === "dais") {
        const tiers = host.tiers as readonly { readonly radius: number }[];
        const tier = tiers[p.level ?? tiers.length - 1];
        const foot = kind.foot(options);
        if (!tier) warn.push(`${p.id}: "${host.id}" has no level ${p.level}`);
        else if (foot && p.type !== "steps" && Math.hypot(...p.at) + Math.hypot(foot[1], foot[3]) > tier.radius) warn.push(`${p.id}: reaches past the edge of "${host.id}"`);
      }
    }
    const foot = kind.solid ? kind.foot(options) : null;
    if (!foot) continue;
    const f = frameOf(p), [x0, x1, z0, z1] = foot;
    const c = ([[x0, z0], [x0, z1], [x1, z0], [x1, z1]] as const).map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(f));
    boxes.push([p.id, height(p), Math.min(...c.map((v) => v.x)), Math.max(...c.map((v) => v.x)), Math.min(...c.map((v) => v.z)), Math.max(...c.map((v) => v.z))]);
  }
  {
    const R = L.resident, r = R.plinth.radius;
    const at = new THREE.Vector3(R.at[0], 0, R.at[1]);
    const host = R.on !== undefined ? byId.get(R.on) : undefined;
    if (host) at.applyMatrix4(frameOf(host));
    boxes.push(["the resident", height(R), at.x - r, at.x + r, at.z - r, at.z + r]);
  }
  const slack = 0.03;
  boxes.forEach(([a, ha, ax0, ax1, az0, az1], i) => {
    if (Math.max(Math.abs(ax0), Math.abs(ax1), Math.abs(az0), Math.abs(az1)) > L.court.radius) warn.push(`${a}: off the court`);
    for (const [c, hc, bx0, bx1, bz0, bz1] of boxes.slice(i + 1)) {
      if (ha === hc && ax0 < bx1 - slack && bx0 < ax1 - slack && az0 < bz1 - slack && bz0 < az1 - slack) warn.push(`${a} and ${c} overlap`);
    }
  });
  if (L.emblem && !L.pieces.some((p) => p.props.some((q) => q.id === L.emblem))) warn.push(`emblem: no prop called "${L.emblem}"`);
  return warn;
}
