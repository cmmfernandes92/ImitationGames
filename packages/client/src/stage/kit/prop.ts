import type { Point, Triple } from "./builder.ts";
import type { Prop } from "./facets.ts";

/* ------------------------------------------------------------------ *
 * Props in a layout: the things made on their own (not from a place's
 * stone) that a layout stands on a surface or hangs on a face. The kit
 * knows none of them: whoever builds a place hands it the makers, by
 * the type names its layout uses.
 * ------------------------------------------------------------------ */

/** Makes a prop from its entry in a layout. */
export type PropMaker = (entry: PropEntry) => Prop;

export interface PropSource {
  readonly id?: string;
  readonly type: string;
  /** Hung on a front face at [x, y]. */
  readonly face?: Point;
  /** Stood on a top at [x, z] from its middle. */
  readonly at?: Point;
  /** Its height (or length) in metres. */
  readonly size?: number;
  readonly turn?: number;
  /** How far its origin stands out of the face (default: its back just clear of the stone). */
  readonly out?: number;
  readonly light?: { readonly at?: Triple; readonly color?: string; readonly intensity?: number };
  readonly [option: string]: unknown;
}
export interface PropEntry extends PropSource {
  readonly id: string;
}
