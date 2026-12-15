import * as THREE from "three";
import { range, rng } from "../rng.ts";
import { leafTexture } from "./strip.ts";

/** Paints four quadrant scatters of fallen pine needles and twigs on a clear canvas (painted at load). */
export function litterTexture(seed = 1): THREE.CanvasTexture {
  const size = 512, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D, r = rng(seed * 311 + 3), half = size / 2;
  g.lineCap = "round";
  for (let q = 0; q < 4; q++) {
    const ox = (q % 2) * half, oy = Math.floor(q / 2) * half;
    const needles = 9 + Math.floor(r() * 8);
    for (let i = 0; i < needles; i++) {
      const a = r() * 6.28, d = half * 0.3 * Math.sqrt(r()), x = ox + half / 2 + Math.cos(a) * d, y = oy + half / 2 + Math.sin(a) * d;
      const way = r() * 6.28, open = range(r, 0.08, 0.3), long = half * range(r, 0.18, 0.3), shade = range(r, 0.75, 1.2);
      g.strokeStyle = `rgb(${Math.round(118 * shade)}, ${Math.round(78 * shade)}, ${Math.round(40 * shade)})`;
      g.lineWidth = 3.2;
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(way + side * open * 0.4) * long * 0.5, y + Math.sin(way + side * open * 0.4) * long * 0.5, x + Math.cos(way + side * open) * long, y + Math.sin(way + side * open) * long);
        g.stroke();
      }
      g.strokeStyle = "rgb(70, 48, 28)";
      g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(way) * 5, y - Math.sin(way) * 5); g.stroke();
    }
    if (q % 2 === 0) {
      const x = ox + half * range(r, 0.3, 0.7), y = oy + half * range(r, 0.3, 0.7), way = r() * 6.28, long = half * range(r, 0.2, 0.34);
      g.strokeStyle = "rgb(62, 46, 30)";
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(x - Math.cos(way) * long, y - Math.sin(way) * long);
      g.quadraticCurveTo(x + Math.cos(way + 1.5) * long * 0.15, y + Math.sin(way + 1.5) * long * 0.15, x + Math.cos(way) * long, y + Math.sin(way) * long);
      g.stroke();
    }
  }
  return leafTexture(canvas);
}

/** Polygon-offset cutout material for ground litter; `alphaToCoverage` defaults to true. */
export function litterMaterial(map: THREE.Texture, name = "litter", { alphaToCoverage = true }: { readonly alphaToCoverage?: boolean } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name, map, alphaTest: 0.4, alphaToCoverage, side: THREE.DoubleSide, roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  });
}
