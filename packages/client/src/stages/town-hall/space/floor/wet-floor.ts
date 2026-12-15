import { GLSL3, Mesh, PlaneGeometry, ShaderMaterial, type Texture } from 'three';
import { RING_RADIUS } from '../layout.ts';
import { RING_WHITE } from '../ring.ts';
import { COMMON_GLSL } from '../shaders/common.glsl.ts';
import { HAZE_GLSL } from '../shaders/haze.glsl.ts';
import type { SharedUniforms } from '../shared-uniforms.ts';

const SIZE = 700;

const VERTEX = /* glsl */ `
out vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tMirror;
uniform sampler2D tNoise;
uniform vec2 uResolution;
uniform vec3 uHazeColor;
uniform float uHazeDensity;
uniform vec3 uRingColor;
uniform float uRingRadius;
uniform float uRingLight;
uniform float uHazeLight;
in vec3 vWorld;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
${HAZE_GLSL}

const int TAPS = 9;

// Interleaved gradient noise: spreads the taps without the salt of a white-noise hash.
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  vec3 V = normalize(toEye);
  vec2 p = vWorld.xz;

  // Standing water in the hollows, damp stone between them.
  vec4 slow = texture(tNoise, p * 0.011);
  vec4 fine = texture(tNoise, p * 0.13 + slow.rg * 0.4);
  float puddle = smoothstep(0.42, 0.60, slow.a + (fine.b - 0.5) * 0.22);

  // A wet floor draws reflections out toward the viewer: sample the mirror
  // along screen y, further on damp stone than on standing water.
  vec2 uv = gl_FragCoord.xy / uResolution;
  // The ripple is in screen units, so far away it would turn a reflected line into a zigzag: it calms with distance.
  vec2 ripple = (fine.rg - 0.5) * mix(0.006, 0.0012, puddle) / (1.0 + length(toEye) * 0.08);
  // Far away the floor is a plain mirror: the horizon's glow and its reflection must meet.
  float far = smoothstep(25.0, 80.0, length(toEye));
  float stretch = mix(0.030, 0.005, puddle) * (1.0 - 0.85 * far);
  float jitter = ign(gl_FragCoord.xy) - 0.5;
  vec3 reflection = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5 + jitter) / float(TAPS) * 2.0 - 1.0;
    float w = gauss(t * 1.5);
    reflection += texture(tMirror, uv + ripple + vec2(0.0, t * stretch)).rgb * w;
    total += w;
  }
  reflection /= total;

  float grazing = 1.0 - clamp(V.y, 0.0, 1.0);
  float fresnel = 0.20 + 0.80 * grazing * grazing * grazing;
  vec3 color = reflection * fresnel * mix(0.45, 1.0, max(puddle, far));

  // The ring's light on the floor: a hot line under it, a pool around it.
  float r = length(p);
  float off = r - uRingRadius;
  float pool = 0.34 * gauss(off / 0.16) + 0.025 / (1.0 + off * off * 0.9) + 0.012 * fallOff(0.0, uRingRadius, r);
  color += uRingColor * pool * uRingLight * (0.55 + 0.6 * fine.r) * mix(1.0, 0.55, puddle);

  // Damp stone catches a little of the haze's light; water stays black.
  color += uHazeColor * uHazeLight * 0.16 * (1.0 - puddle) * (0.5 + fine.g);

  vec4 haze = hazeAt(vWorld, cameraPosition);
  float veil = haze.a * 0.5 * (1.0 - far); // the haze lies thin on the floor, so far reflections still carry
  color = color * (1.0 - veil) + haze.rgb * uHazeLight * veil;
  fragColor = vec4(max(color, 0.0), 1.0);
}`;

/**
 * The floor: black, wet and reflective. It has almost no colour of its own;
 * what it shows is the space mirrored in it (MirrorPass), drawn out into
 * streaks, and the ring's light.
 */
export class WetFloor {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(shared: SharedUniforms, mirror: Texture) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        tMirror: { value: mirror },
        tNoise: shared.tNoise,
        uResolution: shared.uResolution,
        uHazeColor: shared.uHazeColor,
        uHazeDensity: shared.uHazeDensity,
        uRingColor: { value: RING_WHITE },
        uRingRadius: { value: RING_RADIUS },
        uRingLight: { value: 1 },
        uHazeLight: { value: 1 },
      },
    });
    this.object = new Mesh(new PlaneGeometry(SIZE, SIZE), material);
    this.object.rotation.x = -Math.PI / 2;
    this.object.name = 'wet floor';
    this.object.frustumCulled = false;
  }

  /** The ring's light and the haze's light on the floor, each 0..1 (the fade from darkness). */
  setLight(ring: number, haze: number): void {
    this.object.material.uniforms.uRingLight!.value = ring;
    this.object.material.uniforms.uHazeLight!.value = haze;
  }
}
