import * as THREE from "three";
import { collectArrayRefs, describe, hydrateData, pixelsOf, settingsOf, textureFrom, TYPED_ARRAYS, type EntryHeader, type TextureHeader } from "./codec.ts";
import { assertPlain, fnv, stable } from "./plain.ts";

/**
 * The asset store (glossary; ADR 31): the results bake recipes have made, kept as files and read back instead
 * of made again. Loaded once per episode, before its places are built, from its module's manifest.
 */

export interface StoreOptions {
  /** The freshness hash of every recipe, as the build computed it. An entry made with another is stale. */
  readonly hashes: Readonly<Record<string, string>>;
  /** `off`: every recipe runs, as if there were no store. `check`: as `use`, and `check()` compares. */
  readonly mode?: "use" | "off" | "check";
  /** Development: hand every result the store lacks to the dev server, which keeps it. */
  readonly record?: boolean;
  /** Where the store is served. */
  readonly base?: string;
}

/** What the store did since it was loaded, for the console and the bake tool. */
export interface StoreReport {
  readonly read: number;
  readonly used: number;
  readonly made: number;
  readonly stale: number;
  readonly unkept: readonly string[];
  readonly readMs: number;
}

interface Held {
  readonly header: EntryHeader;
  readonly sources: Readonly<Record<string, THREE.Source<ImageBitmap>>>;
  /** Raw `.bin` buffer backing every typed-array view of this entry, dropped by `release()`. */
  buffer: ArrayBuffer | null;
  used: boolean;
  /** Textures made from it, and whether each has gone to the GPU yet. */
  readonly made: { texture: THREE.Texture; uploaded: boolean }[];
  released: boolean;
}

/** A manifest: every entry a module's places asked for, by key. */
interface Manifest {
  readonly format: 1;
  readonly entries: Readonly<Record<string, EntryHeader>>;
}

const FORMAT = 1;

/** The file an entry's texture is kept in. */
export const fileOf = (key: string, recipe: string, field: string): string => `${recipe.replace(/[^a-z0-9]+/gi, "-")}-${fnv(key)}${field ? `-${field}` : ""}.png`;

/** The file an entry's packed typed arrays are kept in. */
export const binFileOf = (key: string, recipe: string): string => `${recipe.replace(/[^a-z0-9]+/gi, "-")}-${fnv(key)}.bin`;

export function createAssetStore() {
  const recipes = new Map<string, (args: never) => unknown>();
  const held = new Map<string, Held>();
  const pending = new Set<Promise<void>>();
  let options: StoreOptions = { hashes: {}, mode: "off" };
  let moduleId = "";
  let report = { read: 0, used: 0, made: 0, stale: 0, unkept: [] as string[], readMs: 0 };

  function rebuild(entry: Held): unknown {
    const textures: Record<string, THREE.Texture> = {};
    for (const [field, header] of Object.entries(entry.header.textures)) {
      const source = entry.sources[field];
      if (!source) continue;
      const texture = textureFrom(source, header);
      const made = { texture, uploaded: false };
      texture.onUpdate = () => (made.uploaded = true);
      entry.made.push(made);
      textures[field] = texture;
    }
    if (entry.header.shape === "texture") return textures[""];
    const data = hydrateData(entry.header.data, entry.buffer) as Record<string, unknown>;
    return { ...data, ...textures };
  }

  function keep(key: string, recipe: string, result: unknown): void {
    const hash = options.hashes[recipe];
    const described = describe(result);
    if (!hash || "why" in described) {
      report.unkept.push(`${recipe}: ${hash ? (described as { why: string }).why : "the build knows no such recipe"}`);
      return;
    }
    const send = async () => {
      const textures: Record<string, TextureHeader> = {};
      for (const [field, texture] of Object.entries(described.textures)) {
        const pixels = pixelsOf(texture);
        if ("why" in pixels) {
          report.unkept.push(`${recipe}: ${field || "texture"}: ${pixels.why}`);
          return;
        }
        const file = fileOf(key, recipe, field);
        const answer = await fetch(`/__bake/file?name=${encodeURIComponent(file)}&width=${pixels.width}&height=${pixels.height}`, { method: "POST", body: pixels.data.slice() });
        if (!answer.ok) throw new Error(`the dev server kept no ${file}: ${answer.status}`);
        textures[field] = { file, width: pixels.width, height: pixels.height, settings: settingsOf(texture) };
      }
      let arrays: string | undefined;
      if (described.bin !== null) {
        arrays = binFileOf(key, recipe);
        const answer = await fetch(`/__bake/file?name=${encodeURIComponent(arrays)}`, { method: "POST", body: described.bin.slice() });
        if (!answer.ok) throw new Error(`the dev server kept no ${arrays}: ${answer.status}`);
      }
      const header: EntryHeader = {
        recipe,
        hash,
        shape: described.shape,
        textures,
        ...(arrays !== undefined && { arrays }),
        data: described.data,
      };
      const answer = await fetch("/__bake/entry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ module: moduleId, key, header }) });
      if (!answer.ok) throw new Error(`the dev server kept no entry for ${recipe}: ${answer.status}`);
    };
    const sending = send().catch((error: unknown) => console.warn("asset store:", error));
    pending.add(sending);
    void sending.finally(() => pending.delete(sending));
  }

  return {
    /** Registers a recipe's maker, so `check()` can make it again. Called by `defineRecipe`. */
    register(id: string, make: (args: never) => unknown): void {
      recipes.set(id, make);
    },

    /** Reads a module's manifest and opens its fresh entries' files. Resolves when they are ready; a missing store is no error. */
    async load(module: string, opts: StoreOptions): Promise<void> {
      options = opts;
      moduleId = module;
      held.clear();
      report = { read: 0, used: 0, made: 0, stale: 0, unkept: [], readMs: 0 };
      if (opts.mode === "off") return;
      const t0 = performance.now();
      const base = opts.base ?? "/baked/";
      let manifest: Manifest;
      try {
        const answer = await fetch(`${base}manifests/${module}.json`, { cache: "no-store" });
        if (!answer.ok) return;
        manifest = (await answer.json()) as Manifest;
      } catch {
        return;
      }
      if (manifest.format !== FORMAT) return;
      await Promise.all(Object.entries(manifest.entries).map(async ([key, header]) => {
        if (opts.hashes[header.recipe] !== header.hash) {
          report.stale++;
          return;
        }
        try {
          const arrayRefs = collectArrayRefs(header.data);
          if ("why" in arrayRefs) throw new Error(arrayRefs.why);
          if (header.arrays === undefined && arrayRefs.refs.length > 0) throw new Error("missing arrays file name");

          const sources: Record<string, THREE.Source<ImageBitmap>> = {};
          const texturesDone = Promise.all(Object.entries(header.textures).map(async ([field, t]) => {
            const res = await fetch(`${base}files/${t.file}`);
            if (!res.ok) throw new Error(`missing ${t.file}: ${res.status}`);
            const blob = await res.blob();
            sources[field] = new THREE.Source(await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
          }));

          let buffer: ArrayBuffer | null = null;
          const arraysDone = header.arrays !== undefined
            ? (async () => {
                const res = await fetch(`${base}files/${header.arrays}`);
                if (!res.ok) throw new Error(`missing ${header.arrays}: ${res.status}`);
                const buf = await res.arrayBuffer();
                if (buf.byteLength < arrayRefs.minBytes) throw new Error(`short ${header.arrays}: ${buf.byteLength} < ${arrayRefs.minBytes}`);
                buffer = buf;
              })()
            : Promise.resolve();

          await Promise.all([texturesDone, arraysDone]);
          held.set(key, { header, sources, buffer, used: false, made: [], released: false });
          report.read++;
        } catch {
          report.stale++;
        }
      }));
      report.readMs = Math.round(performance.now() - t0);
    },

    /** A recipe's result: from the store when it holds a fresh one, else made now (and, recording, kept). */
    take<A, R>(recipe: string, args: A, make: (args: A) => R): R {
      if (options.record) assertPlain(args ?? null);
      if (options.mode === "off") return make(args);
      const key = `${recipe}:${stable(args ?? null)}`;
      const entry = held.get(key);
      if (entry && !entry.released) {
        entry.used = true;
        report.used++;
        return rebuild(entry) as R;
      }
      const result = make(args);
      report.made++;
      if (options.record && !entry) keep(key, recipe, result);
      return result;
    },

    /**
     * Frees the decoded images and raw array buffers of used entries whose every texture has gone to the GPU
     * (not in `check` mode). A recipe asked again after this makes its result anew.
     */
    release(): void {
      if (options.mode === "check") return; // (check() reads the images and buffers again)
      for (const entry of held.values()) {
        if (entry.released || !entry.used || entry.made.some((m) => !m.uploaded)) continue;
        for (const source of Object.values(entry.sources)) (source.data as ImageBitmap).close();
        entry.buffer = null;
        entry.released = true;
      }
    },

    /** Resolves once everything handed to the dev server has been kept. */
    async settled(): Promise<void> {
      while (pending.size) await Promise.all(pending);
    },

    report(): StoreReport {
      return { ...report, unkept: [...report.unkept] };
    },

    /**
     * Makes every entry the store read again and compares the two, byte for byte: textures through the GPU, and
     * typed arrays by type, length, and raw bytes against the loaded `.bin` buffer.
     */
    check(): { checked: number; differ: { key: string; field: string; bad: number }[] } {
      let gl: WebGL2RenderingContext | null = null;
      let framebuffer: WebGLFramebuffer | null = null;
      const getGl = (): { gl: WebGL2RenderingContext; framebuffer: WebGLFramebuffer | null } => {
        if (!gl) {
          gl = new OffscreenCanvas(4, 4).getContext("webgl2");
          if (!gl) throw new Error("no WebGL2 to check with");
          framebuffer = gl.createFramebuffer();
        }
        return { gl, framebuffer };
      };
      const differ: { key: string; field: string; bad: number }[] = [];
      let checked = 0;
      for (const [key, entry] of held) {
        const make = recipes.get(entry.header.recipe);
        if (!make) continue;
        const args: unknown = JSON.parse(key.slice(entry.header.recipe.length + 1));
        const described = describe(make((args ?? undefined) as never));
        if ("why" in described) continue;
        const textureFields = Object.keys(entry.header.textures);
        if (textureFields.length) {
          const ctx = getGl();
          for (const field of textureFields) {
            const made = described.textures[field];
            const want = made ? pixelsOf(made) : { why: "missing" };
            const bitmap = entry.sources[field]?.data as ImageBitmap | undefined;
            if ("why" in want || !bitmap) continue;
            const texture = ctx.gl.createTexture();
            ctx.gl.bindTexture(ctx.gl.TEXTURE_2D, texture);
            ctx.gl.pixelStorei(ctx.gl.UNPACK_FLIP_Y_WEBGL, false);
            ctx.gl.pixelStorei(ctx.gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            ctx.gl.pixelStorei(ctx.gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, ctx.gl.NONE);
            ctx.gl.texImage2D(ctx.gl.TEXTURE_2D, 0, ctx.gl.RGBA8, bitmap.width, bitmap.height, 0, ctx.gl.RGBA, ctx.gl.UNSIGNED_BYTE, bitmap);
            ctx.gl.bindFramebuffer(ctx.gl.FRAMEBUFFER, ctx.framebuffer);
            ctx.gl.framebufferTexture2D(ctx.gl.FRAMEBUFFER, ctx.gl.COLOR_ATTACHMENT0, ctx.gl.TEXTURE_2D, texture, 0);
            const got = new Uint8Array(bitmap.width * bitmap.height * 4);
            ctx.gl.readPixels(0, 0, bitmap.width, bitmap.height, ctx.gl.RGBA, ctx.gl.UNSIGNED_BYTE, got);
            ctx.gl.deleteTexture(texture);
            let bad = got.length === want.data.length ? 0 : -1;
            if (!bad) for (let i = 0; i < got.length; i++) if (got[i] !== want.data[i]) bad++;
            checked++;
            if (bad) differ.push({ key: key.slice(0, 120), field, bad });
          }
        }
        if (entry.header.arrays !== undefined || described.arrays.length > 0) {
          const keptRefs = collectArrayRefs(entry.header.data);
          const keptByPath = new Map("why" in keptRefs ? [] : keptRefs.refs.map((r) => [r.path, r.ref] as const));
          const wantByPath = new Map(described.arrays.map((a) => [a.path, a] as const));
          const paths = new Set([...keptByPath.keys(), ...wantByPath.keys()]);
          for (const path of paths) {
            const kept = keptByPath.get(path);
            const want = wantByPath.get(path);
            checked++;
            if (!kept || !want || !entry.buffer || kept.$array !== want.type || kept.length !== want.length) {
              differ.push({ key: key.slice(0, 120), field: path, bad: -1 });
              continue;
            }
            const byteLength = kept.length * TYPED_ARRAYS[kept.$array].BYTES_PER_ELEMENT;
            const got = new Uint8Array(entry.buffer, kept.offset, byteLength);
            let bad = got.length === want.bytes.length ? 0 : -1;
            if (!bad) for (let i = 0; i < got.length; i++) if (got[i] !== want.bytes[i]) bad++;
            if (bad) differ.push({ key: key.slice(0, 120), field: path, bad });
          }
        }
        for (const t of Object.values(described.textures)) t.dispose();
      }
      return { checked, differ };
    },
  };
}

/** The one asset store of the page. */
export const assets = createAssetStore();
export type AssetStore = typeof assets;
