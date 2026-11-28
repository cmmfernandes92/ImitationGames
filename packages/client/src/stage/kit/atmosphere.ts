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

// ---------- ground mist: nested shader shells, height-faded, slowly curling ----------
// Continuous haze instead of sprite blobs — no banding, no visible sheet edges.
export function makeGroundMist(r: Random, { shells = 3, inner = 72, step = 40, height = 24 } = {}) {
  const g = new THREE.Group();
  g.name = 'ground-mist';
  const layers: { mat: THREE.ShaderMaterial; shell: THREE.Mesh; drift: number }[] = [];
  for (let i = 0; i < shells; i++) {
    const radius = inner + i * step;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      dithering: true,
      blending: THREE.NormalBlending,
      uniforms: {
        tint:    { value: new THREE.Color(0x9aa4b0) },
        time:    { value: r() * 100 },
        density: { value: 0.17 - i * 0.04 },
        top:     { value: height },
      },
      vertexShader: `varying vec2 vUv; varying vec3 vW;
        void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vW;
        uniform vec3 tint; uniform float time; uniform float density; uniform float top;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float h = clamp(vW.y / top, 0.0, 1.0);
          float fade = pow(1.0 - h, 2.4);                       // dense at the ground
          float n = noise(vec2(vUv.x * 9.0 + time * 0.02, vUv.y * 3.0 - time * 0.01));
          n = mix(n, noise(vec2(vUv.x * 22.0 - time * 0.03, vUv.y * 6.0)), 0.45);
          float a = density * fade * (0.45 + n * 0.85);
          a += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(tint, clamp(a, 0.0, 1.0));
        }`,
    });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, height, 64, 1, true), mat);
    shell.position.y = height / 2 - 2.5;
    shell.name = `mist-shell-${i}`;
    shell.userData.noAO = true;
    layers.push({ mat, shell, drift: 0.02 + r() * 0.03 });
    g.add(shell);
  }
  return {
    group: g,
    update(dt: number): void {
      for (const l of layers) {
        (l.mat.uniforms.time as THREE.IUniform<number>).value += dt;
        l.shell.rotation.y += dt * l.drift * 0.1;
      }
    },
  };
}

// ---------- chimney smoke column ----------
export function makeSmokeColumn(r: Random, { count = 7, rise = 7, spread = 1.6 } = {}) {
  const g = new THREE.Group();
  g.name = 'smoke';
  const tex = softFalloff();
  const parts: { s: THREE.Sprite; t: number; speed: number; drift: number; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0x8f959d, transparent: true, opacity: 0, depthWrite: false, dithering: true,
    }));
    parts.push({ s, t: r(), speed: 0.06 + r() * 0.05, drift: (r() - 0.5) * spread, phase: r() * 6.28 });
    g.add(s);
  }
  return {
    group: g,
    update(dt: number): void {
      for (const p of parts) {
        p.t += dt * p.speed;
        if (p.t > 1) p.t -= 1;
        const t = p.t;
        p.s.position.set(p.drift * t + Math.sin(p.phase + t * 5) * 0.25, t * rise, 0);
        p.s.scale.setScalar(0.7 + t * 3.2);
        p.s.material.opacity = 0.3 * (1 - t) * Math.min(1, t / 0.12);
      }
    },
  };
}
