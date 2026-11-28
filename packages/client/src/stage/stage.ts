import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { DirectorStage } from "../director/director.ts";
import { AirPass, GradePass } from "./kit/air.ts";
import { RaysPass } from "./kit/rays.ts";
import { SanitizePass } from "./kit/sanitize.ts";
import { DepthTap, FocusPass } from "./kit/focus.ts";
import { makeCameraRig } from "./camera-rig.ts";
import type { Ambience, CastSeat, Place, PlaceContext, PlaceFactory, PlacePost } from "./place.ts";

/**
 * The stage (glossary; ADR 24): the client's one renderer, camera and composer, and the place it is
 * showing. Places are built by prepare() (or, failing that, the first time they are shown) and kept
 * until the cast changes. It draws about a 1080p frame's worth of pixels whatever the window, and less
 * while the machine can't keep up.
 */
export interface Stage extends DirectorStage {
  /** The places this episode's module offers, and the seats to cast in them. Drops any places already built. */
  cast(places: Readonly<Record<string, PlaceFactory>>, seats: readonly CastSeat[]): void;
  /** What the place being shown wants heard, if anything. */
  readonly ambience: Ambience | undefined;
  /** Called once a frame, before the place is drawn, with the seconds since the last frame. */
  onFrame(listener: (dt: number) => void): void;
  /**
   * Builds every place of the cast and compiles its shaders, one place at a time, yielding between them,
   * so that showing a place later costs nothing. `progress(done, total)` after each.
   */
  prepare(progress?: (done: number, total: number) => void): Promise<void>;
  /** How long a frame takes, in milliseconds, smoothed over the last second or so. */
  readonly frameMs: number;
  /** The pixel ratio the stage draws at just now (it backs off when frames run long). */
  readonly pixelRatio: number;
  /** Where the camera is and which way it looks, to read: only the stage moves it. For development. */
  readonly view: { readonly position: THREE.Vector3; readonly direction: THREE.Vector3 };
  dispose(): void;
}

/** The nearest and farthest the camera sees, unless a place says otherwise. */
const CLIP: readonly [number, number] = [0.05, 900];
/** How far the camera jolts, in metres, when something heavy lands right beside it. */
const JOLT = 0.07;
/** The stream is 1080p: the places are tuned to draw about this many pixels a frame, whatever the window. */
const PIXEL_BUDGET = 1920 * 1080;
/** Never sharper than this, however small the window. */
const MAX_PIXEL_RATIO = 1.5;
/** Never softer than this share of the budget's resolution, however slow the machine. */
const MIN_SCALE = 0.6;
/** Adaptive resolution: frames this long (s) for this long (s) back the resolution off; this short for this long bring it back. */
const SLOW = { frame: 0.034, for: 1.5 } as const;
const FAST = { frame: 0.02, for: 8 } as const;
/** The rough size of a subject in focus (an orb), in metres: the blur starts just outside it. */
const SUBJECT_RADIUS = 0.65;
/** Focus waits until the camera's move is this far along (share of its time). */
const ARRIVED = 0.9;
/** Focus fades in over about this long (s), and back out faster. */
const FOCUS_IN = 0.9;
const FOCUS_OUT = 0.45;
/** After a place is shown, its first frames are not counted: they carry one-off work (uploads, first draws of its shadows). */
const SETTLE = 2;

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

  const camera = new THREE.PerspectiveCamera(40, 1, ...CLIP);
  const rig = makeCameraRig(camera, renderer.domElement);
  const empty = new THREE.Scene();
  empty.background = new THREE.Color(0x000000);

  // scene (+ depth) → the place's air and shafts of light, if it has any → the guard → focus, when asked → bloom → tone mapping → the place's grade, if it has one
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(empty, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 0.9);
  const grade = new GradePass();
  grade.enabled = false;
  const tap = new DepthTap();
  const focusPass = new FocusPass(camera, tap);
  composer.addPass(renderPass);
  composer.addPass(tap); // remembers this frame's depth, for the focus
  composer.addPass(new SanitizePass()); // a place's own passes go in before it (see dress): nothing reaches the bloom unguarded
  composer.addPass(focusPass);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(grade);
  /**
   * Each place's own passes (their shaders and targets are built for that place), made when the place is
   * first shown: its air, then its shafts of light, between the render and the bloom.
   */
  const extras = new Map<Place, { readonly air?: AirPass; readonly rays?: RaysPass }>();
  let air: AirPass | undefined;
  let rays: RaysPass | undefined;
  let size = { width: 1, height: 1 };

  /** Puts the place's own passes in the chain, and takes the last place's out. */
  function dress(place: Place): void {
    for (const pass of [air, rays]) if (pass) composer.removePass(pass);
    let made = extras.get(place);
    if (!made) {
      const { air: airSpec, rays: raysSpec } = place.post;
      made = {
        ...(airSpec && { air: new AirPass(camera, { ...airSpec, glows: airSpec.glows.length }) }),
        ...(raysSpec && { rays: new RaysPass(place.scene, camera, raysSpec) }),
      };
      extras.set(place, made);
    }
    ({ air, rays } = made);
    let at = 2; // after the render and the depth tap
    for (const pass of [air, rays]) {
      if (!pass) continue;
      pass.setSize(size.width * pixelRatio, size.height * pixelRatio);
      composer.insertPass(pass, at++);
    }
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environments = new Map<THREE.Texture, THREE.WebGLRenderTarget>();
  const ctx: PlaceContext = {
    bakeEnvironment(scene, { sigma = 0, near = 0.1, far = 1000, replaces } = {}) {
      if (replaces) {
        environments.get(replaces)?.dispose();
        environments.delete(replaces);
      }
      const baked = pmrem.fromScene(scene, sigma, near, far);
      environments.set(baked.texture, baked);
      return baked.texture;
    },
    invalidateShadows() {
      renderer.shadowMap.needsUpdate = true;
    },
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    impact(point) {
      jolt.t = 0;
      jolt.strength = JOLT * THREE.MathUtils.clamp(1 - camera.position.distanceTo(point) / 30, 0.15, 1);
    },
  };
  /**
   * Focus: the picture closes in on the subject of the last shot (its framing's target). `on` is where
   * it is heading; `amount` eases there, and the pass is off whenever it is all the way out.
   */
  const focus = { on: false, amount: 0, subject: new THREE.Vector3(), seen: new THREE.Vector3(), from: 0 };
  /** A thud: the camera jolts when something heavy lands, and is back where it was within half a second. */
  const jolt = { t: 1, strength: 0, offset: new THREE.Vector3() };

  let factories: Readonly<Record<string, PlaceFactory>> = {};
  let seats: readonly CastSeat[] = [];
  const built = new Map<string, Place>();
  let currentId: string | undefined;
  let current: Place | undefined;
  const listeners: ((dt: number) => void)[] = [];
  /** True while places are being built: frames are long then, and say nothing about the machine. */
  let preparing = false;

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
    for (const pass of [air, rays]) if (pass) composer.removePass(pass);
    air = rays = undefined;
    for (const made of extras.values()) {
      made.air?.dispose();
      made.rays?.dispose();
    }
    extras.clear();
    grade.enabled = false;
    focus.on = false;
    focus.amount = 0;
    current = undefined;
    currentId = undefined;
    renderPass.scene = empty;
  }

  let last = performance.now(), time = 0;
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
    if (!preparing) pace(raw);
    for (const listener of listeners) listener(dt);
    rig.update(dt);
    current?.update({ dt, time, camera });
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
    if (current) finish(current.post);
    // it waits for the camera to arrive: nothing closes in while the camera is still travelling
    const goal = focus.on && time >= focus.from ? 1 : 0;
    focus.amount += (goal - focus.amount) * (1 - Math.exp(-dt / (focus.on ? FOCUS_IN : FOCUS_OUT) * 3));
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
      focusPass.radius = (SUBJECT_RADIUS / depth / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 0.5;
    }
    jolt.t = Math.min(jolt.t + dt, 1);
    const kick = jolt.t < 0.5 ? jolt.strength * Math.exp(-jolt.t / 0.09) : 0;
    jolt.offset.set(Math.sin(jolt.t * 71) * 0.4, -Math.abs(Math.cos(jolt.t * 53)), Math.sin(jolt.t * 89) * 0.3).multiplyScalar(kick);
    camera.position.add(jolt.offset);
    composer.render(dt);
    camera.position.sub(jolt.offset);
  });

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
      drop();
      factories = places;
      seats = cast;
    },
    get frameMs() {
      return frameMs;
    },
    get pixelRatio() {
      return pixelRatio;
    },
    get view() {
      return { position: camera.position.clone(), direction: camera.getWorldDirection(new THREE.Vector3()) };
    },
    async prepare(progress) {
      const ids = Object.keys(factories);
      const yieldFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      preparing = true;
      try {
        for (const [i, id] of ids.entries()) {
          await yieldFrame();
          const place = placeFor(id);
          // compile its shaders now, off the critical path where the driver allows, rather than on its first frame
          camera.fov = place.home.fov;
          [camera.near, camera.far] = place.home.clip ?? CLIP;
          camera.updateProjectionMatrix();
          camera.position.copy(place.home.position);
          camera.lookAt(place.home.target);
          await renderer.compileAsync(place.scene, camera);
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
          progress?.(i + 1, ids.length);
        }
      } finally {
        preparing = false;
        slow = fast = 0;
      }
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
      rig.cut(place.home);
      rig.update(0);
      // settle the place before anything asks it for a shot: its orbs are where they float, not where they were built
      place.update({ dt: 0, time, camera });
      renderer.shadowMap.needsUpdate = true;
      settling = SETTLE;
    },
    frame(shot) {
      const framing = current?.frame(shot);
      if (!framing) return 0;
      focus.subject.copy(framing.target);
      const seconds = rig.go(framing);
      // focus, if asked for, starts once the move is all but done
      focus.from = time + seconds * ARRIVED;
      return seconds;
    },
    focus(on) {
      focus.on = on;
    },
    play(effect) {
      return current?.play(effect) ?? 0;
    },
    onFrame(listener) {
      listeners.push(listener);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener("resize", resize);
      drop();
      rig.dispose();
      pmrem.dispose();
      composer.dispose();
      focusPass.dispose();
      target.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
