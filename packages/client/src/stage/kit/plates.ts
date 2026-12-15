import * as THREE from "three";
import type { Random } from "./rng.ts";

/**
 * Plates: a machined object, turned on a lathe and clad in separate plates. Where `facets.ts` makes hand-beaten
 * things of flat pieces, this makes smooth round surfaces cut by fine seams.
 *
 * A Profile is the outline turned round the upright axis: [radius, height] points from the foot up along the outside.
 * A Shell turns it and lays plates on it, each a patch between two heights and two angles that stops half a `gap`
 * short of its neighbours, its edge broken by a narrow `bevel` dropping `depth` into the seam. Under the plates lies
 * the core, which shows in the bottom of a seam. Angles: 0 looks along +z and they grow toward +x (as `facets.ts`).
 * Lengths are the prop's design units; a plate's uv are in the same.
 */

const TAU = Math.PI * 2;

type Pair = [number, number];

/** A point of the outline: radius, height, and the outward normal there. */
export interface OutlinePoint { r: number; y: number; nr: number; ny: number }

/**
 * An outline to turn. A mark is the length of the outline up to a point: plates are laid between marks. A corner
 * sharper than `crease` (radians) stays a sharp edge; anything gentler is shaded as one curved surface.
 */
export class Profile {
  readonly p: Pair[];
  readonly s: number[];
  readonly crease: number;
  private normals: [Pair, Pair][] | null = null;

  constructor(r: number, y: number, { crease = 0.4 }: { crease?: number } = {}) {
    this.p = [[r, y]];
    this.s = [0];
    this.crease = crease;
  }

  /** The length of the outline so far: the mark of its last point. */
  get end(): number { return this.s[this.s.length - 1] as number; }

  /** A straight run to (r, y); its mark. */
  to(r: number, y: number): number {
    const [pr, py] = this.p[this.p.length - 1] as Pair, l = Math.hypot(r - pr, y - py);
    if (l < 1e-9) return this.end;
    this.p.push([r, y]); this.s.push(this.end + l); this.normals = null;
    return this.end;
  }

  /** A curved run: `fn(t)` → [r, y] for t from 0 to 1 (t = 0 is where the outline already is); its mark. */
  curve(fn: (t: number) => readonly [number, number], steps = 10): number {
    for (let i = 1; i <= steps; i++) this.to(...fn(i / steps));
    return this.end;
  }

  /** At each point, the outward normal as the run before it has it, and as the run after. */
  seal(): [Pair, Pair][] {
    if (this.normals) return this.normals;
    const p = this.p, n = p.length, run: Pair[] = [];
    for (let i = 0; i < n - 1; i++) {
      const [r0, y0] = p[i] as Pair, [r1, y1] = p[i + 1] as Pair;
      const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy);
      run.push([dy / l, -dr / l]);
    }
    const at: [Pair, Pair][] = [], cos = Math.cos(this.crease);
    for (let i = 0; i < n; i++) {
      const a = run[Math.max(i - 1, 0)] as Pair, b = run[Math.min(i, n - 2)] as Pair;
      if (a[0] * b[0] + a[1] * b[1] > cos) {
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]), m: Pair = [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
        at.push([m, m]);
      } else at.push([a, b]);
    }
    return (this.normals = at);
  }

  /** The outline at mark `s`. On a sharp corner, `side` 1 answers for the run above it and −1 for the run below. */
  at(s: number, side = 1): OutlinePoint {
    const S = this.s, n = S.length, N = this.seal();
    const mark = (k: number): number => S[k] as number;
    let i: number;
    if (side > 0) { i = n - 2; while (i > 0 && mark(i) > s + 1e-9) i--; } else { i = 0; while (i < n - 2 && mark(i + 1) < s - 1e-9) i++; }
    const t = Math.min(1, Math.max(0, (s - mark(i)) / (mark(i + 1) - mark(i))));
    const [r0, y0] = this.p[i] as Pair, [r1, y1] = this.p[i + 1] as Pair, a = (N[i] as [Pair, Pair])[1], b = (N[i + 1] as [Pair, Pair])[0];
    const nr = a[0] + (b[0] - a[0]) * t, ny = a[1] + (b[1] - a[1]) * t, l = Math.hypot(nr, ny);
    return { r: r0 + (r1 - r0) * t, y: y0 + (y1 - y0) * t, nr: nr / l, ny: ny / l };
  }

  /** The marks of the outline's own points that lie between two marks. */
  between(s0: number, s1: number): number[] { return this.s.filter((s) => s > s0 + 1e-6 && s < s1 - 1e-6); }
}

/** A Shell's look: `steps` round the axis; `gap`, `bevel`, `depth` of the seams; `tone`, how far plates' tones differ; `edge`, how much brighter a bevel is, [r, g, b]. */
export interface ShellOptions {
  readonly steps?: number; readonly gap?: number; readonly bevel?: number; readonly depth?: number; readonly tone?: number;
  readonly edge?: readonly [number, number, number];
}

/** One plate's own options. */
export interface PlateOptions {
  /** Break its lower and upper edge (default true; false carries the plate right up to the mark). */
  readonly low?: boolean; readonly high?: boolean;
  /** Its tone, times the shell's own variation. */
  readonly tone?: number;
  /** "gore": each plate its own piece of the texture, laid flat; "wrap": round the axis; "planar": from above. */
  readonly uv?: "gore" | "wrap" | "planar";
}

interface Vert { p: THREE.Vector3; n: THREE.Vector3; r: number; s: number; a: number; uv?: Pair; c?: readonly number[] }
interface Buffer { pos: number[]; nor: number[]; uv?: number[]; col?: number[] }

/** A turned outline clad in plates, laid from a seeded stream `r`. */
export class Shell {
  readonly P: Profile;
  readonly r: Random;
  readonly o: Required<Omit<ShellOptions, "edge">> & { readonly edge: readonly [number, number, number] };
  private readonly plates: Buffer = { pos: [], nor: [], uv: [], col: [] };
  private readonly under: Buffer = { pos: [], nor: [] };

  constructor(profile: Profile, r: Random, { steps = 72, gap = 0.008, bevel = 0.006, depth = 0.006, tone = 0.08, edge = [5, 3.8, 2] }: ShellOptions = {}) {
    this.P = profile;
    this.r = r;
    this.o = { steps, gap, bevel, depth, tone, edge };
  }

  /** A point of the surface at mark `s`, angle `a`, `sink` below it. */
  vert(s: number, a: number, side = 1, sink = 0): Vert {
    const q = this.P.at(s, side), sin = Math.sin(a), cos = Math.cos(a);
    const n = new THREE.Vector3(q.nr * sin, q.ny, q.nr * cos);
    return { p: new THREE.Vector3(q.r * sin, q.y, q.r * cos).addScaledVector(n, -sink), n, r: q.r, s, a };
  }

  private tri(buf: Buffer, A: Vert, B: Vert, C: Vert): void {
    const g = new THREE.Vector3().subVectors(B.p, A.p).cross(new THREE.Vector3().subVectors(C.p, A.p));
    if (g.lengthSq() < 1e-18) return;
    for (const v of g.dot(A.n) + g.dot(B.n) + g.dot(C.n) < 0 ? [A, C, B] : [A, B, C]) {
      buf.pos.push(v.p.x, v.p.y, v.p.z);
      buf.nor.push(v.n.x, v.n.y, v.n.z);
      if (buf.uv && buf.col) {
        const uv = v.uv as Pair, c = v.c as readonly number[]; // (every plate vertex is given both by make())
        buf.uv.push(uv[0], uv[1]); buf.col.push(c[0] as number, c[1] as number, c[2] as number);
      }
    }
  }

  private quad(buf: Buffer, A: Vert, B: Vert, C: Vert, D: Vert): void { this.tri(buf, A, B, C); this.tri(buf, A, C, D); }

  /** One plate between marks s0 and s1 and angles a0 and a1. */
  plate(s0: number, s1: number, a0 = 0, a1 = TAU, o: PlateOptions = {}): void {
    const { gap, bevel, depth, edge, steps } = this.o;
    const span = a1 - a0, closed = span >= TAU - 1e-6;
    const low = o.low ?? true, high = o.high ?? true, m = gap / 2, inset = m + bevel;
    const sA = s0 + (low ? inset : 0), sB = s1 - (high ? inset : 0);
    const rows = [sA, ...this.P.between(sA, sB), sB], last = rows.length - 1;
    const row = (j: number): number => rows[j] as number;
    const cols = Math.max(1, Math.ceil(span / (TAU / steps) - 1e-6));

    const tone = (o.tone ?? 1) * (1 + (this.r() * 2 - 1) * this.o.tone), warm = (this.r() - 0.5) * 0.06;
    const face = [tone * (1 + warm), tone, tone * (1 - warm)], lip = edge.map((e) => e * tone), deep = lip.map((e) => e * 0.2);
    const off: Pair = [this.r() * 9, this.r() * 9], mid = (a0 + a1) / 2, rRef = this.P.at((s0 + s1) / 2).r;
    const mode = o.uv ?? (closed ? "wrap" : "gore");
    const uvOf = (v: Vert): Pair => (mode === "planar" ? [v.p.x + off[0], v.p.z + off[1]] : mode === "wrap" ? [v.a * rRef + off[0], v.s + off[1]] : [(v.a - mid) * v.r + off[0], v.s + off[1]]);
    // column i of a row: a plate that does not go all the way round stops `k` short of each side, by length not by angle
    const angle = (rad: number, k: number, i: number): number => {
      if (closed) return a0 + (span * i) / cols;
      const q = Math.min(k / Math.max(rad, 1e-6), span * 0.45);
      return a0 + q + ((span - 2 * q) * i) / cols;
    };
    const make = (s: number, k: number, i: number, side: number, sink: number, c: readonly number[]): Vert => {
      const v = this.vert(s, angle(this.P.at(s, side).r, k, i), side, sink);
      v.uv = uvOf(v); v.c = c;
      return v;
    };

    // the face
    for (let j = 0; j < last; j++) {
      for (let i = 0; i < cols; i++) {
        this.quad(this.plates, make(row(j), inset, i, 1, 0, face), make(row(j), inset, i + 1, 1, 0, face), make(row(j + 1), inset, i + 1, -1, 0, face), make(row(j + 1), inset, i, -1, 0, face));
      }
    }
    // the bevel: from the face's edge down into the seam, shaded as a rounded edge
    const pair = (sIn: number, sOut: number, i: number, side: number): [Vert, Vert] => {
      const inner = make(sIn, inset, i, side, 0, lip), outer = make(sOut, m, i, side, depth, deep);
      const d = new THREE.Vector3().subVectors(outer.p, inner.p).normalize();
      outer.n = inner.n.clone().addScaledVector(d, -inner.n.dot(d)).normalize();
      return [inner, outer];
    };
    const strip = (P0: [Vert, Vert], P1: [Vert, Vert]): void => this.quad(this.plates, P0[0], P1[0], P1[1], P0[1]);
    if (low) for (let i = 0; i < cols; i++) strip(pair(sA, s0 + m, i, 1), pair(sA, s0 + m, i + 1, 1));
    if (high) for (let i = 0; i < cols; i++) strip(pair(sB, s1 - m, i, -1), pair(sB, s1 - m, i + 1, -1));
    if (!closed) {
      const out = (j: number): number => (j === 0 && low ? s0 + m : j === last && high ? s1 - m : row(j));   // the corners are mitred
      for (const i of [0, cols]) for (let j = 0; j < last; j++) strip(pair(row(j), out(j), i, 1), pair(row(j + 1), out(j + 1), i, -1));
    }
  }

  /** `count` plates round the axis; the first starts at angle `phase`. */
  ring(s0: number, s1: number, count: number, { phase = 0, ...o }: PlateOptions & { phase?: number } = {}): void {
    for (let k = 0; k < count; k++) this.plate(s0, s1, phase + (TAU * k) / count, phase + (TAU * (k + 1)) / count, o);
  }

  /** The surface under the plates, `sink` below them (0: the surface itself). */
  core(s0: number, s1: number, sink = this.o.depth * 0.85): void {
    const rows = [s0, ...this.P.between(s0, s1), s1], n = this.o.steps;
    for (let j = 0; j < rows.length - 1; j++) {
      const r0 = rows[j] as number, r1 = rows[j + 1] as number;
      for (let i = 0; i < n; i++) {
        const a = (TAU * i) / n, b = (TAU * (i + 1)) / n;
        this.quad(this.under, this.vert(r0, a, 1, sink), this.vert(r0, b, 1, sink), this.vert(r1, b, -1, sink), this.vert(r1, a, -1, sink));
      }
    }
  }

  /** The plates (normal, uv and color: a plate's own tone, its bevels brighter by `edge`) and the core (normal only). */
  geometry(): { plates: THREE.BufferGeometry; core: THREE.BufferGeometry } {
    const build = (buf: Buffer): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(buf.nor), 3));
      if (buf.uv && buf.col) {
        g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(buf.col), 3));
      }
      return g;
    };
    return { plates: build(this.plates), core: build(this.under) };
  }
}
