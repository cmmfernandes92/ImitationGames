/** Plain data: what a bake recipe may take as arguments (ADR 31). */
export type Plain = null | boolean | number | string | readonly Plain[] | { readonly [key: string]: Plain | undefined };

/** Throws unless `value` is plain data: finite numbers, strings, booleans, null, arrays and plain objects of them. */
export function assertPlain(value: unknown, path = "args"): asserts value is Plain {
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${path} is ${value}: a bake recipe takes finite numbers only`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertPlain(v, `${path}[${i}]`));
    return;
  }
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [k, v] of Object.entries(value)) if (v !== undefined) assertPlain(v, `${path}.${k}`);
    return;
  }
  throw new Error(`${path} is not plain data (${typeof value}): a bake recipe takes numbers, strings, booleans, arrays and plain objects`);
}

/** The same text for the same data, whatever order an object's keys were written in. Absent keys are left out. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((k) => record[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(record[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** FNV-1a over a string's UTF-16 units, as 8 hex digits: a short name for a key. */
export function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
