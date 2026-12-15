import type { Mark, Point, Stroke } from "../../director/beat.ts";
import { range, rng, type Random } from "./rng.ts";

/* ------------------------------------------------------------------ *
 * Marks painted with a dry brush: small signs made of a few pulls of a
 * flat brush, as a hand would paint them on stone.
 *
 * A pull is drawn hair by hair. Each hair runs beside the stroke's line,
 * lands and lifts at its own moment (so the ends fray) and may skip a
 * stretch where the brush ran dry (so the stroke streaks). The same
 * seed always paints the same mark.
 *
 * Everything is painted in the context's fill colour, onto whatever
 * canvas it is given: no three.js here.
 * ------------------------------------------------------------------ */

type Ctx = CanvasRenderingContext2D;
type Vec = readonly [number, number];

/** A hair is about this wide, in pixels: a wider stroke has more hairs, not fatter ones. */
const HAIR = 1.7;
/** How far past its ends a stroke may fray, in stroke widths. */
const FRAY = 0.6;

/**
 * Paints a mark in the square of side `size` whose top left corner is (x, y), in the context's fill colour.
 * `weight`: how much heavier than drawn its strokes are laid (a mark painted small, beside bold letters, wants more).
 */
export function paintMark(ctx: Ctx, mark: Mark, x: number, y: number, size: number, seed = 1, weight = 1): void {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  const at = ([u, v]: Point): Vec => [x + u * size, y + v * size];
  mark.strokes.forEach((stroke, i) => {
    const r = rng(seed * 7919 + i * 104729 + 13);
    if ("line" in stroke) pull(ctx, course(stroke.line.map(at)), (stroke.width ?? mark.width) * size * weight, stroke.taper ?? [0.95, 0.85], r);
    else if ("shape" in stroke) fill(ctx, stroke.shape.map(at));
    else {
      const [cx, cy] = at(stroke.dot);
      ctx.beginPath();
      ctx.arc(cx, cy, stroke.radius * size, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();
}

/** The line a stroke follows: straight between two points, a smooth curve through more (Catmull-Rom). */
function course(points: readonly Vec[]): Vec[] {
  if (points.length < 3) return [...points];
  const out: Vec[] = [];
  const at = (i: number): Vec => points[Math.min(Math.max(i, 0), points.length - 1)] as Vec;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < 16; s++) {
      const t = s / 16, t2 = t * t, t3 = t2 * t;
      const blend = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([blend(p0[0], p1[0], p2[0], p3[0]), blend(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(at(points.length - 1));
  return out;
}

/** How much of its width the brush lays down at `t` along a stroke (0..1): it fills as it lands and thins as it lifts. */
function fullness(t: number, [land, lift]: readonly [number, number]): number {
  const rise = (k: number) => Math.sin((Math.min(Math.max(k, 0), 1) * Math.PI) / 2);
  return Math.min(land + (1 - land) * rise(t / 0.5), lift + (1 - lift) * rise((1 - t) / 0.5));
}

/** One pull of the brush along a line, `width` pixels wide at its fullest. */
function pull(ctx: Ctx, line: readonly Vec[], width: number, taper: readonly [number, number], r: Random): void {
  // the line again in even steps, with how far along each point is; it runs on past both ends, where only stray hairs reach
  const pad = width * FRAY;
  const first = line[0] as Vec, second = line[1] as Vec, last = line[line.length - 1] as Vec, before = line[line.length - 2] as Vec;
  const unit = (a: Vec, b: Vec): Vec => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  const lead = unit(second, first), trail = unit(before, last);
  const whole: Vec[] = [[first[0] + lead[0] * pad, first[1] + lead[1] * pad], ...line, [last[0] + trail[0] * pad, last[1] + trail[1] * pad]];
  let length = 0;
  for (let i = 1; i < line.length; i++) length += Math.hypot((line[i] as Vec)[0] - (line[i - 1] as Vec)[0], (line[i] as Vec)[1] - (line[i - 1] as Vec)[1]);
  if (length < 1e-3) return;
  const step = Math.max(0.75, width * 0.2);
  const samples: { readonly x: number; readonly y: number; readonly nx: number; readonly ny: number; readonly d: number }[] = [];
  let walked = 0, next = 0;
  for (let i = 1; i < whole.length; i++) {
    const a = whole[i - 1] as Vec, b = whole[i] as Vec;
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 1e-6) continue;
    const [tx, ty] = [(b[0] - a[0]) / span, (b[1] - a[1]) / span];
    for (; next <= walked + span; next += step) samples.push({ x: a[0] + tx * (next - walked), y: a[1] + ty * (next - walked), nx: -ty, ny: tx, d: next - pad });
    walked += span;
  }

  const hairs = Math.min(Math.max(Math.round(width / HAIR), 3), 16);
  // each end splits somewhere across the brush: the hairs there leave the stone first, the rest run on past them
  const split = (deep: number) => ({ at: range(r, -0.7, 0.7), deep: width * deep * range(r, 0.6, 1.2) });
  const landing = split(0.35), lifting = split(1.0);
  const short = (end: { readonly at: number; readonly deep: number }, across: number) => end.deep * Math.max(0, 1 - Math.abs(across - end.at) / 0.9) ** 1.5 * range(r, 0.7, 1) + width * 0.22 * r() * r();
  for (let k = 0; k < hairs; k++) {
    const across = hairs === 1 ? 0 : (k / (hairs - 1)) * 2 - 1; // −1..1 over the brush
    // where this hair lands and lifts; now and then one runs on past the end
    const from = r() < 0.15 ? -width * 0.3 * r() : short(landing, across);
    let to = r() < 0.2 ? length + width * 0.45 * r() : length - short(lifting, across);
    // the brush runs dry: a hair skips a stretch, or gives out before the end
    // (a short stroke is over before the brush can run dry)
    const long = length > width * 4;
    const dry = long && r() < 0.3 ? { at: length * range(r, 0.15, 0.85), span: length * range(r, 0.05, 0.2) } : null;
    if (long && r() < 0.14) to = Math.min(to, length * range(r, 0.6, 0.92));
    const thick = (width / hairs) * 1.55 * range(r, 0.85, 1.15);
    const sway = range(r, -0.06, 0.06);
    ctx.lineWidth = thick;
    ctx.beginPath();
    let down = false;
    for (const p of samples) {
      const wet = p.d >= from && p.d <= to && !(dry && Math.abs(p.d - dry.at) < dry.span / 2);
      if (!wet) {
        down = false;
        continue;
      }
      const reach = Math.max(width * fullness(Math.min(Math.max(p.d / length, 0), 1), taper) - thick, 0) / 2;
      const side = (across + sway) * reach;
      const [hx, hy] = [p.x + p.nx * side, p.y + p.ny * side];
      if (down) ctx.lineTo(hx, hy);
      else ctx.moveTo(hx, hy);
      down = true;
    }
    ctx.stroke();
  }
}

function fill(ctx: Ctx, outline: readonly Vec[]): void {
  ctx.beginPath();
  outline.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.fill();
}

/* ---------- tracing: marks are authored in the coordinates of whatever they were drawn from ---------- */

/**
 * Makes a mark from strokes given in any coordinates (those of the drawing it was traced from, y down):
 * the whole is fitted into the unit square, centred, keeping its proportions. `width` and every stroke's
 * own width and radius are in those same coordinates.
 */
export function traced(width: number, strokes: readonly Stroke[]): Mark {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (points: readonly Point[], margin: number) => {
    for (const [px, py] of points) {
      x0 = Math.min(x0, px - margin);
      y0 = Math.min(y0, py - margin);
      x1 = Math.max(x1, px + margin);
      y1 = Math.max(y1, py + margin);
    }
  };
  for (const s of strokes) {
    if ("line" in s) reach(s.line, (s.width ?? width) / 2);
    else if ("shape" in s) reach(s.shape, 0);
    else reach([s.dot], s.radius);
  }
  const side = Math.max(x1 - x0, y1 - y0);
  const fit = ([px, py]: Point): Point => [(px - (x0 + x1) / 2) / side + 0.5, (py - (y0 + y1) / 2) / side + 0.5];
  return {
    width: width / side,
    strokes: strokes.map((s): Stroke => {
      if ("line" in s) return { line: s.line.map(fit), ...(s.width !== undefined && { width: s.width / side }), ...(s.taper && { taper: s.taper }) };
      if ("shape" in s) return { shape: s.shape.map(fit) };
      return { dot: fit(s.dot), radius: s.radius / side };
    }),
  };
}

/** Points round a circle, for a stroke that follows one: from angle `from` (degrees, 0 is up, clockwise) through `sweep` degrees. */
export function round(cx: number, cy: number, radius: number, from: number, sweep: number, steps = 16): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + (sweep * i) / steps) * Math.PI) / 180;
    return [cx + Math.sin(a) * radius, cy - Math.cos(a) * radius] as const;
  });
}
