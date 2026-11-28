import * as THREE from "three";

/**
 * Ground mist: stacked horizontal sheets of drifting noise, with a hole cut in the middle for
 * whatever stands there. From above the stack reads as a fog bank the thing stands out of; it thins
 * away to the horizon, where a height fog takes over. `noise`: a tiling 3D noise volume (the fog's).
 */
export function makeMistLayers({ noise, hole = 36, soft = 10, reach = 320, floor = -6, top = 5, layers = 8, color = 0x58607a, density = 0.11 }: {
  readonly noise: THREE.Data3DTexture;
  /** The radius left clear in the middle, and how softly the mist begins outside it. */
  readonly hole?: number;
  readonly soft?: number;
  readonly reach?: number;
  readonly floor?: number;
  readonly top?: number;
  readonly layers?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly density?: number;
}) {
  const group = new THREE.Group();
  group.name = "ground-mist";
  const uniforms = {
    uNoise: { value: noise },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(color) },
    uHole: { value: new THREE.Vector3(hole, soft, reach) },
  };
  const sheetGeo = new THREE.RingGeometry(hole, reach, 160, 4).rotateX(-Math.PI / 2);
  for (let i = 0; i < layers; i++) {
    const k = i / (layers - 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uDensity: { value: density * (1.25 - 0.7 * k) }, uSeed: { value: i * 7.31 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        uniform sampler3D uNoise;
        uniform float uTime, uDensity, uSeed;
        uniform vec3 uColor, uHole;
        varying vec3 vW;
        void main() {
          float r = length(vW.xz);
          float edge = smoothstep(uHole.x, uHole.x + uHole.y, r) * (1.0 - smoothstep(uHole.z * 0.5, uHole.z, r));
          vec3 p = vec3(vW.x, uSeed * 3.0, vW.z);
          float n = texture(uNoise, p * vec3(0.006, 0.02, 0.006) + vec3(uTime * 0.0016, 0.0, uTime * 0.001)).r * 0.65
                  + texture(uNoise, p * vec3(0.02, 0.05, 0.02) - vec3(uTime * 0.003, 0.0, -uTime * 0.002)).r * 0.35;
          float a = uDensity * edge * smoothstep(0.25, 0.75, n);
          a += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
          gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
        }`,
    });
    const sheet = new THREE.Mesh(sheetGeo, mat);
    sheet.position.y = floor + (top - floor) * k;
    sheet.renderOrder = 2;
    sheet.frustumCulled = false;
    group.add(sheet);
  }
  return {
    group,
    update(dt: number): void {
      uniforms.uTime.value += dt;
    },
  };
}
