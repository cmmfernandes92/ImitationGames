import * as THREE from "three";
import { patinaBronze, type CrackledMaps } from "../../../../stage/kit/textures.ts";
import { TILE } from "./parts.ts";

/**
 * Per-pod patinated bronze, core, emissive slit/well, and additive beam/halo shader materials.
 */

const BEAM_VERT = /* glsl */ `
      varying vec3 vN, vV;
      varying float vUp;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal; vV = -mv.xyz; vUp = uv.y;
        gl_Position = projectionMatrix * mv;
      }`;

const BEAM_FRAG = /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying vec3 vN, vV;
      varying float vUp;
      void main() {
        float through = abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uColor * (uGain * through * through * mix(1.0, 0.3, vUp)), 1.0);
      }`;

const HALO_VERT = /* glsl */ `
      varying vec2 vAt;
      void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const HALO_FRAG = /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying vec2 vAt;
      void main() {
        float along = 1.0 - smoothstep(0.35, 1.0, abs(vAt.x));
        float k = vAt.y * 2.6;
        gl_FragColor = vec4(uColor * (uGain * along * exp(-k * k)), 1.0);
      }`;

/** Inputs for creating one loot pod's material set. */
export interface PodMaterialParams {
  readonly seed: number;
  readonly skin: CrackledMaps | null;
  readonly bronze: readonly [number, number, number];
  readonly gold: readonly [number, number, number];
  readonly lamp: THREE.ColorRepresentation;
}

/** Materials, shader uniforms, and owned textures for one loot pod. */
export interface PodMaterials {
  readonly bronzeMat: THREE.MeshStandardMaterial;
  readonly coreMat: THREE.MeshStandardMaterial;
  readonly lampColor: THREE.Color;
  readonly slitMat: THREE.MeshBasicMaterial;
  readonly wellMat: THREE.MeshBasicMaterial;
  readonly beamGain: { value: number };
  readonly beamMat: THREE.ShaderMaterial;
  readonly haloGain: { value: number };
  readonly haloMat: THREE.ShaderMaterial;
  readonly all: readonly THREE.Material[];
  readonly ownedTextures: readonly THREE.Texture[];
}

/** Creates fresh per-pod bronze, dark core, slit, interior well, beam, and halo materials. */
export function createPodMaterials({ seed, skin, bronze, gold, lamp }: PodMaterialParams): PodMaterials {
  const tex = skin ?? patinaBronze({ seed: 11 + seed, tint: bronze, gold });
  for (const t of Object.values(tex)) {
    t.repeat.set(1 / TILE, 1 / TILE);
    t.anisotropy = 8;
  }
  const bronzeMat = new THREE.MeshStandardMaterial({
    name: "pod-bronze",
    vertexColors: true,
    map: tex.map,
    roughnessMap: tex.orm,
    metalnessMap: tex.orm,
    roughness: 1,
    metalness: 1,
    bumpMap: tex.bump,
    bumpScale: 1.4,
  });
  const coreMat = new THREE.MeshStandardMaterial({ name: "pod-core", color: 0x0e0905, roughness: 0.62, metalness: 0.6, side: THREE.DoubleSide });
  const lampColor = new THREE.Color(lamp);
  const slitMat = new THREE.MeshBasicMaterial({ name: "pod-slit", vertexColors: true });
  const wellMat = new THREE.MeshBasicMaterial({ name: "pod-well" });
  const beamGain = { value: 0 };
  const beamMat = new THREE.ShaderMaterial({
    name: "pod-beam",
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: lampColor.clone() }, uGain: beamGain },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
  });

  const haloGain = { value: 0 };
  const haloMat = new THREE.ShaderMaterial({
    name: "pod-halo",
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: lampColor.clone() }, uGain: haloGain },
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
  });

  return {
    bronzeMat,
    coreMat,
    lampColor,
    slitMat,
    wellMat,
    beamGain,
    beamMat,
    haloGain,
    haloMat,
    all: [bronzeMat, coreMat, slitMat, wellMat, beamMat, haloMat],
    ownedTextures: skin ? [] : Object.values(tex),
  };
}
