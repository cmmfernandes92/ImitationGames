import * as THREE from "three";
import type { Random } from "./rng.ts";
import { softFalloff, moonSurface } from "./textures.ts";

export { softFalloff as softTexture };

// ---------- sky dome: vertical gradient with dithering to kill 8-bit banding ----------
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    dithering: true,
    uniforms: {
      top:     { value: new THREE.Color(0x4a5058) },
      horizon: { value: new THREE.Color(0x9aa1ab) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 horizon;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        float h = clamp(normalize(vP).y, 0.0, 1.0);
        vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h));
        c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;   // ordered-ish dither
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat);
  dome.name = 'sky';
  dome.userData.noAO = true;
  return dome;
}

// ---------- full moon: textured disc, limb glow, tight halo ----------
export function makeMoon(position = new THREE.Vector3(-110, 84, -175), {
  disc: discColor = 0xdfe4ec, rim: rimColor = 0xdde6f4, halo: haloColor = 0xb9c6dd,
  rimOpacity = 0.42, haloOpacity = 0.2, haloScale = 120,
}: { disc?: THREE.ColorRepresentation; rim?: THREE.ColorRepresentation; halo?: THREE.ColorRepresentation; rimOpacity?: number; haloOpacity?: number; haloScale?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'moon';
  const tex = moonSurface();
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(13, 48, 32),
    new THREE.MeshBasicMaterial({ map: tex, color: discColor, fog: false })
  );
  disc.rotation.y = -0.6;
  disc.userData.noAO = true;
  // faint limb bloom hugging the disc
  const rim = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softFalloff(), color: rimColor, transparent: true, opacity: rimOpacity,
    blending: THREE.AdditiveBlending, fog: false, depthWrite: false, dithering: true,
  }));
  rim.scale.setScalar(42);
  // wide, very soft atmospheric halo
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softFalloff(), color: haloColor, transparent: true, opacity: haloOpacity,
    blending: THREE.AdditiveBlending, fog: false, depthWrite: false, dithering: true,
  }));
  halo.scale.setScalar(haloScale);
  g.add(halo, rim, disc);
  g.position.copy(position);
  return g;
}

// ---------- heavy cloud cover: big slow-drifting soft sprites ----------
export function makeClouds(r: Random, count = 16) {
  const g = new THREE.Group();
  g.name = 'clouds';
  const tex = softFalloff();
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0x3a4048, transparent: true,
      opacity: 0.3 + r() * 0.2, fog: false, depthWrite: false, dithering: true,
    }));
    const a = r() * Math.PI * 2, d = 150 + r() * 190;
    s.position.set(Math.sin(a) * d, 115 + r() * 95, Math.cos(a) * d);
    const w = 150 + r() * 190;
    s.scale.set(w, w * 0.55, 1);
    g.add(s);
  }
  return { group: g, update(dt: number): void { g.rotation.y += dt * 0.004; } };
}
