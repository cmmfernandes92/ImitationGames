import { defineRecipe } from "../../../assets/recipe.ts";
import { rng } from "../rng.ts";
import { blotches, finish, grain, surface } from "./canvas.ts";

/** Full moon: maria, crater rings, limb darkening. */
function paintMoonSurface({ size = 512, seed = 1 } = {}) {
  const r = rng(seed);
  const { c, x } = surface(size);
  x.fillStyle = "#d8dbe0";
  x.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {              // maria
    const px = r() * size, py = r() * size;
    const rad = size * (0.06 + r() * 0.16);
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, "rgba(150,156,168,0.55)");
    g.addColorStop(1, "rgba(150,156,168,0)");
    x.fillStyle = g;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 90; i++) {              // craters
    const px = r() * size, py = r() * size;
    const rad = size * (0.004 + r() * 0.03);
    x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2);
    x.fillStyle = `rgba(120,126,138,${0.1 + r() * 0.22})`;
    x.fill();
    x.beginPath(); x.arc(px - rad * 0.18, py - rad * 0.18, rad * 0.86, 0, Math.PI * 2);
    x.strokeStyle = "rgba(255,255,255,0.22)";
    x.lineWidth = Math.max(0.6, rad * 0.16);
    x.stroke();
  }
  grain(r, x, size, 0.05, 0.05);
  return finish(c);
}

/** Coarse woven cloth: two-direction weave and wear. */
function paintWeave({ size = 256, tint = "#6a6258", pitch = 5, seed = 1 } = {}) {
  const r = rng(seed);
  const { c, x } = surface(size);
  x.fillStyle = tint;
  x.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += pitch) {
    x.fillStyle = `rgba(0,0,0,${0.18 + r() * 0.1})`;
    x.fillRect(0, y, size, 1.4);
  }
  for (let xx = 0; xx < size; xx += pitch) {
    x.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.05})`;
    x.fillRect(xx, 0, 1.2, size);
  }
  blotches(r, x, size, 10, size * 0.2, 0.15);
  grain(r, x, size, 0.06, 0.08);
  return finish(c, { repeat: 3 });
}

/** Needle-mottled break-up for bark and foliage. */
function paintNeedles({ size = 256, tint = "#8f948e", seed = 1 } = {}) {
  const r = rng(seed);
  const { c, x } = surface(size);
  x.fillStyle = tint;
  x.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const px = r() * size, py = r() * size;
    const l = 3 + r() * 7, a = r() * Math.PI;
    x.strokeStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},0.10)`;
    x.lineWidth = 1.2;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return finish(c, { repeat: 2 });
}

export const moonSurface = defineRecipe("kit/moon-surface", paintMoonSurface);
export const weave = defineRecipe("kit/weave", paintWeave);
export const needles = defineRecipe("kit/needles", paintNeedles);
