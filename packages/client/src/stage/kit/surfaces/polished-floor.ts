import * as THREE from "three";
import { honedStone, type HonedMaps, type HonedOptions } from "../textures.ts";
import { patchPolishedFloorShader } from "./polished-floor-shader.ts";

/**
 * Honed stone floor with per-slab texture variation, anti-aliased joints, brass inlay lines (square grid or
 * concentric rings), and self-contained depth-aware planar reflections drawn in `onBeforeRender`.
 */

export type FloorPoint = readonly [number, number];

export interface FloorRingBand {
  /** Outer radius of this band from `origin` (metres). */
  readonly to: number;
  /** Number of radial slabs in the ring (0: single continuous disc/ring). */
  readonly count?: number;
  /** Rotational offset of the radial joints, in whole turns. */
  readonly turn?: number;
  /** Tone multiplier for the stone in this band. */
  readonly shade?: number;
  /** Lets brass into the outer joint of this band. */
  readonly brass?: boolean;
  /** Multiplier on the soft reflection haze lobe. */
  readonly haze?: number;
}

export interface FloorBrassOptions {
  readonly width?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly roughness?: number;
  /** Joint line indices along x (up to 8). */
  readonly x?: readonly number[];
  /** Joint line indices along z (up to 8). */
  readonly z?: readonly number[];
  /** Repeat period `[nx, nz]` (0 = off). */
  readonly every?: readonly [number, number];
  /** Starting phase `[px, pz]` for `every`. */
  readonly phase?: readonly [number, number];
}

export interface PolishedFloorOptions {
  /** Floor `[width, depth]` in metres when `outline` is omitted. */
  readonly size?: readonly [number, number];
  /** Polygon outline `[[x, z], …]` about `centre`. */
  readonly outline?: readonly FloorPoint[] | null;
  /** Cutout polygons `[[[x, z], …], …]` about `centre`. */
  readonly holes?: readonly (readonly FloorPoint[])[] | null;
  /** Concentric ring slab layout about `origin` instead of a square grid. */
  readonly rings?: { readonly bands: readonly FloorRingBand[] } | null;
  /** Shared `honedStone()` maps; when supplied, the caller owns their disposal. */
  readonly textures?: HonedMaps | null;
  readonly centre?: readonly [number, number];
  readonly y?: number;
  readonly seed?: number;
  /** Slab side length in metres. */
  readonly tile?: number;
  readonly origin?: readonly [number, number];
  readonly joint?: number;
  readonly jointDark?: number;
  readonly thin?: number;
  readonly bevel?: number;
  readonly tint?: readonly [number, number, number];
  readonly stone?: HonedOptions;
  /** Metres per repeat of the stone texture. */
  readonly texture?: number;
  readonly vary?: number;
  readonly roughness?: number;
  readonly relief?: number;
  readonly brass?: FloorBrassOptions;
  readonly ambient?: { readonly color?: THREE.ColorRepresentation; readonly gain?: number };
  readonly env?: { readonly diffuse?: number; readonly specular?: number };
  /** Mirror reflection strength (0..1; 0 skips the mirror render pass). */
  readonly polish?: number;
  readonly colour?: number;
  readonly f0?: number;
  readonly blur?: number;
  readonly stretch?: number;
  readonly taps?: number;
  readonly haze?: number;
  readonly sheen?: number;
  readonly fade?: number;
  readonly ripple?: number;
  readonly tilt?: number;
  readonly clamp?: number;
  readonly scale?: number;
  readonly samples?: number;
}

export interface PolishedFloor {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly target: THREE.WebGLRenderTarget;
  /** Exclude objects from the floor's mirror pass. */
  leaveOut(...objects: THREE.Object3D[]): void;
  dispose(): void;
}

/** Default settings for a polished honed-stone floor. */
export const FLOOR_DEFAULTS = {
  size: [20, 30] as readonly [number, number],
  outline: null as readonly FloorPoint[] | null,
  holes: null as readonly (readonly FloorPoint[])[] | null,
  rings: null as { readonly bands: readonly FloorRingBand[] } | null,
  textures: null as HonedMaps | null,
  centre: [0, 0] as readonly [number, number],
  y: 0,
  seed: 23,
  tile: 1.2,
  origin: [0, 0] as readonly [number, number],
  joint: 0.003,
  jointDark: 0.85,
  thin: 0.45,
  bevel: 0.004,
  tint: [56, 55, 57] as readonly [number, number, number],
  stone: {} as HonedOptions,
  texture: 1.6,
  vary: 0.09,
  roughness: 0.42,
  relief: 0.2,
  brass: { width: 0.012, color: "#b88a44", roughness: 0.3, x: [] as readonly number[], z: [] as readonly number[], every: [0, 0] as readonly [number, number], phase: [0, 0] as readonly [number, number] },
  ambient: { color: "#f3f0ec", gain: 0.6 },
  env: { diffuse: 1, specular: 1 },
  polish: 1,
  colour: 1,
  f0: 0.06,
  blur: 0.1,
  stretch: 8,
  taps: 9,
  haze: 0.3,
  sheen: 2.5,
  fade: 0,
  ripple: 0.0015,
  tilt: 0.0006,
  clamp: 24,
  scale: 0.6,
  samples: 4,
};

const BRASS_LINES = 8;
let mirroring = false;

/** Builds a honed stone floor with per-slab variation, joints, brass inlays and real planar reflections. */
export function makePolishedFloor(options: PolishedFloorOptions = {}): PolishedFloor {
  const O = {
    ...FLOOR_DEFAULTS,
    ...options,
    brass: { ...FLOOR_DEFAULTS.brass, ...options.brass },
    ambient: { ...FLOOR_DEFAULTS.ambient, ...options.ambient },
    env: { ...FLOOR_DEFAULTS.env, ...options.env },
  };
  const tex = O.textures ?? honedStone({ tint: O.tint, seed: O.seed, ...O.stone });
  for (const t of Object.values(tex)) t.anisotropy = 8;
  const bands = O.rings?.bands ?? null;

  const target = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    samples: O.samples,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthTexture: new THREE.DepthTexture(2, 2),
  });
  const lines = (list: readonly number[]): Float32Array => Float32Array.from({ length: BRASS_LINES }, (_, i) => list[i] ?? 1e6);
  const mirrorMatrix = new THREE.Matrix4();
  const mirrorUnproject = new THREE.Matrix4();
  const mirrorSize = new THREE.Vector2(2, 2);
  const uniforms: Record<string, THREE.IUniform> = {
    tMirror: { value: target.texture },
    tMirrorDepth: { value: target.depthTexture },
    uMirrorMatrix: { value: mirrorMatrix },
    uMirrorUnproject: { value: mirrorUnproject },
    uMirrorSize: { value: mirrorSize },
    uFocal: { value: 1 },
    tStone: { value: tex.map },
    tStoneRough: { value: tex.rough },
    tStoneNormal: { value: tex.normal },
    uTile: { value: O.tile },
    uOrigin: { value: new THREE.Vector2(O.origin[0], O.origin[1]) },
    uTexture: { value: O.texture },
    uJoint: { value: O.joint },
    uJointDark: { value: O.jointDark },
    uThin: { value: O.thin },
    uBevel: { value: O.bevel },
    uVary: { value: O.vary },
    uRelief: { value: O.relief },
    uBrassWidth: { value: O.brass.width },
    uBrassColor: { value: new THREE.Color(O.brass.color) },
    uBrassRough: { value: O.brass.roughness },
    uBrassX: { value: lines(O.brass.x) },
    uBrassZ: { value: lines(O.brass.z) },
    uBrassEvery: { value: new THREE.Vector2(O.brass.every[0], O.brass.every[1]) },
    uBrassPhase: { value: new THREE.Vector2(O.brass.phase[0], O.brass.phase[1]) },
    uAmbient: { value: new THREE.Color(O.ambient.color).multiplyScalar(O.ambient.gain) },
    uEnv: { value: new THREE.Vector2(O.env.diffuse, O.env.specular) },
    uPolish: { value: O.polish },
    uColour: { value: O.colour },
    uF0: { value: O.f0 },
    uBlur: { value: O.blur },
    uStretch: { value: O.stretch },
    uHaze: { value: O.haze },
    uSheen: { value: O.sheen },
    uFade: { value: O.fade },
    uRipple: { value: O.ripple },
    uTilt: { value: O.tilt },
    uClamp: { value: O.clamp },
    ...(bands && {
      uRingTo: { value: Float32Array.from(bands, (b) => b.to) },
      uRingCount: { value: Float32Array.from(bands, (b) => b.count ?? 0) },
      uRingTurn: { value: Float32Array.from(bands, (b) => b.turn ?? 0) },
      uRingShade: { value: Float32Array.from(bands, (b) => b.shade ?? 1) },
      uRingBrass: { value: Float32Array.from(bands, (b) => (b.brass ? 1 : 0)) },
      uRingHaze: { value: Float32Array.from(bands, (b) => b.haze ?? 1) },
    }),
  };

  const material = new THREE.MeshStandardMaterial({ name: "polished-floor", roughness: O.roughness, metalness: 0 });
  material.userData.uniforms = uniforms;
  const floorTaps = Math.max(1, Math.round(O.taps));
  material.defines = { ...material.defines, FLOOR_TAPS: floorTaps, FLOOR_BRASS: BRASS_LINES, ...(bands && { FLOOR_RINGS: bands.length }) };
  material.customProgramCacheKey = () => `polished-floor:${floorTaps}:${bands ? bands.length : "grid"}`;
  material.onBeforeCompile = (shader) => patchPolishedFloorShader(shader, uniforms);

  const path = (points: readonly FloorPoint[]): THREE.Vector2[] => points.map(([x, z]) => new THREE.Vector2(x, -z));
  let geometry: THREE.BufferGeometry;
  if (O.outline || O.holes) {
    const [hx, hz] = [O.size[0] / 2, O.size[1] / 2];
    const shape = new THREE.Shape(path(O.outline ?? [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]));
    for (const hole of O.holes ?? []) shape.holes.push(new THREE.Path(path(hole)));
    geometry = new THREE.ShapeGeometry(shape);
  } else geometry = new THREE.PlaneGeometry(O.size[0], O.size[1]);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "polished-floor";
  mesh.position.set(O.centre[0], O.y, O.centre[1]);
  mesh.receiveShadow = true;

  // Planar reflection camera positioned below the floor plane.
  const eye = new THREE.PerspectiveCamera();
  const UP = new THREE.Vector3(0, 1, 0);
  const on = new THREE.Vector3(0, O.y, 0);
  const camAt = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const turn = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  let busy = false;
  const unseen: THREE.Object3D[] = [];
  const uPolish = uniforms.uPolish as THREE.IUniform<number>;
  const uFocal = uniforms.uFocal as THREE.IUniform<number>;

  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (busy || mirroring || uPolish.value <= 0) return;
    camAt.setFromMatrixPosition(camera.matrixWorld);
    if (camAt.y <= O.y + 1e-3) return;

    const drawingInto = renderer.getRenderTarget();
    const bw = drawingInto ? drawingInto.width : renderer.domElement.width;
    const bh = drawingInto ? drawingInto.height : renderer.domElement.height;
    // Multiple of 16 so mipmap levels halve cleanly across slabs.
    const w = Math.max(16, Math.ceil((bw * O.scale) / 16) * 16);
    const h = Math.max(16, Math.ceil((bh * O.scale) / 16) * 16);
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    mirrorSize.set(w, h);
    uFocal.value = 0.5 * h * camera.projectionMatrix.elements[5];

    view.subVectors(on, camAt).reflect(UP).negate().add(on);
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(camAt);
    aim.subVectors(on, look).reflect(UP).negate().add(on);
    eye.position.copy(view);
    eye.up.set(0, 1, 0).applyMatrix4(turn).reflect(UP);
    eye.lookAt(aim);
    if ("far" in camera && typeof camera.far === "number") eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(UP, on).applyMatrix4(eye.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = eye.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;
    mirrorUnproject.copy(eye.projectionMatrix).invert();

    busy = mirroring = true;
    mesh.visible = false;
    const left = unseen.filter((o) => o.visible);
    for (const o of left) o.visible = false;
    const xr = renderer.xr.enabled;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, eye);
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setRenderTarget(drawingInto);
    const camWithViewport = camera as THREE.Camera & { viewport?: THREE.Vector4 };
    if (camWithViewport.viewport !== undefined) renderer.state.viewport(camWithViewport.viewport);
    for (const o of left) o.visible = true;
    mesh.visible = true;
    busy = mirroring = false;
  };

  return {
    mesh,
    material,
    uniforms,
    target,
    leaveOut(...objects) { unseen.push(...objects); },
    dispose() {
      geometry.dispose();
      material.dispose();
      if (!O.textures) for (const t of Object.values(tex)) t.dispose();
      target.depthTexture?.dispose();
      target.dispose();
    },
  };
}
