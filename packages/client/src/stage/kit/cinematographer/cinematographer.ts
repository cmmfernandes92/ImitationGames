import type * as THREE from "three";
import { RELAX, createScoring, spread } from "./candidates.ts";
import { tally, type ActionLine, type Aim, type Candidate, type Composed, type Ctx, type Fails, type Path, type Previous, type Waypoint, type Way } from "./context.ts";
import type { Composition, Coverage } from "./coverage.ts";
import { createGuards } from "./guards.ts";
import { BAND, createLens, type Band } from "./lens.ts";
import { TAU, V, isMany, list, rad, sideOf, wrap } from "./maths.ts";
import { createPaths } from "./paths.ts";
import { noteOf, type Chosen, type TakeNote } from "./notes.ts";
import { makeTake, type Take } from "./take.ts";
import type { Roles, Subject, World } from "./world.ts";

export type { Previous } from "./context.ts";
export type { Take } from "./take.ts";
export type { TakeNote } from "./notes.ts";

/**
 * How many ways round an orbit are checked all along before the cinematographer gives up on it (the coverage's
 * fallback films the moment instead). A count, not a time, so that a slow machine films the same as a fast one.
 */
export const TRIES = 40;
/** An arc's pace, metres a second on average, at most; and an orbit's: a short beat goes less far round. */
const PACE = 0.4, SWING = 1.2;
/** How many takes back the line between two subjects still holds, and a coverage's last start on a subject. */
const LINE_TAKES = 3, BEGUN_TAKES = 40;
/** How many takes the log keeps. */
const LOG_LENGTH = 240;

export interface Cinematographer {
  /** The take of a moment (`roles` filled for `coverage`), or null if none passes. `previous`: the camera it comes from. */
  shoot(coverage: Coverage, roles: Roles, options?: { readonly seconds?: number; readonly previous?: Previous | null }): Take | null;
  /** The show jumped: nothing filmed before counts. */
  forget(): void;
  /** The last takes, and what was refused. */
  readonly log: readonly TakeNote[];
  /** How many takes have been sought. */
  readonly count: number;
}

/**
 * The cinematographer (glossary): turns a moment, filmed as its coverage says, into a take. For each composition it
 * tries cameras all round the pivot, throws out those a guard refuses and scores the rest; then it checks the moves
 * between the best few against the same guards, and only then asks the place about scenery (the slow question). A
 * composition no camera passes is tried again higher and further off. Between takes it keeps the rules of the cut as
 * costs: its side of the line, no cut to almost the same picture, no subject twice from the same place.
 * `camera`: the stage's, for its lens only. `tries`: see TRIES.
 */
export function makeCinematographer({
  world,
  camera,
  band = BAND,
  tries: patience = TRIES,
}: {
  readonly world: World;
  readonly camera: { readonly fov: number; readonly aspect: number };
  readonly band?: Band;
  readonly tries?: number;
}): Cinematographer {
  const lens = createLens(band);
  const guards = createGuards(world, lens);
  const scoring = createScoring(world, lens, guards);
  const paths = createPaths(world, lens, guards);
  const { guard } = guards;
  const { compose, sizeDistance } = scoring;
  const { round, grounded, looking, carried, passes } = paths;
  const log: TakeNote[] = [];
  let takes = 0;
  /** Whose face was filmed lately, and where it stood (for the line). */
  let recent: { readonly id: string; readonly at: THREE.Vector3; readonly take: number }[] = [];
  /** Where each coverage's last take of each subject began: `coverage:id`. */
  const begun = new Map<string, { readonly from: THREE.Vector3; readonly take: number }>();
  let started = 0;

  /**
   * The line the camera should not cross for a take of `it`: from whoever was filmed just before (another, still
   * standing where it was) to it, with the side the camera is on now. The nearer the line the camera is, the less it
   * matters which side that was.
   */
  function lineOf(it: Subject, from: THREE.Vector3): ActionLine | null {
    const was = [...recent].reverse().find((r) => r.id !== it.id && takes - r.take <= LINE_TAKES);
    const now = was && world.subjects().find((o) => o && o.id === was.id);
    if (!was || !now || now.at.distanceTo(was.at) > 1.5) return null;
    const dx = it.at.x - now.at.x, dz = it.at.z - now.at.z;
    const L = { x: now.at.x, z: now.at.z, dx, dz, l: Math.hypot(dx, dz) };
    if (L.l < 0.6) return null;
    const off = sideOf(L, from);
    return { ...L, side: Math.sign(off) || 1, weight: 0.9 * Math.min(1, Math.abs(off)) };
  }

  /** How much of the sun is at the back of a camera at bearing `b.az` from the pivot (−1 to 1). */
  const sunAt = (b: Waypoint) => Math.sin(b.az) * world.sun.x + Math.cos(b.az) * world.sun.z;

  function shoot(coverage: Coverage, roles: Roles, { seconds = 6, previous = null }: { readonly seconds?: number; readonly previous?: Previous | null } = {}): Take | null {
    started = performance.now();
    lens.match(camera);
    for (const role of coverage.roles) if (!list(roles[role]).length) return note(coverage, null, { missing: role });
    // (these roles may ask for the coverage a little otherwise: two far apart)
    const change = coverage.variant?.(roles);
    const fitted: Coverage = change ? { ...coverage, ...change } : coverage; // (the coverage as these roles have it)
    const S = compose(fitted.start, roles), E = fitted.end ? compose(fitted.end, roles) : null, Z = E ?? S;
    const around = fitted.pivot ? list(roles[fitted.pivot]) : [...new Set([...S.see, ...Z.see].filter((s) => !s.spot))];
    const main = (S.face ?? S.see[0])!, last = Z.face && !Z.face.spot ? Z.face : main;
    const P = previous?.position && previous?.target ? previous : null;
    const orbs = world.subjects().filter((o): o is Subject => Boolean(o)), things = world.things?.() ?? [];
    const ctx: Ctx = {
      orbs,
      things,
      fails: {},
      previous: P,
      pivot: around.reduce((m, s) => m.add(s.at), V()).multiplyScalar(1 / around.length),
      ground: around.reduce((m, s) => m + s.ground, 0) / around.length,
      same: !!P?.face && P.face === main.id,
      looked: P ? P.target.clone().sub(P.position) : null,
      line: P ? lineOf(main, P.position) : null,
      before: null,
    };
    const was = begun.get(`${fitted.name}:${main.id}`);
    ctx.before = was && takes - was.take <= BEGUN_TAKES ? was.from.clone().sub(main.at) : null;
    const total = Math.max(2, seconds);
    const M: { readonly push?: number; readonly arc?: number; readonly rise?: number; readonly closer?: number; readonly least?: number; readonly most?: number } = fitted.move ?? {};
    const info = { face: last.id, who: [...new Set([main.id, last.id])].map((id) => ({ id, at: (id === main.id ? main : last).at.clone() })) };
    // a composition nothing passes (its subject in the fog, against a wall) is tried again, higher and further off
    const sought = new Map<Composition, Candidate[]>();
    const found = (F: Composition): Candidate[] => {
      const had = sought.get(F);
      if (had) return had;
      let got: Candidate[] = [];
      for (const ease of RELAX) {
        got = scoring.candidates(ease ? scoring.relax(F, ease, roles, ctx) : F, roles, ctx);
        if (got.length) {
          if (ease) ctx.fails.relaxed = ease.height.join("+");
          break;
        }
      }
      sought.set(F, got);
      return got;
    };
    const done = (pos: Path, aim: Aim, chosen: Chosen, more: { readonly carried?: boolean; readonly tried?: number } = {}): Take | null => {
      begun.set(`${fitted.name}:${main.id}`, { from: pos(0), take: takes + 1 });
      return note(fitted, makeTake({ name: fitted.name, hold: fitted.hold, key: `${fitted.name}:${takes}`, ground: world.ground }, pos, aim, total, { ...info, ...more }), ctx.fails, { ...chosen, ...more });
    };

    // ---------- carried on: after a take of the same subject the camera is not cut, it goes on from where it is ----------
    const carry = fitted.carry;
    if (carry && P && ctx.same && P.coverage !== undefined && carry.from.includes(P.coverage) && !guard(P.position, ctx)) {
      const p0 = P.position.clone(), t0 = P.target.clone();
      const a = { c: p0, az: Math.atan2(p0.x - ctx.pivot.x, p0.z - ctx.pivot.z), r: Math.hypot(p0.x - ctx.pivot.x, p0.z - ctx.pivot.z), y: p0.y, cost: 0 };
      // (only from a picture that was of this subject)
      if (lens.aimAt(p0, S.see).sub(p0).angleTo(t0.clone().sub(p0)) < rad(14)) {
        if (M.push) {
          // straight in from here, to where a push of its own would end
          const far = p0.distanceTo(main.at), want = sizeDistance(S) * M.push;
          if (far > want * 1.25) {
            const end = main.at.clone().lerp(p0, want / far), look = S.aim(p0).sub(p0);
            const pos = grounded((e, out = V()) => out.lerpVectors(p0, end, e));
            const aim = carried((p, _e, out = V()) => out.copy(p).add(look), p0, t0, S.see);
            if (passes(ctx, pos, aim, S.see, S.see, [], null, true)) return done(pos, aim, { az: a.az, k: want / far }, { carried: true });
          }
        } else {
          // round and out to this coverage's own composition (its end, if it has one)
          const near = (b: Candidate) => {
            const d = Math.abs(wrap(b.az - a.az));
            return d >= rad(carry.least ?? 20) && d <= Math.min(rad(carry.most ?? 90), ((carry.pace ?? SWING) * total) / Math.max(1, (a.r + b.r) / 2));
          };
          // (and only to a composition nearly as good as the best there is: else the cut is the better way there)
          const all = found(Z.F), ends = all.filter((b) => near(b) && b.cost <= all[0]!.cost + (carry.worse ?? 0.8)), ways: Way[] = []; // (`all` is best first)
          for (const b of ends.slice(0, 24)) {
            const way = wrap(b.az - a.az);
            for (const bulge of [0, 0.2]) for (const hump of [0, 0.6]) ways.push({ a, b, way, bulge, hump, cost: b.cost + Math.abs(way) * 0.3 + bulge + hump });
          }
          ways.sort((x, y) => x.cost - y.cost);
          const aim = carried(looking(S, Z), p0, t0, S.see);
          for (const t of ways.slice(0, 60)) {
            const pos = grounded(round(ctx, t.a, t.b, t.way, t.bulge, t.hump));
            if (passes(ctx, pos, aim, S.see, Z.see)) return done(pos, aim, t, { carried: true });
          }
        }
      }
      ctx.fails.carry = "none";
    }

    const starts = found(S.F);
    if (!starts.length) return note(fitted, null, ctx.fails);

    /** Round the pivot from a start to an end: the cheapest pair whose way between them passes, either way round. */
    const orbit = (E1: Composed, starts: readonly Candidate[], ends: readonly Candidate[]): Take | null => {
      if (!ends.length) return note(fitted, null, ctx.fails);
      // (the best two cameras of each of a dozen bearings: ways to begin and to end that are really different)
      const ways: Way[] = [];
      for (const a of spread(starts, 12)) {
        for (const b of spread(ends, 12)) {
          const d = wrap(b.az - a.az);
          // (no further round than the beat has time for at SWING: a short line gets a shorter way, between compositions less far apart)
          const reach = (SWING * total) / Math.max(1, (a.r + b.r) / 2);
          if (reach < rad(M.least ?? 40) * 0.75) continue; // (no time to go round at all: the coverage's fallback films it)
          const most = Math.min(rad(M.most ?? 200), reach), least = Math.min(rad(M.least ?? 40), most - rad(15));
          for (const way of [d, d - Math.sign(d || 1) * TAU]) {
            if (Math.abs(way) < least || Math.abs(way) > most) continue;
            // (wider or tighter halfway, or over what is in the way)
            for (const bulge of [0, 0.2, -0.15, 0.45]) for (const hump of [0, 0.7]) ways.push({ a, b, way, bulge, hump, cost: a.cost + b.cost + Math.abs(way) * 0.4 + Math.abs(bulge) * 1.5 + hump * 1.2 });
          }
        }
      }
      ways.sort((x, y) => x.cost - y.cost);
      const aim = looking(S, E1), doomed = new Set<string>(), both = S.see.filter((it) => E1.see.includes(it));
      // a count of ways checked all along, never the clock: a slow machine gives up where a fast one does
      let checked = 0;
      for (const t of ways) {
        if (checked >= patience) break;
        // (a way that ran into something is not tried again from a little higher or lower)
        const key = `${t.a.az.toFixed(3)} ${t.a.r.toFixed(2)} ${t.b.az.toFixed(3)} ${t.b.r.toFixed(2)} ${Math.sign(t.way)} ${t.bulge} ${t.hump}`;
        if (doomed.has(key)) continue;
        // (and first asked the cheap way, halfway round, where most ways go wrong: something there, or something between it and them)
        const raw = round(ctx, t.a, t.b, t.way, t.bulge, t.hump), half = raw(0.5);
        const why = guard(half, ctx) ?? (guards.scenery(half, both, true) ? "blocked" : null);
        if (why) {
          tally(ctx.fails, `move:${why}`);
          doomed.add(key);
          continue;
        }
        const pos = grounded(raw);
        checked++;
        ctx.fails.checked = checked;
        if (passes(ctx, pos, aim, S.see, E1.see)) return done(pos, aim, t, { tried: ways.length });
        if (ctx.hard) doomed.add(key);
      }
      return note(fitted, null, { ...ctx.fails, moves: "none passed" });
    };

    if (E) return orbit(E, starts, found(E.F));

    // ---------- from one composition: a push, an arc; each start is tried for the move asked, then for lesser ones ----------
    /** Straight in along the line to the subject, the same angle all the way: the picture only grows. */
    const push = (a: Candidate, k: number): Take | null => {
      const end = main.at.clone().lerp(a.c, k), look = a.aim.clone().sub(a.c);
      const pos = grounded((e, out = V()) => out.lerpVectors(a.c, end, e));
      const aim: Aim = (p, _e, out = V()) => out.copy(p).add(look);
      return passes(ctx, pos, aim, S.see, S.see, [], main.spot ? null : main, true) ? done(pos, aim, { ...a, k }) : null;
    };
    /** Round its subject a little, rising: the side with the sun at the end first, and never across the line. */
    const arc = (a: Candidate, degrees: number, rise = 0, closer = 1): Take | null => {
      // (a long beat goes further, a short one less; and never faster than PACE)
      const long = Math.max(0.6, Math.min(1.8, Math.sqrt(total / 8))), turn = Math.min(rad(degrees) * long, (PACE * total) / Math.max(1, a.r));
      const aim = looking(S, S);
      // those wanted beside it that the start has in the picture: the arc never puts an orb in front of them
      const include = S.F.include;
      const wanted = Object.keys(include && isMany(include) ? Object.fromEntries(include.map((r) => [r, 1])) : (include ?? {}));
      const keep = wanted.flatMap((r) => list(roles[r])).filter((it) => it.at.distanceTo(ctx.pivot) < 8 && lens.seen(lens.projectOne(a.c, a.aim, it)));
      const ways = [1, -1].map((s) => ({ s, b: { az: a.az + s * turn, r: a.r * closer, y: a.y + rise * long } })).sort((x, y) => sunAt(y.b) - sunAt(x.b));
      for (const { s, b } of ways) {
        const pos = grounded(round(ctx, a, b, s * turn));
        if (ctx.line && ctx.line.weight > 0.3 && sideOf(ctx.line, pos(1)) * sideOf(ctx.line, a.c) < 0) continue;
        if (passes(ctx, pos, aim, S.see, S.see, keep, main.spot ? null : main)) return done(pos, aim, { ...a, s });
      }
      return null;
    };
    const { push: pushTo, arc: arcDegrees } = M;
    const rungs: ((a: Candidate) => Take | null)[] = pushTo
      ? [(a) => push(a, pushTo), (a) => push(a, (pushTo + 1) / 2), (a) => arc(a, 8, 0.2), (a) => push(a, 0.96)]
      : arcDegrees
        ? [(a) => arc(a, arcDegrees, M.rise, M.closer), (a) => arc(a, arcDegrees / 2, (M.rise ?? 0) / 2, M.closer), (a) => push(a, 0.9)]
        : [(a) => done((_e, out = V()) => out.copy(a.c), looking(S, S), a)];
    for (const group of [starts.slice(0, 6), starts.slice(6, 18)]) {
      for (const rung of rungs) {
        for (const a of group) {
          const got = rung(a);
          if (got) return got;
        }
      }
    }
    return note(fitted, null, ctx.fails);
  }

  function note(coverage: Coverage, result: Take | null, fails: Fails, chosen: Chosen | null = null): Take | null {
    log.push(noteOf(++takes, coverage.name, result, Math.round(performance.now() - started), fails, chosen));
    if (log.length > LOG_LENGTH) log.shift();
    if (result) {
      for (const w of result.who) recent.push({ ...w, take: takes });
      recent = recent.slice(-6);
    }
    return result;
  }

  return {
    shoot,
    log,
    forget() {
      recent = [];
      begun.clear();
    },
    get count() {
      return takes;
    },
  };
}
