import type * as THREE from "three";

/** A clock in seconds, shared by every material that sways, so a biome moves it once. */
export interface SwayClock { value: number }

/**
 * Makes a standard material move in the air: the geometry's `aBend` says how far each point may move (0 at the root,
 * 1 at the tip). `reach`: metres at the tip; `pace`: how quick. Returns the material.
 */
export function sway<M extends THREE.Material>(material: M, clock: SwayClock, { reach = 0.04, pace = 1.2 }: { reach?: number; pace?: number } = {}): M {
  const uniforms = { uSwayTime: clock, uSway: { value: [reach, pace] } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute float aBend; uniform float uSwayTime; uniform vec2 uSway;`)
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        {
          float beat = uSwayTime * uSway.y + position.x * 0.9 + position.z * 1.3;
          float give = aBend * aBend * uSway.x;
          transformed.x += (sin(beat) + 0.4 * sin(beat * 2.7 + 1.3)) * give;
          transformed.z += cos(beat * 0.8) * give * 0.6;
        }`);
  };
  return material;
}
