import * as THREE from "three";
import { PARS as FOG_PARS, type HeightFog } from "../../../../stage/kit/fog.ts";

/* ------------------------------------------------------------------ *
 * Chimney smoke: one ribbon per chimney, turned to face the camera
 * about its own vertical axis, widening as it rises and bending with
 * the wind. The fog's noise volume scrolls up through it, so it reads
 * as a wisp, not as a stack of round puffs. All plumes are one draw.
 * The fog applies to it as to everything else.
 * ------------------------------------------------------------------ */

export function makePlumes(points: readonly THREE.Vector3[], fog: HeightFog, { height = 14, width = 3.6, wind = new THREE.Vector3(0.5, 0, 0.28) }: { height?: number; width?: number; wind?: THREE.Vector3 } = {}) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 12).translate(0.5, 0.5, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  geo.instanceCount = points.length;
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(points.flatMap((p) => p.toArray())), 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(points, (_, i) => (i * 0.618) % 1), 1));

  const uniforms = {
    ...fog.uniforms,
    uColor: { value: new THREE.Color(0x8a9098) },
    uOpacity: { value: 0.5 },
    uH: { value: height }, uW: { value: width },
    uWind: { value: wind.clone().multiplyScalar(0.55) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute float aSeed;
      uniform float uH, uW;
      uniform vec3 uWind;
      varying vec2 vUv;
      varying float vSeed, vWidth;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        float t = uv.y;
        vec3 toCam = cameraPosition - aOrigin;
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + 1e-5);
        vWidth = uW * (0.18 + 0.9 * t);
        vec3 p = aOrigin + right * (uv.x - 0.5) * vWidth + vec3(0.0, t * uH, 0.0) + uWind * (t * t * uH);
        vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      uniform vec3 uColor;
      uniform float uOpacity, uH;
      varying vec2 vUv;
      varying float vSeed, vWidth;
      varying vec3 vWorld;
      ${FOG_PARS}
      void main() {
        float t = vUv.y;
        // world-scale coordinates through the plume, rising at ~1.4 m/s
        vec3 q = vec3((vUv.x - 0.5) * vWidth, t * uH - uFogTime * 1.4, vSeed * 37.0) * 0.11;
        float n = texture(uFogNoise, q).r * 0.62 + texture(uFogNoise, q * 2.7 + 0.37).r * 0.38;
        float side = abs(vUv.x - 0.5) * 2.0;
        float body = 1.0 - smoothstep(0.1, 0.9, side + (n - 0.5) * 1.2);
        // dense at the mouth, tearing into wisps as it rises
        float wisp = smoothstep(0.45 + 0.15 * t, 0.75, n + (1.0 - t) * 0.3);
        float a = body * wisp * smoothstep(0.0, 0.05, t) * pow(max(1.0 - t, 0.0), 1.6); // (t can run past 1 under MSAA: no negative base)
        vec3 ray = vWorld - cameraPosition;
        float d = length(ray);
        vec3 rd = ray / d;
        vec3 c = mix(uColor * (0.8 + 0.4 * n), fogTint(rd), fogAmount(cameraPosition, rd, d));
        gl_FragColor = vec4(c, a * uOpacity);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'chimney-smoke';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.noAO = true;
  return {
    mesh,
    set({ color, opacity }: { color: THREE.ColorRepresentation; opacity: number }): void {
      uniforms.uColor.value.set(color);
      uniforms.uOpacity.value = opacity;
    },
  };
}
