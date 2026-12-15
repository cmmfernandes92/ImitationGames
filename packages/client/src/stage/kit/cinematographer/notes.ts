import type { Fails, Waypoint } from "./context.ts";
import { deg } from "./maths.ts";
import type { Take } from "./take.ts";

/** One take sought, for looking at: what was chosen, or what was refused. */
export interface TakeNote {
  readonly i: number;
  readonly coverage: string;
  readonly ok: boolean;
  /** How long it took to seek, milliseconds (for looking at only: nothing is chosen by it). */
  readonly ms: number;
  readonly seconds: number | null;
  readonly fails: Fails;
  readonly chosen: Readonly<Record<string, number | boolean | undefined>> | null;
}

/** What a chosen take is noted with: the camera or way chosen, its cost, and how it moved. */
export interface Chosen {
  readonly az?: number;
  readonly cost?: number;
  readonly way?: number;
  readonly bulge?: number;
  readonly hump?: number;
  readonly k?: number;
  readonly s?: number;
  readonly a?: Waypoint;
  readonly b?: Waypoint;
  readonly carried?: boolean;
  readonly tried?: number;
}

/** A take sought, as the log keeps it: angles in degrees, numbers rounded. */
export function noteOf(i: number, coverage: string, result: Take | null, ms: number, fails: Fails, chosen: Chosen | null): TakeNote {
  return {
    i,
    coverage,
    ok: !!result,
    ms,
    seconds: result ? +result.seconds.toFixed(1) : null,
    fails,
    chosen: chosen && {
      az: chosen.az != null ? Math.round(deg(chosen.az)) : undefined,
      cost: chosen.cost != null ? +chosen.cost.toFixed(2) : undefined,
      way: chosen.way != null ? Math.round(deg(chosen.way)) : undefined,
      bulge: chosen.bulge,
      hump: chosen.hump || undefined,
      k: chosen.k != null ? +chosen.k.toFixed(2) : undefined,
      s: chosen.s,
      a: chosen.a && Math.round(deg(chosen.a.az)),
      b: chosen.b && Math.round(deg(chosen.b.az)),
      carried: chosen.carried,
    },
  };
}
