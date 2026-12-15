import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import type { HdrAnswer } from "./hdr-worker.ts";

/**
 * Photographed skies (.hdr), read in a worker so the page is not held up while they are read: ask early, and a sky
 * is there by the time it is wanted. Where no worker can be had, or the worker fails, HDRLoader reads it on the page.
 */

let worker: Worker | null = null, next = 0;
const waiting = new Map<number, (answer: HdrAnswer) => void>(), asked = new Map<string, Promise<HdrAnswer>>();

/** A worker fetches relative to its own file: every address it is given is made absolute against the document's. */
const absolute = (url: string): string => new URL(url, document.baseURI).href;

function ask(url: string): Promise<HdrAnswer> {
  if (!worker) {
    worker = new Worker(new URL("./hdr-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<HdrAnswer>) => { const w = waiting.get(data.id); waiting.delete(data.id); w?.(data); };
  }
  const id = ++next;
  return new Promise((done) => {
    waiting.set(id, done);
    worker?.postMessage({ id, url });
  });
}

/** Starts reading a sky now; `loadSky` takes the answer. */
export function askSky(url: string): void {
  if (typeof Worker === "undefined") return;
  const at = absolute(url);
  if (!asked.has(at)) asked.set(at, ask(at));
}

/**
 * Loads a sky as `HDRLoader().load()` would: the same texture, set up the same way (three's DataTextureLoader and
 * HDRLoader's own settings for a half-float sky), the same bits.
 */
export function loadSky(url: string, onLoad: (texture: THREE.DataTexture) => void, onError?: (error: unknown) => void): void {
  if (typeof Worker === "undefined") {
    new HDRLoader().load(url, onLoad, undefined, onError);
    return;
  }
  const at = absolute(url);
  askSky(at);
  const asking = asked.get(at) as Promise<HdrAnswer>; // (askSky just made it, if it was not there)
  asked.delete(at);   // (its half floats are the texture's now)
  void asking.then((r) => {
    if (r.error !== undefined) {
      console.warn(`sky ${url}: read on the page (${r.error})`);
      new HDRLoader().load(url, onLoad, undefined, onError);
      return;
    }
    // as DataTextureLoader.load() makes it from what parse() gave, then HDRLoader's own settings for a half-float sky
    const texture = new THREE.DataTexture();
    texture.image.width = r.width; texture.image.height = r.height; texture.image.data = r.data;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.anisotropy = 1;
    texture.type = r.type as THREE.TextureDataType;
    texture.needsUpdate = true;
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.generateMipmaps = false;
    texture.flipY = true;
    onLoad(texture);
  });
}
