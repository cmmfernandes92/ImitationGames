import * as THREE from 'three';
import { concrete, paving, wetRoughness, needles, flagstones, weave } from './textures.js';

/* Shared, named material palette — one place to retune the whole scene.
 * Colour multiplies the texture, so tints stay in the greys of the reference. */
function std(name, opts) {
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = name;
  return m;
}

const wallTex   = concrete({ tint: '#b0b0b0', board: 46, repeat: 1 });
const wallRough = wetRoughness({ base: '#c8c8c8' });
const darkTex   = concrete({ tint: '#a4a4a4', board: 30, repeat: 1 });
const roofTex   = concrete({ tint: '#aaaaaa', board: 62, repeat: 1 });
const paveTex   = paving({ tint: '#a5a5a5' });
const paveRough = wetRoughness({ base: '#8e8e8e' });
const needleTex = needles();

export const M = {
  stone:      std('stone',      { color: 0x777b82, map: wallTex, roughnessMap: wallRough, roughness: 0.88, metalness: 0.05, flatShading: true }),
  stoneDark:  std('stoneDark',  { color: 0x4d5158, map: darkTex, roughnessMap: wallRough, roughness: 0.86, metalness: 0.06, flatShading: true }),
  roof:       std('roof',       { color: 0x5a5e65, map: roofTex, roughness: 0.8,  metalness: 0.08, flatShading: true }),
  timber:     std('timber',     { color: 0x4a443c, map: darkTex, roughness: 0.9,  metalness: 0.0 }),
  plaza:      std('plaza',      { color: 0x484c53, map: paveTex, roughnessMap: paveRough, roughness: 0.42, metalness: 0.16 }),
  ringInlay:  std('ringInlay',  { color: 0x2b2e33, roughness: 0.4,  metalness: 0.25 }),
  terrain:    std('terrain',    { color: 0x2a2e33, roughness: 1.0,  metalness: 0.0 }),
  mountain:   std('mountain',   { color: 0x454b54, roughness: 1.0,  metalness: 0.0, flatShading: true }),
  foliage:    std('foliage',    { color: 0x232a26, map: needleTex, roughness: 1.0, metalness: 0.0, flatShading: true }),
  trunk:      std('trunk',      { color: 0x221e1a, roughness: 1.0,  metalness: 0.0 }),
  wellVoid:   std('wellVoid',   { color: 0x0b0c0e, roughness: 1.0,  metalness: 0.0 }),
  glowWindow: std('glowWindow', {
    color: 0x000000, emissive: 0xff9d3c, emissiveIntensity: 1.5,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,   // kills wall z-fighting
  }),
  glowLamp:   std('glowLamp',   { color: 0x000000, emissive: 0xffc073, emissiveIntensity: 1.1 }),
  // ---- interior ----
  floor:      std('floor',      { color: 0x5b5f66, map: flagstones(), roughnessMap: wetRoughness({ base: '#9a9a9a' }), roughness: 0.55, metalness: 0.12 }),
  wallIn:     std('wallIn',     { color: 0x6c7076, map: concrete({ tint: '#b4b4b4', board: 58 }), roughnessMap: wallRough, roughness: 0.92, metalness: 0.03, flatShading: true }),
  ceiling:    std('ceiling',    { color: 0x55595f, map: concrete({ tint: '#a8a8a8', board: 70 }), roughness: 0.95, metalness: 0.0, flatShading: true }),
  cloth:      std('cloth',      { color: 0x5a544c, map: weave({ tint: '#7a726a' }), roughness: 1.0, metalness: 0.0 }),
  clothDark:  std('clothDark',  { color: 0x2f2c29, map: weave({ tint: '#5a5550' }), roughness: 1.0, metalness: 0.0 }),
  rug:        std('rug',        { color: 0x3a3733, map: weave({ tint: '#6a635b', pitch: 7 }), roughness: 1.0, metalness: 0.0 }),
  iron:       std('iron',       { color: 0x2a2c30, roughness: 0.55, metalness: 0.85 }),
  brass:      std('brass',      { color: 0x7a6135, roughness: 0.45, metalness: 0.9 }),
  clay:       std('clay',       { color: 0x4b4640, roughness: 0.95, metalness: 0.0 }),
  glassDark:  std('glassDark',  { color: 0x1c2a2b, roughness: 0.25, metalness: 0.3 }),
  wax:        std('wax',        { color: 0xc9b89a, roughness: 0.6,  metalness: 0.0 }),
  ember:      std('ember',      { color: 0x000000, emissive: 0xff6a1f, emissiveIntensity: 2.2 }),
  candleFlame:std('candleFlame',{ color: 0x000000, emissive: 0xffc98a, emissiveIntensity: 3.0 }),
};

/** Slightly varied foliage tints so the forest isn't one flat mass. */
export const FOLIAGE_VARIANTS = [0x232a26, 0x1e2622, 0x2a312b, 0x1a211d].map((color, i) => {
  const m = M.foliage.clone();
  m.name = `foliage-${i}`;
  m.color = new THREE.Color(color);
  return m;
});
