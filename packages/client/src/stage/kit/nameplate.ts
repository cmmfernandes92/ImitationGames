import * as THREE from "three";
import type { Title } from "../../director/beat.ts";
import { paintMark } from "./brush.ts";
import { letteringFont, letteringReady, letteringWidth, writeLettering } from "./lettering.ts";

/* ------------------------------------------------------------------ *
 * The nameplate (glossary): what is written over a seat's orb. The
 * name on one line; under it, when the seat has a title, the title's
 * mark and its word.
 *
 * It is a flat card that always faces the camera. Stand it at the
 * middle of the orb: it floats from there, straight up the screen, so
 * from wherever the camera looks it sits over the orb and never across
 * it, and the foot of the picture is left to the subtitles. It is as
 * deep in the picture as the orb's middle: whatever stands in front of
 * the orb hides the words as it hides the orb.
 *
 * The words are painted once into a texture (ink in one channel, a
 * soft shade behind the ink in another); the colour, the strength of
 * the shade and the fade are the material's, so they can change with
 * no repainting.
 * ------------------------------------------------------------------ */

export interface NameplateOptions {
  readonly name: string;
  readonly title?: Title | null;
  /** How tall the name's letters are, in metres (their em). The rest is sized from it. */
  readonly size?: number;
  /** How far above where it stands the card's bottom edge floats, in metres: the orb's radius and a little air. */
  readonly rise?: number;
  /**
   * The card holds its size on screen, within limits: it is its true size seen from `at` metres; nearer it is
   * drawn smaller in step with the distance, down to `least` times its size (a close-up leaves little room over
   * an orb), and farther larger, up to `most` times (so a name can still be read across a place). Absent: it is
   * its true size from anywhere.
   */
  readonly hold?: { readonly at: number; readonly least: number; readonly most: number };
  /** The ink. */
  readonly color?: THREE.ColorRepresentation;
  /** How strongly the ink shines: 1 is the colour as given, before the place's exposure. */
  readonly gain?: number;
  /** How dark the shade behind the ink is, 0..1: more where the place behind is bright. */
  readonly shade?: number;
  readonly seed?: number;
}

export type Nameplate = ReturnType<typeof makeNameplate>;

/** The card's layout, in pixels of its texture. `EM` is the name's letter height; the rest follows. */
const EM = 112;
const PX = {
  name: { size: EM, tracking: EM * 0.13 },
  word: { size: EM * 0.6, tracking: EM * 0.6 * 0.2 },
  /** The side of the square the mark is painted in, how much heavier than drawn its strokes are, and the air between it and its word. */
  mark: EM * 1.3,
  markWeight: 1.4,
  markGap: EM * 0.3,
  /** Air round the words, for the shade to fade out in. */
  pad: EM * 0.42,
  /** From the top of the card to the name's baseline, and on to the middle of the title's line. */
  nameBase: EM * 1.24,
  titleMid: EM * 2.24,
  /** The card's height with a name alone, and with a title under it: the ink ends a little above its bottom edge. */
  short: EM * 1.6,
  tall: EM * 3.1,
  /** How far the shade spreads round the ink. */
  shade: EM * 0.2,
};

const INK = 0xdccfb6;

export function makeNameplate({ name, title = null, size = 0.3, rise = 0.9, hold, color = INK, gain = 1, shade = 0.8, seed = 1 }: NameplateOptions) {
  const uniforms = {
    uMap: { value: null as THREE.Texture | null },
    uSize: { value: new THREE.Vector2(1, 1) },
    uRise: { value: rise },
    uHold: { value: new THREE.Vector3(hold?.at ?? 1, hold?.least ?? 1, hold?.most ?? 1) },
    uInk: { value: new THREE.Color(color) },
    uGain: { value: gain },
    uShade: { value: shade },
    uOpacity: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      uniform vec2 uSize; uniform float uRise; uniform vec3 uHold;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // where it stands, seen from the camera; the card is laid out from there across and up the screen
        vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec2 size = uSize * clamp(-at.z / uHold.x, uHold.y, uHold.z);
        vec3 p = at.xyz + vec3(position.x * size.x, (position.y + 0.5) * size.y + uRise, 0.0);
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uInk; uniform float uGain; uniform float uShade; uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 t = texture2D(uMap, vUv).rg;
        float ink = t.r, shade = t.g * uShade * (1.0 - t.r);
        gl_FragColor = vec4(uInk * (uGain * ink), ink + shade) * uOpacity;
      }`,
  });
  const object = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  object.name = "nameplate";
  object.frustumCulled = false; // the card is laid out on screen by its shader: its bounds here say nothing
  object.renderOrder = 4; // after the glows a place lays over its stone
  object.userData.noRays = true;
  object.userData.noAO = true;
  object.visible = false; // until its words are painted

  let said = { name, title };
  let disposed = false;
  const fade = { now: 1, to: 1 };

  /** Paints the words, once the lettering is there, and hands the texture to the material. */
  function paint(): void {
    if (disposed) return;
    const { name: who, title: what } = said;
    const measure = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    const nameText = who.toUpperCase(), word = what?.text.toUpperCase() ?? "";
    measure.font = letteringFont(PX.name.size);
    const nameWidth = letteringWidth(measure, nameText, PX.name.tracking);
    measure.font = letteringFont(PX.word.size);
    const wordWidth = letteringWidth(measure, word, PX.word.tracking);
    const titleWidth = what ? PX.mark + PX.markGap + wordWidth : 0;
    const width = Math.ceil(Math.max(nameWidth, titleWidth) + PX.pad * 2), height = Math.ceil(what ? PX.tall : PX.short);

    // the ink, white on nothing
    const inkCanvas = document.createElement("canvas");
    inkCanvas.width = width;
    inkCanvas.height = height;
    const ink = inkCanvas.getContext("2d") as CanvasRenderingContext2D;
    ink.fillStyle = "#fff";
    ink.font = letteringFont(PX.name.size);
    writeLettering(ink, nameText, (width - nameWidth) / 2, PX.nameBase, PX.name.tracking);
    if (what) {
      const left = (width - titleWidth) / 2;
      paintMark(ink, what.mark, left, PX.titleMid - PX.mark / 2, PX.mark, seed, PX.markWeight);
      ink.font = letteringFont(PX.word.size);
      // capitals sit on the baseline with nothing below it: the line's middle is about a third of an em above it
      writeLettering(ink, word, left + PX.mark + PX.markGap, PX.titleMid + PX.word.size * 0.35, PX.word.tracking);
    }
    // the shade: the ink again, spread soft (a blurred shadow of it, laid three times so it holds close to the letters)
    const shadeCanvas = document.createElement("canvas");
    shadeCanvas.width = width;
    shadeCanvas.height = height;
    const soft = shadeCanvas.getContext("2d") as CanvasRenderingContext2D;
    soft.shadowColor = "#fff";
    soft.shadowBlur = PX.shade;
    for (let i = 0; i < 3; i++) soft.drawImage(inkCanvas, 0, 0);

    const inkData = ink.getImageData(0, 0, width, height).data, shadeData = soft.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      // a canvas counts rows from the top, a texture from the bottom
      const from = (height - 1 - y) * width * 4, to = y * width * 4;
      for (let x = 0; x < width; x++) {
        data[to + x * 4] = inkData[from + x * 4 + 3] as number;
        data[to + x * 4 + 1] = shadeData[from + x * 4 + 3] as number;
        data[to + x * 4 + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    uniforms.uMap.value?.dispose();
    uniforms.uMap.value = texture;
    uniforms.uSize.value.set(width, height).multiplyScalar(size / EM);
    object.visible = true;
  }
  void letteringReady().then(paint);

  return {
    object,
    /** What the plate says. Repainted only when it changes. */
    write(next: { readonly name: string; readonly title?: Title | null }): void {
      const title = next.title ?? null;
      if (next.name === said.name && title === said.title) return;
      said = { name: next.name, title };
      void letteringReady().then(paint);
    },
    /** How much of it shows, 0..1: it eases there. `at once`: no easing. */
    fade(to: number, atOnce = false): void {
      fade.to = to;
      if (atOnce) uniforms.uOpacity.value = fade.now = to;
    },
    update(dt: number): void {
      if (fade.now === fade.to) return;
      fade.now += (fade.to - fade.now) * (1 - Math.exp(-dt * 3));
      if (Math.abs(fade.to - fade.now) < 0.004) fade.now = fade.to;
      uniforms.uOpacity.value = fade.now;
    },
    /** The card's size in metres, as painted. */
    get size(): THREE.Vector2 {
      return uniforms.uSize.value;
    },
    material,
    dispose(): void {
      disposed = true;
      uniforms.uMap.value?.dispose();
      uniforms.uMap.value = null;
      material.dispose();
      object.geometry.dispose();
    },
  };
}
