import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { Pass } from "three/addons/postprocessing/Pass.js";
import { describe, expect, it } from "vitest";
import { AirPass } from "../src/stage/kit/air.ts";
import { DepthTap } from "../src/stage/kit/focus.ts";
import { DepthTap as NamedDepthTap } from "../src/stage/kit/focus/passes.ts";
import { makeHexFog } from "../src/stage/kit/hex-fog/hex-fog.ts";
import {
  PLACE_PASS_START,
  applyPlacePasses,
  stagePassOrder,
  type PlacePasses,
  type StageBasePasses,
} from "../src/stage/stage.ts";

class StubPass extends Pass {
  readonly label: string;
  sized: readonly [number, number] | null = null;
  constructor(label: string, needsSwap = true) {
    super();
    this.label = label;
    this.needsSwap = needsSwap;
  }
  override setSize(width: number, height: number): void {
    this.sized = [width, height];
  }
  override render(): void {}
}

function makeMockRenderer(onRender?: (object: THREE.Object3D) => void): THREE.WebGLRenderer {
  let current: THREE.WebGLRenderTarget | null = null;
  return {
    getPixelRatio: () => 1,
    getRenderTarget: () => current,
    setRenderTarget(target: THREE.WebGLRenderTarget | null) {
      current = target;
    },
    render(object: THREE.Object3D) {
      onRender?.(object);
    },
  } as unknown as THREE.WebGLRenderer;
}

describe("stage post-processing chain", () => {
  it("places hexFog after both depth taps and before air and rays", () => {
    const base: StageBasePasses<string> = {
      render: "render",
      namedTap: "namedTap",
      tap: "tap",
      sanitize: "sanitize",
      focus: "focus",
      namedFocus: "namedFocus",
      bloom: "bloom",
      output: "output",
      grade: "grade",
    };

    expect(PLACE_PASS_START).toBe(3);
    expect(stagePassOrder(base)).toEqual([
      "render",
      "namedTap",
      "tap",
      "sanitize",
      "focus",
      "namedFocus",
      "bloom",
      "output",
      "grade",
    ]);

    expect(stagePassOrder(base, { hexFog: "hexFog", air: "air", rays: "rays" })).toEqual([
      "render",
      "namedTap",
      "tap",
      "hexFog",
      "air",
      "rays",
      "sanitize",
      "focus",
      "namedFocus",
      "bloom",
      "output",
      "grade",
    ]);
  });

  it("inserts, swaps and removes a place's hexFog, air and rays passes in a real EffectComposer", () => {
    const target = new THREE.WebGLRenderTarget(100, 50, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(100, 50),
    });
    const composer = new EffectComposer(makeMockRenderer(), target);

    const base: StageBasePasses<StubPass> = {
      render: new StubPass("render", false),
      namedTap: new StubPass("namedTap", false),
      tap: new StubPass("tap", false),
      sanitize: new StubPass("sanitize"),
      focus: new StubPass("focus"),
      namedFocus: new StubPass("namedFocus"),
      bloom: new StubPass("bloom"),
      output: new StubPass("output"),
      grade: new StubPass("grade"),
    };
    for (const pass of stagePassOrder(base)) composer.addPass(pass);

    const names = () => composer.passes.map((p) => (p as StubPass).label);
    const placeA: PlacePasses<StubPass, StubPass, StubPass> = {
      hexFog: new StubPass("hexFog-A"),
      air: new StubPass("air-A"),
      rays: new StubPass("rays-A"),
    };
    const placeB: PlacePasses<StubPass, StubPass, StubPass> = {
      hexFog: new StubPass("hexFog-B"),
    };

    // Place A with hexFog + air + rays
    composer.setSize(1280, 720);
    applyPlacePasses(composer, {}, placeA, 1280, 720);
    expect(names()).toEqual([
      "render",
      "namedTap",
      "tap",
      "hexFog-A",
      "air-A",
      "rays-A",
      "sanitize",
      "focus",
      "namedFocus",
      "bloom",
      "output",
      "grade",
    ]);
    expect(placeA.hexFog!.sized).toEqual([1280, 720]);
    expect(placeA.air!.sized).toEqual([1280, 720]);
    expect(placeA.rays!.sized).toEqual([1280, 720]);

    // Switching to Place B removes A's hexFog, air and rays and inserts B's hexFog at index 3
    composer.setSize(1920, 1080);
    applyPlacePasses(composer, placeA, placeB, 1920, 1080);
    expect(names()).toEqual([
      "render",
      "namedTap",
      "tap",
      "hexFog-B",
      "sanitize",
      "focus",
      "namedFocus",
      "bloom",
      "output",
      "grade",
    ]);
    expect(placeB.hexFog!.sized).toEqual([1920, 1080]);

    // Dropping / warm finally removes B's hexFog and restores the bare base chain
    applyPlacePasses(composer, placeB, {}, 1920, 1080);
    expect(names()).toEqual([
      "render",
      "namedTap",
      "tap",
      "sanitize",
      "focus",
      "namedFocus",
      "bloom",
      "output",
      "grade",
    ]);

    composer.dispose();
    target.dispose();
  });

  it("gives AirPass the same depth texture when no hexFog runs, and preserves scene depth after hexFog swaps buffers", () => {
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 900);
    cam.position.set(0, 5, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const target = new THREE.WebGLRenderTarget(100, 50, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(100, 50),
    });
    let airSeenDepth: THREE.Texture | null = null;
    let airReadBufferDepth: THREE.DepthTexture | null = null;

    const renderer = makeMockRenderer((object) => {
      const mat = (object as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (mat?.uniforms && "tDepth" in mat.uniforms && "uGlowPos" in mat.uniforms) {
        airSeenDepth = mat.uniforms.tDepth!.value as THREE.Texture | null;
      }
    });

    const composer = new EffectComposer(renderer, target);
    // EffectComposer clones target into renderTarget2; give each buffer its own distinct DepthTexture
    // so a swapped buffer is distinguishable from the scene's depth buffer.
    composer.renderTarget1.depthTexture = new THREE.DepthTexture(100, 50);
    composer.renderTarget2.depthTexture = new THREE.DepthTexture(100, 50);

    const renderStub = new StubPass("render", false);
    const namedTap = new NamedDepthTap();
    const tap = new DepthTap();
    const air = new AirPass(cam, tap, { glows: 1 });
    const origAirRender = air.render.bind(air);
    air.render = (r, writeBuffer, readBuffer, dt) => {
      airReadBufferDepth = readBuffer.depthTexture;
      origAirRender(r, writeBuffer, readBuffer, dt);
    };

    const fog = makeHexFog({ size: 7.5, radius: 48.7, scale: 0.5 });
    const hexFogPass = fog.pass(cam, tap);

    for (const pass of [renderStub, namedTap, tap]) composer.addPass(pass);

    // 1. Without hexFog (Werewolf's chain): tap.texture is identical to readBuffer.depthTexture
    applyPlacePasses(composer, {}, { air }, 100, 50);
    const sceneDepthWithoutFog = composer.readBuffer.depthTexture;
    composer.render(0.016);
    expect(tap.texture).toBe(sceneDepthWithoutFog);
    expect(airReadBufferDepth).toBe(sceneDepthWithoutFog);
    expect(airSeenDepth).toBe(sceneDepthWithoutFog);

    // 2. With hexFog enabled before air: hexFog swaps buffers, so air's readBuffer.depthTexture is stale,
    //    but both hexFog and air still read this frame's scene depth from tap.
    fog.set(new Map([["0,-3", 1]]));
    applyPlacePasses(composer, { air }, { hexFog: hexFogPass, air }, 100, 50);
    expect(composer.passes.indexOf(hexFogPass)).toBe(3);
    expect(composer.passes.indexOf(air)).toBe(4);

    airSeenDepth = null;
    airReadBufferDepth = null;
    const sceneDepthWithFog = composer.readBuffer.depthTexture;
    composer.render(0.016);
    expect(tap.texture).toBe(sceneDepthWithFog);
    expect(airReadBufferDepth).not.toBe(sceneDepthWithFog); // hexFog swapped buffers!
    expect(fog.uniforms.tDepth.value).toBe(sceneDepthWithFog);
    expect(airSeenDepth).toBe(sceneDepthWithFog);

    air.dispose();
    fog.dispose();
    composer.renderTarget1.depthTexture.dispose();
    composer.renderTarget2.depthTexture.dispose();
    composer.dispose();
    target.dispose();
  });
});
