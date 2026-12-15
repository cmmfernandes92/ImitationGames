import * as THREE from "three";
import type { PaintOut, PaintPoint } from "../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../stage/kit/land/recipes/lattice.ts";
import { FLOOR_DEFAULTS, type PolishedFloorOptions } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import { honedStone, type HonedMaps } from "../../../../../stage/kit/textures.ts";

/**
 * Capitol satin honed-stone inner hex where each sector's ground creeps over the arena's slab grid with a broken
 * edge and joint growth. Slab maths matches `stage/kit/surfaces/polished-floor.ts`.
 */

export interface CapitolStoneGround {
  readonly top: THREE.Texture;
  readonly tile?: number;
  readonly relief?: number;
  readonly breakup?: number;
  readonly tone?: number;
  readonly rough?: number;
  readonly overRough?: number;
  readonly overRelief?: number;
}

export interface CapitolStoneOptions {
  readonly centre?: readonly [number, number];
  readonly size?: number;
  readonly cells?: number;
  readonly y?: number;
  readonly paving?: PolishedFloorOptions;
  /** Fraction of bare stone at `(x, z)` in `0..1` (1 bare stone, 0 full sector ground). */
  readonly stone?: (x: number, z: number) => number;
  /** Joint growth intensity at `(x, z)` in `0..1`. */
  readonly creep?: (x: number, z: number) => number;
  readonly paint?: ((out: PaintOut, at: Readonly<PaintPoint>) => void) | null;
  readonly name?: string;
  readonly ground: CapitolStoneGround;
  readonly edge?: { readonly grain?: number; readonly patch?: number; readonly slab?: number; readonly joint?: number; readonly shade?: number };
  readonly growth?: { readonly width?: number; readonly ragged?: number };
  readonly satin?: number;
  readonly sheen?: number | null;
  readonly skyline?: readonly [number, number];
  readonly land?: readonly [number, number, number];
  readonly glint?: { readonly hold?: number; readonly soft?: number };
  readonly slabs?: { readonly sheen?: number; readonly figure?: number };
}

export interface CapitolStone {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  setSky(env: number): void;
  dispose(): void;
}

/** Default parameters for the satin Capitol stone inner hexes. */
export const CAPITOL_STONE = {
  cells: 56,
  y: 0,
  ground: { tile: 2, relief: 0.016, breakup: 0.85, tone: 0.9, rough: 0.95, overRough: 0.95, overRelief: 1.4 },
  edge: { grain: 0.34, patch: 0.4, slab: 0.14, joint: 0.3, shade: 0.4 },
  growth: { width: 0.03, ragged: 1.5 },
  satin: 1.4,
  sheen: null as number | null,
  skyline: [0.08, 0.5] as readonly [number, number],
  land: [0.3, 0.3, 0.28] as readonly [number, number, number],
  glint: { hold: 0.08, soft: 0.014 },
  slabs: { sheen: 0.14, figure: 0.3 },
};

interface SharedStone {
  readonly key: string;
  readonly tex: HonedMaps;
  users: number;
}

// Lazily cached on first call and reference-counted so all six sectors of one field share one honedStone bake.
const stones = new Map<string, SharedStone>();
function stoneOf(P: { readonly tint: readonly [number, number, number]; readonly seed: number; readonly stone: NonNullable<PolishedFloorOptions["stone"]> }): SharedStone {
  const key = JSON.stringify([P.tint, P.seed, P.stone]);
  let s = stones.get(key);
  if (!s) {
    const tex = honedStone({ tint: P.tint, seed: P.seed, ...P.stone });
    for (const t of Object.values(tex)) t.anisotropy = 8;
    s = { key, tex, users: 0 };
    stones.set(key, s);
  }
  s.users++;
  return s;
}
function release(s: SharedStone): void {
  if (--s.users > 0) return;
  for (const t of Object.values(s.tex)) t.dispose();
  stones.delete(s.key);
}

/** Builds one inner hex of satin Capitol honed stone with creeping sector earth and joint growth. */
export function makeCapitolStone({
  centre = [0, 0],
  size = 7.5,
  paving = {},
  stone = () => 1,
  creep = () => 0,
  paint = null,
  name = "capitol-stone",
  ground,
  edge,
  growth,
  glint,
  slabs,
  ...rest
}: CapitolStoneOptions): CapitolStone {
  const O = {
    ...CAPITOL_STONE,
    ...rest,
    ground: { ...CAPITOL_STONE.ground, ...ground },
    edge: { ...CAPITOL_STONE.edge, ...edge },
    growth: { ...CAPITOL_STONE.growth, ...growth },
    glint: { ...CAPITOL_STONE.glint, ...glint },
    slabs: { ...CAPITOL_STONE.slabs, ...slabs },
  };
  const P = { ...FLOOR_DEFAULTS, ...paving, env: { ...FLOOR_DEFAULTS.env, ...paving.env } };
  const shared = stoneOf(P);
  const G = O.ground;
  const sheen = O.sheen ?? P.polish;
  if (!G.top) throw new Error("capitol stone: `ground.top` (the grain of the sector's own ground) is missing");

  const lattice = hexLattice(size, O.cells);
  const n = lattice.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const base = new Float32Array(n * 3);
  const over = new Float32Array(n * 3);
  const lie = new Float32Array(n * 3);
  const out: PaintOut = { base: [0.1, 0.08, 0.06], over: [0.05, 0.1, 0.03], mix: 0 };
  const at: PaintPoint = { x: 0, y: O.y, z: 0, up: 1, nx: 0, nz: 0, inset: 0 };
  for (let i = 0; i < n; i++) {
    const x = centre[0] + (lattice.x[i] as number);
    const z = centre[1] + (lattice.z[i] as number);
    position.set([x, O.y, z], i * 3);
    normal.set([0, 1, 0], i * 3);
    at.x = x;
    at.z = z;
    at.inset = lattice.inset[i] as number;
    out.mix = 0;
    if (paint) paint(out, at);
    base.set(out.base, i * 3);
    over.set(out.over, i * 3);
    lie.set([Math.min(1, Math.max(0, out.mix)), Math.min(1, Math.max(0, stone(x, z))), Math.min(1, Math.max(0, creep(x, z)))], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("aBase", new THREE.BufferAttribute(base, 3));
  geometry.setAttribute("aOver", new THREE.BufferAttribute(over, 3));
  geometry.setAttribute("aLie", new THREE.BufferAttribute(lie, 3));
  geometry.setIndex(new THREE.BufferAttribute(lattice.triangles, 1));

  const uEnv = { value: new THREE.Vector3(P.env.diffuse, sheen, P.colour) };
  const uniforms: Record<string, THREE.IUniform> = {
    tStone: { value: shared.tex.map },
    tStoneRough: { value: shared.tex.rough },
    tStoneNormal: { value: shared.tex.normal },
    uTile: { value: P.tile },
    uOrigin: { value: new THREE.Vector2(P.origin[0], P.origin[1]) },
    uTexture: { value: P.texture },
    uJoint: { value: P.joint },
    uJointDark: { value: P.jointDark },
    uThin: { value: P.thin },
    uBevel: { value: P.bevel },
    uVary: { value: P.vary },
    uRelief: { value: P.relief },
    uTop: { value: G.top },
    uEarth: { value: new THREE.Vector4(G.relief, G.breakup, G.tone, G.overRelief) },
    uGround: { value: new THREE.Vector3(G.tile, G.rough, G.overRough) },
    uEdge: { value: new THREE.Vector4(O.edge.grain, O.edge.patch, O.edge.slab, O.edge.joint) },
    uGrowth: { value: new THREE.Vector3(O.growth.width, O.growth.ragged, O.edge.shade) },
    uEnv,
    uSkyline: { value: new THREE.Vector2(O.skyline[0], O.skyline[1]) },
    uLand: { value: new THREE.Vector3(O.land[0], O.land[1], O.land[2]) },
    uGlint: { value: new THREE.Vector2(O.glint.hold, O.glint.soft) },
    uSlabs: { value: new THREE.Vector2(O.slabs.sheen, O.slabs.figure) },
  };
  const material = new THREE.MeshStandardMaterial({ name, roughness: P.roughness * O.satin, metalness: 0 });
  material.userData.uniforms = uniforms;
  material.customProgramCacheKey = () => "capitol-stone";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute vec3 aBase; attribute vec3 aOver; attribute vec3 aLie;
        varying vec3 vBase; varying vec3 vOver; varying vec3 vLie; varying vec3 vCapWorld;`)
      .replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
        vCapWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vBase = aBase; vOver = aOver; vLie = aLie;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D tStone, tStoneRough, tStoneNormal, uTop;
        uniform vec2 uOrigin, uSkyline, uGlint, uSlabs;
        uniform vec3 uGround, uGrowth, uEnv, uLand;
        uniform vec4 uEarth, uEdge;
        uniform float uTile, uTexture, uJoint, uJointDark, uThin, uBevel, uVary, uRelief;
        varying vec3 vBase; varying vec3 vOver; varying vec3 vLie; varying vec3 vCapWorld;
        const vec3 CAP_LUMA = vec3(0.2126, 0.7152, 0.0722);
        float capBare, capOver, capBump, capStoneRough;   // how much bare stone shows; how much of what lies on it is the ground's "over"; its height, metres
        float capLaid;                                     // what being laid in slabs does to the stone's sheen: cut at the joints, a little more or less on each slab
        vec2 capLean;                                      // the lean of the stone's own surface
        float capHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace("#include <map_fragment>", /* glsl */ `
        {
          // ---- the stone: which slab this is, its joints, its own piece of the texture (as polished-floor.js) ----
          vec2 capAt = vCapWorld.xz;
          vec2 grid = (capAt - uOrigin) / uTile;
          vec2 slab = floor(grid), within = grid - slab;
          vec2 px = max(fwidth(capAt), vec2(1e-5));
          vec2 toJoint = min(within, 1.0 - within) * uTile;
          float own = capHash(slab);
          vec2 halfLine = max(vec2(uJoint * 0.5), uThin * px);
          vec2 line = 1.0 - smoothstep(halfLine - 0.5 * px, halfLine + 0.5 * px, toJoint);
          line *= clamp(uJoint * 0.5 / halfLine, vec2(0.55), vec2(1.0)) * (1.0 - smoothstep(vec2(0.08), vec2(0.4), px / uTile));
          float joint = max(line.x, line.y);
          vec2 bevelBy = (1.0 - smoothstep(halfLine, halfLine + max(vec2(uBevel), px), toJoint)) * clamp(uBevel / px, vec2(0.0), vec2(1.0));
          float turn = capHash(slab + 3.7) * 6.2832;
          mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
          vec2 stoneAt = spin * ((within - 0.5) * uTile) / uTexture + vec2(capHash(slab + 7.3), capHash(slab + 13.1));
          vec2 stoneDx = spin * dFdx(capAt) / uTexture, stoneDy = spin * dFdy(capAt) / uTexture;
          vec3 stoneColor = textureGrad(tStone, stoneAt, stoneDx, stoneDy).rgb;
          float honing = textureGrad(tStoneRough, stoneAt, stoneDx, stoneDy).g;   // (about 0.7; less where the stone took the honing more)
          capStoneRough = honing * (1.0 + (capHash(slab + 17.9) - 0.5) * uVary);
          capLaid = (1.0 - uJointDark * joint) * (1.0 + (capHash(slab + 29.3) - 0.5) * 2.0 * uSlabs.x) * (1.0 + (0.7 - honing) * 2.0 * uSlabs.y);
          vec2 slope = (textureGrad(tStoneNormal, stoneAt, stoneDx, stoneDy).xy * 2.0 - 1.0) * spin;
          float tone = 1.0 + (own - 0.5) * 2.0 * uVary;
          float warm = (capHash(slab + 21.7) - 0.5) * 0.3 * uVary;
          stoneColor *= tone * vec3(1.0 + warm, 1.0, 1.0 - warm) * (1.0 - uJointDark * joint);
          capLean = slope * uRelief - sign(within - 0.5) * bevelBy * 0.6;

          // ---- the sector's own ground (as earth.js): its grain, and the crisp break between what it is and what lies on it ----
          vec4 grain = texture2D(uTop, capAt / uGround.x);
          vec4 blot = texture2D(uTop, capAt / (uGround.x * 2.9) + 0.19);
          float broad = texture2D(uTop, capAt / (uGround.x * 5.3) + 0.37).b;
          capOver = smoothstep(0.44, 0.56, vLie.x + (grain.g - 0.5) * uEarth.y);
          vec3 under = vBase * (1.0 + uEarth.z * (grain.r - 0.5) * 2.0) * (0.72 + 0.56 * broad);
          vec3 ground = mix(max(under, vec3(0.0)), vOver * (0.86 + 0.28 * grain.r), capOver);

          // ---- where that ground lies over the stone: its edge follows its own grain, comes and goes in patches,
          // takes one slab before the next, and reaches further along a joint. Where the stone is said to be bare
          // (vLie.y = 1) none of these can bring it back.
          float toLine = min(toJoint.x, toJoint.y);
          float soil = 1.0 - vLie.y;
          float alongJoint = (1.0 - smoothstep(0.0, 0.2, toLine)) * smoothstep(0.02, 0.3, soil);
          float lying = soil + uEdge.x * (grain.g - 0.5) + uEdge.y * (blot.g - 0.5) + uEdge.z * (own - 0.5) + uEdge.w * alongJoint;
          float covered = step(vLie.y, 0.998), cover = smoothstep(0.47, 0.53, lying) * covered;
          stoneColor *= 1.0 - uGrowth.z * (smoothstep(0.37, 0.47, lying) * covered - cover);   // the stone is in its shade just beyond its edge

          // ---- and further in than that, growth in the joints: a ragged green line, here and gone ----
          float wide = uGrowth.x * (0.45 + vLie.z);
          float seen = max(wide, 0.75 * max(px.x, px.y));                // never thinner on screen than most of a pixel: it fades instead
          float inJoint = (1.0 - smoothstep(seen * 0.4, seen, toLine + (grain.g - 0.5) * wide * uGrowth.y)) * clamp(wide / seen, 0.0, 1.0);
          float patchy = 1.0 - smoothstep(vLie.z * 1.1 - 0.12, vLie.z * 1.1 + 0.02, blot.b);   // more of the joint is grown the stronger the growth
          float grown = inJoint * patchy * smoothstep(0.0, 0.1, vLie.z) * (1.0 - cover);

          diffuseColor.rgb = mix(mix(stoneColor, vOver * (0.8 + 0.3 * grain.r), grown), ground, cover);
          capBare = (1.0 - cover) * (1.0 - grown);
          capBump = smoothstep(0.42, 0.6, lying) * covered * grain.g * uEarth.x * mix(1.0, uEarth.w, capOver) + grown * grain.g * 0.004;
          capOver = max(capOver * cover, grown);
        }`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `
        float roughnessFactor = mix(mix(uGround.y, uGround.z, capOver), clamp(roughness * capStoneRough, 0.03, 1.0), capBare);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        {
          vec2 lean = capLean * capBare;
          normal = normalize((viewMatrix * vec4(lean.x, 1.0, lean.y, 0.0)).xyz);
          // what lies on the stone has its own relief, and a thickness the light catches at its edge
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          det = det < 0.0 ? min(det, -1e-9) : max(det, 1e-9);
          vec3 bend = clamp((dFdx(capBump) * r1 + dFdy(capBump) * r2) / det, vec3(-3.0), vec3(3.0));
          normal = normalize(normal - bend);
        }`)
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
        {
          reflectedLight.indirectDiffuse *= mix(1.0, uEnv.x, capBare);
          // the sky in the stone; and, looking low across it, not the sky but the darker land that stands round
          float down = normalize(cameraPosition - vCapWorld).y;
          vec3 sky = reflectedLight.indirectSpecular * uEnv.y;
          sky = mix(vec3(dot(sky, CAP_LUMA)), sky, uEnv.z) * mix(uLand, vec3(1.0), smoothstep(uSkyline.x, uSkyline.y, down));
          // the sun's glint: left alone while it is faint, and above that only creeping up
          #if NUM_DIR_LIGHTS > 0
            float white = dot(directionalLights[0].color, CAP_LUMA) * RECIPROCAL_PI;
          #else
            float white = 1.0;
          #endif
          float glint = dot(reflectedLight.directSpecular, CAP_LUMA), hold = uGlint.x * white, soft = max(uGlint.y * white, 1e-5);
          float held = glint > hold ? hold + soft * log(1.0 + (glint - hold) / soft) : glint;
          vec3 sheen = (sky + reflectedLight.directSpecular * (held / max(glint, 1e-6))) * capLaid;
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sheen, capBare);
          reflectedLight.directSpecular *= 1.0 - capBare;
        }`);
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return {
    mesh,
    material,
    uniforms,
    setSky(env) {
      uEnv.value.y = sheen / Math.max(env, 0.05);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      release(shared);
    },
  };
}
