import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, GLSL3, Group, Mesh, MeshBasicMaterial, ShaderMaterial, TorusGeometry } from 'three';
import { RING_RADIUS } from './layout.ts';
import { COMMON_GLSL } from './shaders/common.glsl.ts';

/** The ring's white: a breath warmer than the violet space, so it reads as the one thing that is not hers. */
export const RING_WHITE = new Color(1.0, 0.965, 0.92);

/** Several times brighter than white: the bloom pass turns the excess into the ring's glow. */
const CORE_GAIN = 7;
const TUBE_RADIUS = 0.032;
const VEIL_HEIGHT = 5;

const VEIL_VERTEX = /* glsl */ `
centroid out vec3 vWorld;
centroid out vec3 vNormal;
void main() {
  vWorld = position;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const VEIL_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uLight;
centroid in vec3 vWorld;
centroid in vec3 vNormal;
layout(location = 0) out highp vec4 fragColor;
${COMMON_GLSL}
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  // The veil is a sheet of light: a little brighter where the eye looks along it, toward the cylinder's silhouette.
  float along = clamp(1.0 - abs(dot(normalize(vNormal), V)), 0.0, 1.0);
  // Clamped: with MSAA, a triangle seen edge-on extrapolates its varyings far outside their range.
  float y = clamp(vWorld.y, 0.0, ${VEIL_HEIGHT.toFixed(1)});
  float rise = exp(-y * 1.5) + 0.08 * fallOff(0.0, ${VEIL_HEIGHT.toFixed(1)}, y);
  fragColor = vec4(uColor * (0.04 + 0.22 * along) * rise * 0.45 * uLight, 1.0);
}`;

/**
 * The ring: the one stable thing in the space. A hairline of white light on
 * the floor, and a faint veil of light rising from it. It never glitches and
 * never shifts; only the fade from darkness touches it.
 */
export class Ring {
  readonly object = new Group();
  private readonly core = new MeshBasicMaterial({ toneMapped: false, side: DoubleSide });
  private readonly veil: ShaderMaterial;

  constructor() {
    const torus = new Mesh(new TorusGeometry(RING_RADIUS, TUBE_RADIUS, 10, 220), this.core);
    torus.rotation.x = Math.PI / 2;
    torus.position.y = TUBE_RADIUS;

    this.veil = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VEIL_VERTEX,
      fragmentShader: VEIL_FRAGMENT,
      uniforms: { uColor: { value: RING_WHITE }, uLight: { value: 1 } },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const veilGeometry = new CylinderGeometry(RING_RADIUS, RING_RADIUS, VEIL_HEIGHT, 96, 1, true);
    veilGeometry.translate(0, VEIL_HEIGHT / 2, 0);
    const veil = new Mesh(veilGeometry, this.veil);
    veil.renderOrder = 2;

    this.object.name = 'ring';
    this.object.add(torus, veil);
    this.setLight(1);
  }

  /** 0 = unlit, 1 = lit. */
  setLight(light: number): void {
    this.core.color.copy(RING_WHITE).multiplyScalar(CORE_GAIN * light);
    this.veil.uniforms.uLight!.value = light;
  }
}
