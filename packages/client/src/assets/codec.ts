import * as THREE from "three";

/**
 * How a bake recipe's result becomes bytes and back (ADR 31). A result is one texture, or an object of textures
 * and/or plain data carrying typed arrays (nested objects and arrays included). A texture is kept as its 8-bit
 * RGBA pixels and sampler settings; typed arrays are packed into one 8-byte-aligned raw binary file and restored
 * as zero-copy views.
 */

/** The sampler settings a texture keeps. */
const SETTINGS = ["name", "wrapS", "wrapT", "magFilter", "minFilter", "generateMipmaps", "anisotropy", "colorSpace", "channel", "mapping"] as const;
type Setting = (typeof SETTINGS)[number];

/** Typed array constructors supported in recipe results. */
export const TYPED_ARRAYS = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
} as const;

export type TypedArrayName = keyof typeof TYPED_ARRAYS;
export type TypedArray = InstanceType<(typeof TYPED_ARRAYS)[TypedArrayName]>;

const ARRAY_NAMES = new Map<unknown, TypedArrayName>(
  (Object.entries(TYPED_ARRAYS) as [TypedArrayName, unknown][]).map(([name, ctor]) => [ctor, name]),
);

/** True for any numeric typed array supported by the store (minification-safe constructor check). */
export function isTypedArray(value: unknown): value is TypedArray {
  return ArrayBuffer.isView(value) && ARRAY_NAMES.has(value.constructor);
}

/** Placeholder replacing a typed array inside an entry header's `data`. */
export interface ArrayRef {
  readonly $array: TypedArrayName;
  /** Byte offset in the entry's `.bin` file (always a multiple of 8). */
  readonly offset: number;
  /** Element count (not bytes). */
  readonly length: number;
}

/** One typed array packed from a recipe result, with its path and byte slice. */
export interface PackedArray {
  readonly path: string;
  readonly type: TypedArrayName;
  readonly offset: number;
  readonly length: number;
  readonly bytes: Uint8Array;
}

export interface TextureHeader {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly settings: Readonly<Partial<Record<Setting, unknown>>> & {
    readonly repeat: readonly [number, number];
    readonly offset: readonly [number, number];
    readonly center: readonly [number, number];
    readonly rotation: number;
  };
}

/** One kept result, as its module's manifest lists it. */
export interface EntryHeader {
  readonly recipe: string;
  /** The recipe's freshness hash when this entry was made. */
  readonly hash: string;
  readonly shape: "texture" | "object";
  /** Textures by field; "" for a result that is one texture. */
  readonly textures: Readonly<Record<string, TextureHeader>>;
  /** Raw file holding all typed arrays of this entry, 8-byte aligned. Absent when the entry holds no arrays. */
  readonly arrays?: string;
  /** The result's plain-data fields (with each typed array replaced by its `ArrayRef`). */
  readonly data: Readonly<Record<string, unknown>>;
}

/** True if `value` is an `ArrayRef` placeholder object from an entry header. */
export function isArrayRef(value: unknown): value is ArrayRef {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return typeof r.$array === "string" && r.$array in TYPED_ARRAYS && typeof r.offset === "number" && typeof r.length === "number";
}

/** A texture's pixels as the GPU takes them, or why they can't be kept exactly. */
export function pixelsOf(texture: THREE.Texture): { width: number; height: number; data: Uint8Array } | { why: string } {
  if (texture.type !== THREE.UnsignedByteType || texture.format !== THREE.RGBAFormat) return { why: "not 8-bit RGBA" };
  const image = texture.image as { width: number; height: number; data?: ArrayBufferView; getContext?: (kind: "2d") => CanvasRenderingContext2D | null } | null;
  if (!image) return { why: "no image" };
  if (image.data) {
    if (!(image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray) || image.data.length !== image.width * image.height * 4) return { why: "not 8-bit RGBA data" };
    if (texture.flipY) return { why: "flipped data" };
    return { width: image.width, height: image.height, data: new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.length) };
  }
  const context = image.getContext?.("2d");
  if (!context) return { why: "not data or a 2D canvas" };
  const d = context.getImageData(0, 0, image.width, image.height).data;
  // a canvas keeps its colour multiplied by its alpha, so what lies under a clear pixel can't be read back out of it
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return { why: "a canvas with clear pixels" };
  if (texture.premultiplyAlpha) return { why: "premultiplied" };
  if (!texture.flipY) return { width: image.width, height: image.height, data: new Uint8Array(d.buffer) };
  // a flipped canvas goes to the GPU bottom row first
  const out = new Uint8Array(d.length);
  const row = image.width * 4;
  for (let y = 0; y < image.height; y++) out.set(d.subarray((image.height - 1 - y) * row, (image.height - y) * row), y * row);
  return { width: image.width, height: image.height, data: out };
}

export interface DescribedResult {
  readonly shape: EntryHeader["shape"];
  readonly textures: Record<string, THREE.Texture>;
  readonly data: Record<string, unknown>;
  readonly arrays: readonly PackedArray[];
  /** Packed 8-byte-aligned bytes of every typed array, or null when the result holds no typed arrays. */
  readonly bin: Uint8Array | null;
}

/** A recipe's result split into its textures, packed typed arrays, and plain data, or why it can't be kept. */
export function describe(result: unknown): DescribedResult | { why: string } {
  if (result instanceof THREE.Texture) return { shape: "texture", textures: { "": result }, data: {}, arrays: [], bin: null };
  if (result === null || typeof result !== "object" || Array.isArray(result) || isTypedArray(result)) {
    return { why: "gives back no texture or typed array" };
  }
  const textures: Record<string, THREE.Texture> = {};
  const data: Record<string, unknown> = {};
  const arrays: PackedArray[] = [];
  let cursor = 0;
  let error: string | null = null;

  const walk = (value: unknown, path: string): unknown => {
    if (error !== null) return null;
    if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string" || value === undefined) {
      return value;
    }
    if (typeof value === "function") {
      error = `gives back a function (${path})`;
      return null;
    }
    if (value instanceof THREE.Texture) {
      error = `nested texture (${path})`;
      return null;
    }
    if (isTypedArray(value)) {
      const type = ARRAY_NAMES.get(value.constructor)!;
      const offset = Math.ceil(cursor / 8) * 8;
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      cursor = offset + bytes.byteLength;
      arrays.push({ path, type, offset, length: value.length, bytes });
      return { $array: type, offset, length: value.length } satisfies ArrayRef;
    }
    if (Array.isArray(value)) {
      const out = new Array<unknown>(value.length);
      for (let i = 0; i < value.length; i++) out[i] = walk(value[i], `${path}[${i}]`);
      return out;
    }
    if (typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        if (v !== undefined) out[k] = walk(v, `${path}.${k}`);
      }
      return out;
    }
    error = `unsupported value (${path})`;
    return null;
  };

  for (const [k, v] of Object.entries(result)) {
    if (v instanceof THREE.Texture) textures[k] = v;
    else if (typeof v === "function") return { why: `gives back a function (${k})` };
    else if (v !== undefined) {
      data[k] = walk(v, k);
      if (error !== null) return { why: error };
    }
  }
  if (!Object.keys(textures).length && !arrays.length) return { why: "gives back no texture or typed array" };

  let bin: Uint8Array | null = null;
  if (arrays.length) {
    bin = new Uint8Array(cursor);
    for (const a of arrays) bin.set(a.bytes, a.offset);
  }
  return { shape: "object", textures, data, arrays, bin };
}

/** Collects and validates every `ArrayRef` in an entry header's `data`, returning their paths and required byte size. */
export function collectArrayRefs(
  data: unknown,
): { readonly refs: readonly { readonly path: string; readonly ref: ArrayRef }[]; readonly minBytes: number } | { readonly why: string } {
  const refs: { path: string; ref: ArrayRef }[] = [];
  let minBytes = 0;
  let error: string | null = null;

  const walk = (value: unknown, path: string): void => {
    if (error !== null || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) walk(value[i], `${path}[${i}]`);
      return;
    }
    const r = value as Record<string, unknown>;
    if ("$array" in r) {
      if (!isArrayRef(value)) {
        error = `invalid array ref (${path})`;
        return;
      }
      const Ctor = TYPED_ARRAYS[value.$array];
      if (!Number.isInteger(value.offset) || value.offset < 0 || value.offset % 8 !== 0) {
        error = `unaligned array offset (${path})`;
        return;
      }
      if (!Number.isInteger(value.length) || value.length < 0) {
        error = `invalid array length (${path})`;
        return;
      }
      const end = value.offset + value.length * Ctor.BYTES_PER_ELEMENT;
      if (end > minBytes) minBytes = end;
      refs.push({ path, ref: value });
      return;
    }
    for (const [k, v] of Object.entries(r)) walk(v, path ? `${path}.${k}` : k);
  };

  walk(data, "");
  if (error !== null) return { why: error };
  return { refs, minBytes };
}

/** Rebuilds plain data from an entry header, replacing every `ArrayRef` with a zero-copy view into `buffer`. */
export function hydrateData(value: unknown, buffer: ArrayBuffer | null): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => hydrateData(item, buffer));
  if (isArrayRef(value)) {
    if (!buffer) throw new Error(`missing array buffer for ${value.$array}`);
    const Ctor = TYPED_ARRAYS[value.$array];
    return new Ctor(buffer, value.offset, value.length);
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = hydrateData(v, buffer);
  return out;
}

/** A texture's settings, as an entry keeps them. */
export function settingsOf(texture: THREE.Texture): TextureHeader["settings"] {
  const out: Record<string, unknown> = {};
  for (const k of SETTINGS) out[k] = texture[k];
  return {
    ...out,
    repeat: [texture.repeat.x, texture.repeat.y],
    offset: [texture.offset.x, texture.offset.y],
    center: [texture.center.x, texture.center.y],
    rotation: texture.rotation,
  };
}

/** A texture made from a kept image, set up as the recipe set it up. Textures of one entry share their images' upload. */
export function textureFrom(source: THREE.Source<ImageBitmap>, header: TextureHeader): THREE.Texture {
  const t = new THREE.Texture();
  t.source = source;
  const s = header.settings as Record<string, unknown>;
  for (const k of SETTINGS) if (s[k] !== undefined) (t as unknown as Record<string, unknown>)[k] = s[k];
  t.repeat.fromArray(header.settings.repeat);
  t.offset.fromArray(header.settings.offset);
  t.center.fromArray(header.settings.center);
  t.rotation = header.settings.rotation;
  t.flipY = false; // the kept rows are already in the order the GPU takes them
  t.premultiplyAlpha = false;
  t.needsUpdate = true;
  return t;
}
