/** Every field optional, all the way down: what a layout may leave out because a default fills it in. */
export type Loose<T> = T extends readonly unknown[] ? T : T extends object ? { readonly [K in keyof T]?: Loose<T[K]> } : T;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `over` laid on `base`: objects merge key by key, anything else (arrays too) replaces. */
export function merge<T>(base: T, over: Loose<T> | undefined): T {
  if (over === undefined) return base;
  if (!isObject(base) || !isObject(over)) return over as T;
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(over)) out[key] = merge(base[key], (over as Record<string, unknown>)[key] as never);
  return out as T;
}


/** The finish of a place at night, unless its layout says otherwise. */
export const NIGHT_FINISH = {
  bloom: { strength: 0.35, radius: 0.6, threshold: 0.85 },
  grade: { vignette: 0.55, grain: 0.04 },
} as const;
