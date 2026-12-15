import { h, type ComponentChild } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { StageView } from "../../presentation.ts";
import { boardHexes, SECTOR_COMPASS_NAMES, type HexRole } from "../board/geometry.ts";
import { resolveBoard } from "../places/arena/field/layout.ts";
import { HUNGER_GAMES_DOME_FIELD } from "../places/arena/field/layouts.ts";
import { COLOURS } from "../places/arena/sectors/plain.ts";
import { fitMap, treasureMapSvg, type MapFit } from "./treasure-map.ts";

/**
 * The Hunger Games arena minimap: one opaque, square canvas in the top-right corner. The board is drawn once as an
 * old treasure map (treasure-map.ts); over it, the camera as a red ink dot with a wedge toward where it looks.
 * Redraws only when the camera has moved enough to show, sampled every few frames; nothing moves as DOM.
 */

const SIZE_PX = 220;
const EVERY_FRAMES = 4;
const CORNUCOPIA_GOLD = "#c9a54a";
/** Until the map's picture has loaded: the parchment's own colour. */
const PARCHMENT = "#e2cf9f";

export interface MinimapCell {
  readonly key: string;
  readonly centre: readonly [number, number];
  readonly group: string;
  /** The sector's look (`forest`, `mountains`…), or null for the Cornucopia. */
  readonly kind: string | null;
  readonly role: HexRole;
  readonly colour: string;
  readonly label: string;
}

export interface MinimapData {
  readonly size: number;
  readonly cells: readonly MinimapCell[];
}

/** Builds the arena minimap's 37 hex cells from the module's own board geometry and field layout. */
export function buildArenaMap(): MinimapData {
  const layout = resolveBoard(HUNGER_GAMES_DOME_FIELD);
  const size = layout.hex.size;
  const hexes = boardHexes(size);
  return {
    size,
    cells: hexes.map((hex) => ({
      key: hex.key,
      centre: hex.centre,
      group: hex.sector ?? "C",
      kind: hex.sector ? layout.sectors[hex.sector].kind : null,
      role: hex.role,
      colour: hex.sector ? (COLOURS[layout.sectors[hex.sector].kind] ?? COLOURS.plain!) : CORNUCOPIA_GOLD,
      label: hex.sector
        ? `${hex.key} · ${SECTOR_COMPASS_NAMES[hex.sector]}: ${layout.sectors[hex.sector].kind}, ${hex.role}`
        : `${hex.key} · the Cornucopia`,
    })),
  };
}

let cachedMap: MinimapData | undefined;
function arenaMap(): MinimapData {
  return (cachedMap ??= buildArenaMap());
}

interface MinimapGeometry {
  readonly width: number;
  readonly dpr: number;
  readonly size: number;
  readonly fit: MapFit;
}

function prepareGeometry(map: MinimapData, dpr: number): MinimapGeometry {
  const width = Math.round(SIZE_PX * dpr);
  return { width, dpr, size: map.size, fit: fitMap(map.cells, map.size, width) };
}

function groundTarget(view: StageView, hexSize: number): { readonly x: number; readonly z: number } | null {
  const { position: p, direction: d } = view;
  const hLen = Math.hypot(d.x, d.z);
  if (hLen < 1e-4) return null;
  const t = d.y < -0.05 ? Math.min(Math.max(p.y / -d.y, 1), hexSize * 8) : hexSize * 2.5;
  return { x: p.x + d.x * t, z: p.z + d.z * t };
}

/** Quantized redraw signature for `view`; redraws are skipped while this stays unchanged. */
export function viewSignature(view: StageView | null, hexSize = arenaMap().size): string {
  if (!view) return "none";
  const target = groundTarget(view, hexSize);
  const tx = target ? target.x : view.position.x;
  const tz = target ? target.z : view.position.z;
  const fov = Math.round(view.fov);
  const aspect = Math.round(view.aspect * 20);
  return `${[view.position.x, view.position.z, tx, tz].map((v) => Math.round(v * 4)).join(",")}|${fov}|${aspect}`;
}

/** The map (its picture once loaded, else bare parchment), then the camera over it in red ink. */
function drawMinimap(g: CanvasRenderingContext2D, geom: MinimapGeometry, view: StageView | null, picture: CanvasImageSource | null): void {
  const { width, dpr, fit } = geom;
  if (picture) g.drawImage(picture, 0, 0, width, width);
  else {
    g.fillStyle = PARCHMENT;
    g.fillRect(0, 0, width, width);
  }
  if (!view) return;
  const [cx, cy] = fit.toMap(view.position.x, view.position.z);
  const target = groundTarget(view, geom.size);
  if (target) {
    const [tx, ty] = fit.toMap(target.x, target.z);
    const a = Math.atan2(ty - cy, tx - cx);
    const half = Math.min(((view.fov * Math.PI) / 360) * view.aspect, Math.PI * 0.48);
    const reach = Math.max(18 * dpr, Math.min(Math.hypot(tx - cx, ty - cy) * 1.15, width * 0.45));
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, reach, a - half, a + half);
    g.closePath();
    g.fillStyle = "rgba(139,29,29,0.16)";
    g.fill();
    g.strokeStyle = "rgba(92,22,18,0.75)";
    g.lineWidth = 1 * dpr;
    g.stroke();
    g.beginPath();
    g.arc(tx, ty, 2.2 * dpr, 0, Math.PI * 2);
    g.fillStyle = "#5c1612";
    g.fill();
  }
  g.beginPath();
  g.arc(cx, cy, 4 * dpr, 0, Math.PI * 2);
  g.fillStyle = "#8b1d1d";
  g.fill();
  g.strokeStyle = "#f3ead8";
  g.lineWidth = 1.5 * dpr;
  g.stroke();
}

/** Draws the arena minimap (and camera wedge, when `view` is present) onto `g`: bare parchment without `picture`. */
export function drawArenaMinimap(g: CanvasRenderingContext2D, view: StageView | null, dpr = 1, picture: CanvasImageSource | null = null): void {
  drawMinimap(g, prepareGeometry(arenaMap(), dpr), view, picture);
}

/** The treasure map's picture, `width` pixels square: loads once, then calls `ready`. */
function loadPicture(map: MinimapData, width: number, ready: (picture: HTMLImageElement) => void): void {
  if (typeof Image !== "function") return;
  const picture = new Image(width, width);
  picture.onload = () => ready(picture);
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(treasureMapSvg(map.cells, map.size, width))}`;
}

export interface HungerGamesMinimapProps {
  readonly view?: (() => StageView | null) | undefined;
  readonly away: boolean;
}

/** Opaque top-right minimap canvas tracking the stage camera without moving any DOM elements. */
export function HungerGamesMinimap({ view, away }: HungerGamesMinimapProps): ComponentChild {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const awayRef = useRef(away);
  awayRef.current = away;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.getContext !== "function") return;
    const g = canvas.getContext("2d", { alpha: false }) ?? canvas.getContext("2d");
    if (!g) return;

    const dpr = typeof devicePixelRatio === "number" ? Math.min(2, devicePixelRatio || 1) : 1;
    const map = arenaMap();
    const geom = prepareGeometry(map, dpr);
    canvas.width = geom.width;
    canvas.height = geom.width;

    let picture: HTMLImageElement | null = null;
    let lastSig = "";
    let gone = false;
    const refresh = (): void => {
      const current = viewRef.current?.() ?? null;
      const sig = viewSignature(current, geom.size);
      if (sig === lastSig) return;
      lastSig = sig;
      drawMinimap(g, geom, current, picture);
    };
    loadPicture(map, geom.width, (loaded) => {
      if (gone) return;
      picture = loaded;
      lastSig = "";
      refresh();
    });

    refresh();
    if (typeof requestAnimationFrame !== "function") return;

    let frame = 0;
    let rafId = 0;
    const tick = (): void => {
      rafId = requestAnimationFrame(tick);
      if (++frame % EVERY_FRAMES !== 0) return;
      if (awayRef.current) return;
      refresh();
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      gone = true;
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    };
  }, []);

  return h("canvas", {
    ref: canvasRef,
    class: away ? "hg-minimap away" : "hg-minimap",
    "aria-hidden": "true",
  });
}
