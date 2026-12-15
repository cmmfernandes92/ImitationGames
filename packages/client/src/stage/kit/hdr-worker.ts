import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

/**
 * Reads .hdr pictures (skies) away from the page's thread, with three's own HDRLoader, so what comes back is what
 * `HDRLoader.parse()` gives on the page, to the bit.
 * In: { id, url (absolute) }. Out: { id, width, height, data (RGBA half floats, transferred), type } or { id, error }.
 */

/** What the page asks. */
export interface HdrAsk { readonly id: number; readonly url: string }

/** What the worker answers. */
export type HdrAnswer =
  | { readonly id: number; readonly width: number; readonly height: number; readonly data: Uint16Array | Float32Array | Uint8Array; readonly type: number; readonly error?: undefined }
  | { readonly id: number; readonly error: string };

// (this file runs as a worker; the client's TypeScript knows the DOM's globals, not a worker's)
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<HdrAsk>) => void) | null;
  postMessage(message: HdrAnswer, transfer?: Transferable[]): void;
};

let loader: HDRLoader | null = null;

scope.onmessage = async ({ data: ask }) => {
  try {
    loader ??= new HDRLoader();
    const buffer = await (await fetch(ask.url)).arrayBuffer();
    // (the typings say Float32Array or Uint8Array; a half-float sky, the loader's default, comes as Uint16Array)
    const { width, height, data, type } = loader.parse(buffer) as { width: number; height: number; data: Uint16Array | Float32Array | Uint8Array; type: number };
    scope.postMessage({ id: ask.id, width, height, data, type }, [data.buffer as ArrayBuffer]);
  } catch (e) {
    scope.postMessage({ id: ask.id, error: String((e as { message?: unknown } | null)?.message ?? e) });
  }
};
