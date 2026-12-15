/**
 * Time-of-day sky dome, HDR sky picture loader, sun/hemisphere lights, and dome screen lighting for the field.
 */
import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { makeSky, sunDirection } from "../../../../../stage/kit/land/sky.ts";
import { loadSky } from "../../../../../stage/kit/skies.ts";
import type { LocalMirror } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import type { BoardHex } from "../../../board/geometry.ts";
import type { Horn } from "../horn.ts";
import type { Plinth } from "../plinth.ts";
import type { Sector } from "../sectors/index.ts";
import type { FieldClosure } from "./closure.ts";
import type { FieldLayout, FieldPictureSpec } from "./layout.ts";
import { makeScreen, type Screen } from "./screen.ts";
import type { FieldContext, FieldPost } from "./types.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

interface LoadedPicture {
  readonly texture: THREE.DataTexture;
  readonly low: THREE.Color;
}

/** Controller for the arena field's sky, dome screen, directional/hemisphere lights, and hour presets. */
export interface FieldHours {
  readonly skyDir: THREE.Vector3;
  readonly screen: Screen | null;
  readonly lights: { readonly sun: THREE.DirectionalLight; readonly hemi: THREE.HemisphereLight };
  readonly times: readonly { readonly name: string; readonly key: string | undefined }[];
  readonly time: string | null;
  setTime(name: string): void;
  preload(): Promise<(THREE.DataTexture | null)[]>;
  dispose(): void;
}

/** Builds the sky backdrop, optional geodesic screen, lights, and time-of-day switcher. */
export function createFieldHours(params: {
  readonly ctx: FieldContext;
  readonly layout: FieldLayout;
  readonly scene: THREE.Scene;
  readonly sceneFog: THREE.FogExp2;
  readonly hexes: readonly BoardHex[];
  readonly focus: readonly SectorId[];
  readonly sectors: ReadonlyMap<SectorId, Sector>;
  readonly cornucopia: Horn;
  readonly plinth: Plinth;
  readonly mirror: LocalMirror | null;
  readonly closure: FieldClosure;
  readonly post: FieldPost;
  readonly warnings: string[];
}): FieldHours {
  const { ctx, layout: L, scene, sceneFog, hexes, focus, sectors, cornucopia, plinth, mirror, closure, post, warnings } = params;
  const S = L.hex.size;

  const sky = makeSky();
  scene.add(sky.mesh);
  const screen = L.screen ? makeScreen({ ...L.screen }) : null;
  if (screen && L.screen) {
    screen.dome.auto = L.screen.auto;
    scene.add(screen.group);
  }

  const pictures = new Map<string, LoadedPicture>();
  const waiting = new Map<string, { then: () => void; failed?: () => void }[]>();
  const pictureReady = (P: FieldPictureSpec): Promise<THREE.DataTexture | null> =>
    new Promise((done) => {
      const have = pictureFor(P, () => done(pictures.get(P.url)?.texture ?? null), () => done(null));
      if (have) done(have.texture);
    });
  function pictureFor(P: FieldPictureSpec, then: () => void, failed?: () => void): LoadedPicture | null {
    const cached = pictures.get(P.url);
    if (cached) return cached;
    const queue = waiting.get(P.url);
    if (queue) {
      queue.push({ then, ...(failed ? { failed } : {}) });
      return null;
    }
    waiting.set(P.url, [{ then, ...(failed ? { failed } : {}) }]);
    loadSky(
      P.url,
      (t) => {
        t.wrapS = THREE.RepeatWrapping;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        const img = t.image as { width: number; height: number; data: Uint16Array };
        const w = img.width;
        const h = img.height;
        const data = img.data;
        const low = new THREE.Color(0, 0, 0);
        const y = Math.round((h * (90 - 4)) / 180);
        const samples = Math.ceil(w / 16);
        for (let x = 0; x < w; x += 16) {
          low.r += THREE.DataUtils.fromHalfFloat(data[(y * w + x) * 4] as number) / samples;
          low.g += THREE.DataUtils.fromHalfFloat(data[(y * w + x) * 4 + 1] as number) / samples;
          low.b += THREE.DataUtils.fromHalfFloat(data[(y * w + x) * 4 + 2] as number) / samples;
        }
        pictures.set(P.url, { texture: t, low });
        for (const wcb of waiting.get(P.url) ?? []) wcb.then();
      },
      () => {
        warnings.push(`no sky picture at ${P.url}`);
        for (const wcb of waiting.get(P.url) ?? []) wcb.failed?.();
      },
    );
    return null;
  }

  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
  const sun = new THREE.DirectionalLight(0xffffff, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  const focusHexes = hexes.filter((h) => !h.sector || focus.includes(h.sector));
  const middle = focusHexes.reduce((m, h) => m.add(V(h.centre[0], 0, h.centre[1])), V(0, 0, 0)).multiplyScalar(1 / focusHexes.length);
  const span = Math.max(...focusHexes.map((h) => Math.hypot(h.centre[0] - middle.x, h.centre[1] - middle.z))) + S * 1.4;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 260 });
  sun.target.position.copy(middle);
  scene.add(hemi, sun, sun.target);
  mirror?.show(hemi);
  mirror?.show(sun);

  const fogSun = new THREE.Color();
  const fogAir = new THREE.Color();
  const grey = new THREE.Color();
  const skyDir = V(0, 1, 0);
  let time: string | null = null;

  function setTime(name: string): void {
    const T = L.times[name];
    if (!T) throw new Error(`field "${L.name}": no time called "${name}"`);
    time = name;
    const toSun = sunDirection(T.sun.azimuth, T.sun.elevation);
    sky.set({ ...T.sky, sunDir: toSun, sunColor: T.sun.color, sunSize: T.sun.size });
    const P = T.picture;
    const shown = P ? pictureFor(P, () => { if (time === name) setTime(name); }) : null;
    const turn = P ? (P.sunAt - (Math.atan2(toSun.z, toSun.x) / (Math.PI * 2) + 0.5)) * Math.PI * 2 : 0;
    sky.picture(shown?.texture ?? null, {
      turn,
      gain: P?.gain ?? 1,
      sun: P?.sun ?? 0,
      ...(P?.tint !== undefined ? { tint: P.tint } : {}),
      ...(P?.low !== undefined ? { low: P.low } : {}),
    });
    sun.color.set(T.sun.color);
    sun.intensity = T.sun.intensity;
    sun.position.copy(middle).addScaledVector(toSun, 120);
    sun.shadow.camera.updateProjectionMatrix();
    hemi.color.set(T.hemi.sky);
    hemi.groundColor.set(T.hemi.ground);
    hemi.intensity = T.hemi.intensity;
    if (T.fogColor) sceneFog.color.set(T.fogColor);
    else sceneFog.color.set(T.sky.horizon).multiplyScalar(T.sky.gain ?? 1);
    if (shown && P && !T.fogColor) {
      sceneFog.color.copy(shown.low).multiplyScalar((P.gain ?? 1) * (1 - 0.8 * (P.low ?? 0))).multiply(new THREE.Color(P.tint ?? "#ffffff"));
    }
    if (screen) screen.dome.strength = T.dome ?? 1;
    sceneFog.density = T.fog;
    scene.environment = ctx.bakeEnvironment(sky.backdrop(), { near: 1, far: 1000, size: 256, replaces: scene.environment });
    scene.environmentIntensity = T.env;
    cornucopia.setGlow(L.cornucopia.glow * T.lamps);
    plinth.setSky(T.env);
    for (const s of sectors.values()) s.setTime(T, { toSun });
    closure.light({
      sun: fogSun.set(T.sun.color).lerp(grey.setScalar((fogSun.r + fogSun.g + fogSun.b) / 3), 0.55).multiplyScalar(T.sun.intensity * 0.3 * Math.min(1, toSun.y * 3 + 0.25)),
      ambient: fogAir.set(T.hemi.sky).lerp(grey.setScalar((fogAir.r + fogAir.g + fogAir.b) / 3), 0.85).multiplyScalar(T.hemi.intensity * 0.8),
      toSun,
    });
    post.exposure = T.exposure;
    ctx.setExposure?.(T.exposure);
    skyDir.copy(toSun);
    ctx.invalidateShadows();
  }

  return {
    skyDir,
    screen,
    lights: { sun, hemi },
    times: Object.entries(L.times).map(([name, t]) => ({ name, key: t.key })),
    get time() { return time; },
    setTime,
    preload: () => Promise.all(Object.values(L.times).filter((t) => t.picture).map((t) => pictureReady(t.picture!))),
    dispose() {
      sky.dispose();
      screen?.dispose();
      for (const p of pictures.values()) p.texture.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
