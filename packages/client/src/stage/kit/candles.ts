import * as THREE from "three";

/**
 * A soft flickering flame per point: additive sprites with a warm core. With `core` 0 only the halo
 * is drawn: a glow in the air before a lit window, without a light each.
 */
export function makeCandles(points: readonly THREE.Vector3[], { size = 0.45, color = 0xffa654, core = 3.0, halo = 1.0 }: { size?: number; color?: THREE.ColorRepresentation; core?: number; halo?: number } = {}) {
  const n = points.length, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  points.forEach((p, i) => {
    pos.set([p.x, p.y, p.z], i * 3);
    seed[i] = Math.random();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const uniforms = { uTime: { value: 0 }, uSize: { value: size }, uScale: { value: 600 }, uColor: { value: new THREE.Color(color) }, uGain: { value: new THREE.Vector2(core, halo) } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime, uSize, uScale;
      varying float vF;
      void main() {
        float t = uTime + seed * 40.0;
        vF = 0.78 + 0.12 * sin(t * 7.3) + 0.07 * sin(t * 13.1 + 1.3) + 0.05 * sin(t * 23.7);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * uScale / -mv.z * (0.8 + 0.3 * vF);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec2 uGain;
      varying float vF;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        q.y *= 0.7;                                   // a touch taller than wide
        float d = length(q);
        float core = exp(-d * d * 120.0), halo = exp(-d * d * 14.0) * 0.18;
        vec3 c = mix(uColor, vec3(1.0, 0.92, 0.78), core) * (core * uGain.x + halo * uGain.y) * vF;
        if (core + halo < 0.004) discard;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return {
    points: pts,
    uniforms,
    update(dt: number): void {
      uniforms.uTime.value += dt;
    },
  };
}
