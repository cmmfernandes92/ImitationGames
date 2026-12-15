import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { Pass } from "three/addons/postprocessing/Pass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { ScreenStage, StageCameraView } from "./screen-stage.ts";
import { AirPass, GradePass } from "./kit/air.ts";
import type { HexFogPass } from "./kit/hex-fog/pass.ts";
import { RaysPass } from "./kit/rays.ts";
import { SanitizePass } from "./kit/sanitize.ts";
import { DepthTap, FocusPass } from "./kit/focus.ts";
import { makeFocus, type FocusControl, type FocusDials } from "./kit/focus/focus.ts";
import { makeCameraRig, type CameraRig } from "./camera-rig.ts";
import { createArranger } from "./arrange.ts";
import { shootPortraits } from "./kit/portraits.ts";
import type { AnyEffect, Focus } from "../director/beat.ts";
import type { BakeEnvironmentOptions, CastSeat, Framing, Place, PlaceCamera, PlaceContext, PlaceFactory, PlacePost } from "./place.ts";

/**
 * The stage (glossary; ADR 24): the client's one renderer, camera and composer, and the place it is
 * showing. Places are built by prepare() (or, failing that, the first time they are shown) and kept
 * until the cast changes. It draws about a 1080p frame's worth of pixels whatever the window, and less
 * while the machine can't keep up.
 */
export interface Stage extends ScreenStage {
  /**
   * Builds every place of the cast and compiles its shaders, one place at a time, yielding between them,
   * so that showing a place later costs nothing. `progress(done, total)` after each. A new cast stops it.
   */
  prepare(progress?: (done: number, total: number) => void): Promise<void>;
  /** Where the camera is, which way it looks, and its lens (fov, aspect): only the stage moves it. */
  readonly view: StageCameraView;
}

/** The nearest and farthest the camera sees, unless a place says otherwise. */
const CLIP: readonly [number, number] = [0.05, 900];
/** The stream is 1080p: the places are tuned to draw about this many pixels a frame, whatever the window. */
const PIXEL_BUDGET = 1920 * 1080;
/** Never sharper than this, however small the window. */
const MAX_PIXEL_RATIO = 1.5;
/** Never softer than this share of the budget's resolution, however slow the machine. */
const MIN_SCALE = 0.6;
/** Adaptive resolution: frames this long (s) for this long (s) back the resolution off; this short for this long bring it back. */
const SLOW = { frame: 0.034, for: 1.5 } as const;
const FAST = { frame: 0.02, for: 8 } as const;
/** After a place is shown, its first frames are not counted: they carry one-off work (uploads, first draws of its shadows). */
const SETTLE = 2;
/** A frame longer than this (s) is a stall or a hidden tab, not the machine's pace: it isn't counted. */
const STALL = 0.25;

/** Composer index where a place's own passes begin: after the render and both depth taps. */
export const PLACE_PASS_START = 3;

/** Fixed passes of the stage's composer chain, in execution order. */
export interface StageBasePasses<P = Pass> {
  readonly render: P;
  readonly namedTap: P;
  readonly tap: P;
  readonly sanitize: P;
  readonly focus: P;
  readonly namedFocus: P;
  readonly bloom: P;
  readonly output: P;
  readonly grade: P;
}

/** A place's optional post-processing passes, in chain order (`[hexFog, air, rays]`). */
export interface PlacePasses<H = HexFogPass, A = AirPass, R = RaysPass> {
  readonly hexFog?: H;
  readonly air?: A;
  readonly rays?: R;
}

/** Returns the ordered composer pass list: render and both taps, then `[hexFog, air, rays]`, then the guard and finish. */
export function stagePassOrder<P>(base: StageBasePasses<P>, place: PlacePasses<P, P, P> = {}): readonly P[] {
  const head = [base.render, base.namedTap, base.tap];
  const tail = [base.sanitize, base.focus, base.namedFocus, base.bloom, base.output, base.grade];
  const own = [place.hexFog, place.air, place.rays].filter((pass): pass is P => pass !== undefined);
  return [...head, ...own, ...tail];
}

/** Removes the previous place's passes from `composer` and inserts the next place's passes starting at index 3. */
export function applyPlacePasses<P extends Pick<Pass, "setSize">>(
  composer: { removePass(pass: P): void; insertPass(pass: P, index: number): void },
  previous: PlacePasses<P, P, P>,
  next: PlacePasses<P, P, P>,
  width: number,
  height: number,
): void {
  for (const pass of [previous.hexFog, previous.air, previous.rays]) {
    if (pass) composer.removePass(pass);
  }
  let at = PLACE_PASS_START;
  for (const pass of [next.hexFog, next.air, next.rays]) {
    if (!pass) continue;
    pass.setSize(width, height);
    composer.insertPass(pass, at++);
  }
}

/** Delay (s) before a named focus begins closing in: `camera.movingFocusAfter` on a moving take, else once a plain glide has reached `camera.arrived`. */
export function namedFocusAfter(
  framing: Pick<Framing, "follow">,
  seconds: number,
  camera: Pick<PlaceCamera, "arrived" | "movingFocusAfter">,
): number {
  return framing.follow ? camera.movingFocusAfter : seconds * camera.arrived;
}

/** Seconds of camera move reported to the Director: 0 for a moving take (`Framing.follow`), else the glide's length. */
export function frameMoveSeconds(framing: Pick<Framing, "follow">, seconds: number): number {
  return framing.follow ? 0 : seconds;
}

/** Impact jolt displacement (m) at `distance` metres from the hit, using the place's `camera.jolt` style. */
export function impactStrength(distance: number, jolt: PlaceCamera["jolt"]): number {
  return jolt.strength * THREE.MathUtils.clamp(1 - distance / jolt.falloff, 0.15, 1);
}

/** Applies a place's camera and named-focus style to the rig and named focus controller on place entry. */
export function applyPlaceCamera(
  rig: Pick<CameraRig, "configure">,
  named: Pick<FocusControl, "configure">,
  camera: PlaceCamera,
): void {
  rig.configure(camera);
  named.configure(camera.namedFocus);
}

/** Bakes a scene through `pmrem`, passing cube camera `position` / `size` only when requested so default calls stay unchanged. */
export function bakeSceneEnvironment(
  pmrem: Pick<THREE.PMREMGenerator, "fromScene">,
  scene: THREE.Scene,
  { sigma = 0, near = 0.1, far = 1000, position, size }: Omit<BakeEnvironmentOptions, "replaces"> = {},
): THREE.WebGLRenderTarget {
  if (position === undefined && size === undefined) return pmrem.fromScene(scene, sigma, near, far);
  return pmrem.fromScene(scene, sigma, near, far, {
    ...(position !== undefined ? { position } : {}),
    ...(size !== undefined ? { size } : {}),
  });
}

export function createStage(container: HTMLElement, options: { readonly pixelRatio?: number } = {}): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  /** The sharpest the stage draws in this window: the screen's own ratio, held to the pixel budget. */
  const ceiling = () => {
    const width = container.clientWidth || window.innerWidth, height = container.clientHeight || window.innerHeight;
    return Math.min(window.devicePixelRatio, options.pixelRatio ?? MAX_PIXEL_RATIO, Math.sqrt(PIXEL_BUDGET / (width * height)));
  };
  /** 1: the ceiling; less while the machine can't keep up. */
  let scale = 1;
  /** The ratio the picture is drawn at: the ceiling times the scale. The canvas itself stays at the ceiling. */
  let pixelRatio = ceiling();
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // places are mostly still: shadows are drawn when a place asks
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  /** How many of the renderer's shaders are kept so far. */
  let kept = 0;
  /**
   * Keeps every shader made so far for as long as the stage lives. Three drops a shader with the last material that uses
   * it, so a thing that comes and goes (a trail, a parachute) would have its shaders compiled again, and the picture
   * held up, each time it comes back. It also looks up each one's inputs, which three leaves to its first use, when the
   * picture would wait for the GPU to answer.
   */
  function keepShaders(): void {
    const shaders = renderer.info.programs ?? [];
    for (; kept < shaders.length; kept++) {
      const shader = shaders[kept]!;
      shader.usedTimes++;
      shader.getUniforms();
      shader.getAttributes();
    }
  }

  const camera = new THREE.PerspectiveCamera(40, 1, ...CLIP);
  const rig = makeCameraRig(camera, renderer.domElement);
  const empty = new THREE.Scene();
  empty.background = new THREE.Color(0x000000);

  // scene (+ depth) → the place's hex fog, air and shafts of light, if it has any → the guard → focus, when asked → bloom → tone mapping → the place's grade, if it has one
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(empty, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 0.9);
  const grade = new GradePass();
  grade.enabled = false;
  const tap = new DepthTap();
  const focusPass = new FocusPass(camera, tap);
  // a focus on named subjects (seats, or what the place names): two at most, with dials; `true` keeps the one above
  const named = makeFocus(camera);
  for (const pass of stagePassOrder<Pass>({
    render: renderPass,
    namedTap: named.tap,
    tap,
    sanitize: new SanitizePass(),
    focus: focusPass,
    namedFocus: named.pass,
    bloom,
    output: new OutputPass(),
    grade,
  })) {
    composer.addPass(pass);
  }
  /**
   * Each place's own passes (their shaders and targets are built for that place), made when the place is
   * first shown: its hex fog, its air, then its shafts of light, between the depth taps and the guard.
   */
  const extras = new Map<Place, PlacePasses>();
  let activePasses: PlacePasses = {};
  let size = { width: 1, height: 1 };
  const arranger = createArranger({
    renderer,
    readBuffer: () => composer.readBuffer,
    defaultClip: CLIP,
    keepShaders,
  });

  /** Puts the place's own passes in the chain, and takes the last place's out. */
  function dress(place: Place): void {
    let made = extras.get(place);
    if (!made) {
      const { hexFog: hexFogSpec, air: airSpec, rays: raysSpec } = place.post;
      made = {
        ...(hexFogSpec && { hexFog: hexFogSpec.pass(camera, tap) }),
        ...(airSpec && { air: new AirPass(camera, tap, { ...airSpec, glows: airSpec.glows.length }) }),
        ...(raysSpec && { rays: new RaysPass(place.scene, camera, raysSpec) }),
      };
      extras.set(place, made);
    }
    applyPlacePasses(composer, activePasses, made, size.width * pixelRatio, size.height * pixelRatio);
    activePasses = made;
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environments = new Map<THREE.Texture, THREE.WebGLRenderTarget>();
  const ctx: PlaceContext = {
    bakeEnvironment(scene, options = {}) {
      if (options.replaces) {
        environments.get(options.replaces)?.dispose();
        environments.delete(options.replaces);
      }
      const baked = bakeSceneEnvironment(pmrem, scene, options);
      environments.set(baked.texture, baked);
      return baked.texture;
    },
    invalidateShadows() {
      renderer.shadowMap.needsUpdate = true;
    },
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    impact(point) {
      if (!current) return;
      jolt.t = 0;
      jolt.strength = impactStrength(camera.position.distanceTo(point), current.camera.jolt);
    },
  };
  /**
   * Focus: the picture closes in on the subject of the last shot (its framing's target). `on` is where
   * it is heading; `amount` eases there, and the pass is off whenever it is all the way out.
   */
  const focus = { on: false, amount: 0, subject: new THREE.Vector3(), seen: new THREE.Vector3(), from: 0 };
  /** A named focus asked for, set once the shot's move is known (it waits for the camera to arrive). */
  let namedAsked: { readonly points: readonly THREE.Vector3[]; readonly dials: FocusDials } | null = null;
  /** A thud: the camera jolts when something heavy lands, and is back where it was within half a second. */
  const jolt = { t: 1, strength: 0, offset: new THREE.Vector3() };

  let factories: Readonly<Record<string, PlaceFactory<AnyEffect>>> = {};
  /** Counts casts: a prepare() of an earlier cast stops. */
  let casting = 0;
  let seats: readonly CastSeat[] = [];
  const built = new Map<string, Place<AnyEffect>>();
  let currentId: string | undefined;
  let current: Place<AnyEffect> | undefined;
  const listeners: ((dt: number) => void)[] = [];
  /** True while places are being built: frames are long then, and say nothing about the machine. */
  let preparing = false;
  let lost = false;
  let disposed = false;

  const onContextLost = (event: Event): void => {
    if (disposed) return;
    event.preventDefault();
    lost = true;
    console.error("WebGL context lost (shared stage):", event);
    container.dispatchEvent(new CustomEvent("stage-context-lost", { detail: event }));
  };
  const onContextRestored = (event: Event): void => {
    if (disposed) return;
    console.warn("WebGL context restored (shared stage): keeping reload card; full rebuild not implemented.", event);
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

  function placeFor(id: string): Place {
    const factory = factories[id];
    if (!factory) throw new Error(`no place called "${id}"`);
    let place = built.get(id);
    if (!place) {
      place = factory(ctx, seats);
      built.set(id, place);
    }
    return place;
  }

  /** The window has changed: the canvas takes its new size, and the picture with it. */
  function resize(): void {
    const width = container.clientWidth || window.innerWidth, height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    size = { width, height };
    renderer.setPixelRatio(ceiling());
    renderer.setSize(width, height);
    rescale();
  }
  /**
   * Draws the picture at the ceiling times the scale. Only the composer's own targets change size: the
   * last pass stretches the picture over the canvas, which keeps its size. (A canvas that changes its
   * resolution is shown by the browser as a black rectangle for a frame, so the adaptive resolution
   * must never touch it.)
   */
  function rescale(): void {
    pixelRatio = ceiling() * scale;
    composer.setPixelRatio(pixelRatio);
    composer.setSize(size.width, size.height); // and every pass in the chain with it, the place's own included
  }
  resize();
  window.addEventListener("resize", resize);

  function drop(): void {
    for (const place of built.values()) place.dispose();
    built.clear();
    for (const baked of environments.values()) baked.dispose();
    environments.clear();
    applyPlacePasses(composer, activePasses, {}, size.width * pixelRatio, size.height * pixelRatio);
    activePasses = {};
    for (const made of extras.values()) {
      made.hexFog?.dispose();
      made.air?.dispose();
      made.rays?.dispose();
    }
    extras.clear();
    grade.enabled = false;
    focus.on = false;
    focus.amount = 0;
    named.clear();
    namedAsked = null;
    current = undefined;
    currentId = undefined;
    renderPass.scene = empty;
  }

  let last = performance.now(), time = 0;
  /** The Director's pace: places' own motion follows it. */
  let speed = 1;
  let frameMs = 16, slow = 0, fast = 0, settling = 0;
  /**
   * Adaptive resolution: back off when frames run long, recover slowly when they are short again. Every
   * step reallocates the render targets, which is a hitch of its own, so steps are rare: a second and a
   * half of long frames to step down, eight seconds of short ones to step back up.
   */
  function pace(dt: number): void {
    frameMs += (dt * 1000 - frameMs) * 0.05;
    if (settling > 0) {
      settling -= dt;
      slow = fast = 0;
      return;
    }
    if (dt > SLOW.frame) {
      slow += dt;
      fast = 0;
    } else if (dt < FAST.frame) {
      fast += dt;
      slow = 0;
    }
    if (slow > SLOW.for && scale > MIN_SCALE) {
      scale = Math.max(MIN_SCALE, scale * 0.85);
      slow = 0;
      rescale();
    } else if (fast > FAST.for && scale < 1) {
      scale = Math.min(1, scale * 1.12);
      fast = 0;
      rescale();
    }
  }
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    const dt = Math.min(raw, 0.1);
    last = now;
    time += dt;
    if (!preparing && raw < STALL) pace(raw);
    for (const listener of listeners) listener(dt);
    if (lost) return;
    rig.update(dt * speed);
    current?.update({ dt: dt * speed, time, camera, height: size.height });
    // a place may carry the camera itself
    const own = current?.direct?.();
    if (own) {
      camera.position.copy(own.position);
      camera.lookAt(own.target);
      if (Math.abs(camera.fov - own.fov) > 1e-3) {
        camera.fov = own.fov;
        camera.updateProjectionMatrix();
      }
    }
    // the place keeps its lights' glow up to date; the air pass draws what it is told
    const glows = current?.post.air?.glows;
    const air = activePasses.air;
    if (air && glows) {
      air.glows.forEach((glow, i) => {
        const from = glows[i];
        if (!from) return;
        glow.pos.copy(from.pos);
        glow.color.copy(from.color);
        glow.radius = from.radius;
      });
    }
    // the finish follows the place, which may be changing it (cheap, and it follows a turn to its last frame)
    if (current) {
      finish(current.post);
      // it waits for the camera to arrive: nothing closes in while the camera is still travelling
      const { focusIn, focusOut, subjectRadius } = current.camera;
      const goal = focus.on && time >= focus.from ? 1 : 0;
      focus.amount += (goal - focus.amount) * (1 - Math.exp((-dt / (focus.on ? focusIn : focusOut)) * 3));
      if (!focus.on && focus.amount < 0.002) focus.amount = 0;
      focusPass.enabled = focus.amount > 0;
      if (focusPass.enabled) {
        focusPass.amount = focus.amount;
        camera.updateMatrixWorld();
        const depth = Math.max(0.1, -focus.seen.copy(focus.subject).applyMatrix4(camera.matrixWorldInverse).z);
        focusPass.focus = depth;
        // where the subject is on screen, and how big: the blur grows outward from there
        focus.seen.copy(focus.subject).project(camera);
        focusPass.center.set(focus.seen.x * 0.5 + 0.5, focus.seen.y * 0.5 + 0.5);
        focusPass.radius = (subjectRadius / depth / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 0.5;
      }
    }
    if (namedAsked) {
      named.set(namedAsked.points, namedAsked.dials);
      namedAsked = null;
    }
    named.update(dt);
    jolt.t = Math.min(jolt.t + dt, 1);
    const kick = jolt.t < 0.5 ? jolt.strength * Math.exp(-jolt.t / 0.09) : 0;
    jolt.offset.set(Math.sin(jolt.t * 71) * 0.4, -Math.abs(Math.cos(jolt.t * 53)), Math.sin(jolt.t * 89) * 0.3).multiplyScalar(kick);
    camera.position.add(jolt.offset);
    // a frame draws the scene several times (its reflections, the passes that need it), and nothing in it moves in between:
    // where everything stands is worked out once, not again by three for each draw
    const { scene } = renderPass;
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    composer.render(dt);
    keepShaders();
    scene.matrixWorldAutoUpdate = true;
    camera.position.sub(jolt.offset);
  });

  /**
   * Lets a place draw itself once in each state it asks for (Place.warm), through the composer with its own passes,
   * then puts the chain back as it was.
   */
  async function warm(place: Place<AnyEffect>): Promise<void> {
    renderPass.scene = place.scene;
    dress(place);
    finish(place.post);
    try {
      await place.warm?.(async ({ position, target } = place.home) => {
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(composer.readBuffer);
        const compiled = renderer.compileAsync(place.scene, camera);
        renderer.setRenderTarget(was);
        await compiled;
        keepShaders();
        // only now: while that waited, the stage's own frames may have moved the camera
        camera.position.copy(position);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        // with its shadows, and with the passes that are off until a focus is asked for
        renderer.shadowMap.needsUpdate = true;
        focusPass.enabled = named.pass.enabled = true;
        composer.render(0.016);
        focusPass.enabled = named.pass.enabled = false;
        keepShaders();
      });
    } finally {
      renderPass.scene = current?.scene ?? empty;
      if (current) {
        dress(current);
        finish(current.post);
      } else {
        applyPlacePasses(composer, activePasses, {}, size.width * pixelRatio, size.height * pixelRatio);
        activePasses = {};
      }
    }
  }

  function finish(post: PlacePost): void {
    renderer.toneMappingExposure = post.exposure;
    bloom.strength = post.bloom.strength;
    bloom.radius = post.bloom.radius;
    bloom.threshold = post.bloom.threshold;
    grade.enabled = post.grade !== undefined;
    if (post.grade) grade.set(post.grade);
  }

  return {
    get place() {
      return currentId;
    },
    get ambience() {
      return current?.ambience;
    },
    cast(places, cast) {
      casting++;
      arranger.cancel();
      drop();
      factories = places;
      seats = cast;
    },
    get speed() {
      return speed;
    },
    set speed(value: number) {
      speed = value;
    },
    get frameMs() {
      return frameMs;
    },
    get pixelRatio() {
      return pixelRatio;
    },
    get view(): StageCameraView {
      const p = camera.position;
      const d = camera.getWorldDirection(new THREE.Vector3());
      return {
        position: { x: p.x, y: p.y, z: p.z },
        direction: { x: d.x, y: d.y, z: d.z },
        fov: camera.fov,
        aspect: camera.aspect,
      };
    },
    async prepare(progress) {
      const ids = Object.keys(factories);
      const mine = casting;
      const yieldFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      preparing = true;
      try {
        for (const [i, id] of ids.entries()) {
          await yieldFrame();
          if (mine !== casting) return; // the cast has changed: these places are no longer wanted
          const place = placeFor(id);
          // compile its shaders now, off the critical path where the driver allows, rather than on its first frame
          camera.fov = place.home.fov;
          [camera.near, camera.far] = place.home.clip ?? CLIP;
          camera.updateProjectionMatrix();
          camera.position.copy(place.home.position);
          camera.lookAt(place.home.target);
          // for the target the scene is drawn into (the composer's), not the screen: three makes other shaders
          // for a render target, and the screen's would never be used
          const was = renderer.getRenderTarget();
          renderer.setRenderTarget(composer.readBuffer);
          const compiled = renderer.compileAsync(place.scene, camera);
          renderer.setRenderTarget(was);
          await compiled;
          if (mine !== casting) return;
          keepShaders();
          // and send its textures to the GPU now, not on its first frames
          const seen = new Set<THREE.Texture>();
          place.scene.traverse((o) => {
            const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
            for (const m of material ? [material].flat() : []) {
              const uniforms = (m as THREE.ShaderMaterial).uniforms ?? {};
              const values = [...Object.values(m), ...Object.values(uniforms).map((u) => (u as THREE.IUniform | undefined)?.value)];
              // a render target's texture is already on the GPU
              for (const v of values) if (v instanceof THREE.Texture && !v.isRenderTargetTexture) seen.add(v);
            }
          });
          for (const texture of seen) renderer.initTexture(texture);
          if (place.warm) await warm(place);
          if (mine !== casting) return;
          progress?.(i + 1, ids.length);
        }
      } finally {
        preparing = false;
        slow = fast = 0;
      }
    },
    arrange(id, effects) {
      arranger.cancel();
      const place = placeFor(id);
      arranger.arrange(place, effects, { time, width: size.width, height: size.height });
    },
    get arranged() {
      return arranger.arranged;
    },
    show(id) {
      const place = placeFor(id);
      current = place;
      currentId = id;
      renderPass.scene = place.scene;
      camera.fov = place.home.fov;
      [camera.near, camera.far] = place.home.clip ?? CLIP;
      camera.updateProjectionMatrix();
      finish(place.post);
      dress(place);
      applyPlaceCamera(rig, named, place.camera);
      rig.cut(place.home);
      rig.update(0);
      // settle the place before anything asks it for a shot: its orbs are where they float, not where they were built
      place.update({ dt: 0, time, camera, height: size.height });
      renderer.shadowMap.needsUpdate = true;
      settling = SETTLE;
    },
    frame(shot, beat) {
      if (!current) return 0;
      const framing = current.frame(shot, { seconds: beat?.seconds ?? 0, camera });
      if (!framing) return 0;
      focus.subject.copy(framing.target);
      const seconds = rig.go(framing);
      // focus, if asked for, starts once the move is all but done
      focus.from = time + seconds * current.camera.arrived;
      if (namedAsked) {
        named.set(namedAsked.points, { ...namedAsked.dials, after: namedFocusAfter(framing, seconds, current.camera) });
        namedAsked = null;
      }
      return frameMoveSeconds(framing, seconds);
    },
    focus(asked: Focus) {
      focus.on = asked === true;
      if (typeof asked !== "object") {
        named.set(null);
        namedAsked = null;
        return;
      }
      const points = current?.focusOn?.(asked) ?? [focus.subject];
      namedAsked = { points, dials: asked.blur === undefined ? {} : { blur: asked.blur } };
    },
    play(effect) {
      return current?.play(effect) ?? 0;
    },
    set(effects) {
      current?.set(effects);
    },
    portraits(cast) {
      const sitters = Object.fromEntries(cast.map(({ seat, look }) => [seat.seatId, { stone: look.stone, eyes: look.eyes }]));
      return shootPortraits(renderer, sitters, { environment: current?.scene.environment ?? null });
    },
    onFrame(listener) {
      listeners.push(listener);
    },
    dispose() {
      disposed = true;
      arranger.cancel();
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      drop();
      rig.dispose();
      pmrem.dispose();
      composer.dispose();
      focusPass.dispose();
      named.dispose();
      target.dispose();
      // Let go of the WebGL context at once, so a switch of stage never holds two (ADR 29).
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
