import * as THREE from "three";

/**
 * In-scene name tags and transient heart bars drawn as sprites over tributes.
 * Kept as WebGL sprites (not DOM overlays) and sized to constant CSS pixel height on screen.
 */

/** Heart counts shown briefly over a tribute when hurt or healed. */
export interface HeartChange {
  readonly had: number;
  readonly has: number;
  readonly of: number;
}

/** Options for `makeTags`. */
export interface TagsOptions {
  readonly parent: THREE.Object3D;
  /** Font family for tribute name tags (default `"Antonio"`). */
  readonly font?: string;
  /** Orbs smaller than this screen radius (CSS pixels) wear their name tag (default 34). */
  readonly below?: number;
  /** World vertical clearance above the orb's top, metres (default 0.12). */
  readonly over?: number;
}

/** Manager for per-tribute name tags and hurt-heart sprites. */
export interface Tags {
  readonly group: THREE.Group;
  add(id: string, name: string, accent: string): void;
  remove(id: string): void;
  clear(): void;
  place(id: string, middle: THREE.Vector3, radius: number): void;
  hide(id: string, on?: boolean): void;
  calm(id: string): void;
  hurt(id: string, hearts: HeartChange): void;
  update(dt: number, camera: THREE.Camera, height: number): void;
  dispose(): void;
}

interface SpriteCard {
  readonly sprite: THREE.Sprite;
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D | null;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.SpriteMaterial;
}

interface TagEntry {
  readonly id: string;
  readonly name: string;
  readonly accent: string;
  readonly tag: SpriteCard;
  readonly hearts: SpriteCard;
  readonly at: THREE.Vector3;
  radius: number;
  hidden: boolean;
  shown: number;
  hurt: { t: number; readonly had: number; readonly has: number; readonly of: number; drawn: "going" | "gone" | null } | null;
}

const TAG = { w: 512, h: 96, px: 15 } as const;
const HEARTS = { w: 384, h: 128, px: 26 } as const;

function sprite(w: number, h: number): SpriteCard {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const s = new THREE.Sprite(material);
  s.renderOrder = 30;
  s.userData.noAO = s.userData.noRays = true;
  return { sprite: s, canvas, g: canvas.getContext("2d"), texture, material };
}

/** Draws a heart `size` wide centred at `(x, y)`. */
function heart(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 2;
  g.beginPath();
  g.moveTo(x, y + s * 0.82);
  g.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.8, y - s * 1.15, x, y - s * 0.38);
  g.bezierCurveTo(x + s * 0.8, y - s * 1.15, x + s * 1.5, y - s * 0.1, x, y + s * 0.82);
  g.closePath();
}

/** Builds a sprite manager for tribute name tags and transient heart bars. */
export function makeTags({ parent, font = "Antonio", below = 34, over = 0.12 }: TagsOptions): Tags {
  const group = new THREE.Group();
  group.name = "tags";
  parent.add(group);
  const tags = new Map<string, TagEntry>();

  function drawName(t: TagEntry): void {
    const { g } = t.tag;
    if (!g) return;
    const { w, h } = TAG;
    g.clearRect(0, 0, w, h);
    g.font = `600 52px ${font}, 'Arial Narrow', sans-serif`;
    g.textBaseline = "middle";
    const text = t.name.toUpperCase().split("").join("  ");
    const tw = g.measureText(text).width;
    const x0 = (w - tw - 44) / 2 + 44;
    g.shadowColor = "rgba(0,0,0,0.9)";
    g.shadowBlur = 12;
    for (let i = 0; i < 2; i++) {
      g.fillStyle = "#f1e6cf";
      g.fillText(text, x0, h / 2 + 3);
    }
    g.fillStyle = t.accent;
    g.beginPath();
    g.moveTo(x0 - 30, h / 2 - 15);
    g.lineTo(x0 - 15, h / 2);
    g.lineTo(x0 - 30, h / 2 + 15);
    g.lineTo(x0 - 45, h / 2);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    t.tag.texture.needsUpdate = true;
  }

  function drawHearts(t: TagEntry, lit: number, going: number, of: number): void {
    const { g } = t.hearts;
    if (!g) return;
    const { w, h } = HEARTS;
    g.clearRect(0, 0, w, h);
    const size = 64;
    const gap = 84;
    const x0 = w / 2 - ((of - 1) * gap) / 2;
    for (let i = 0; i < of; i++) {
      heart(g, x0 + i * gap, h / 2, size);
      g.shadowColor = "rgba(0,0,0,0.85)";
      g.shadowBlur = 14;
      if (i < lit) {
        g.fillStyle = "#e6b455";
        g.fill();
      } else if (i < lit + going) {
        g.fillStyle = "#e2452f";
        g.fill();
      } else {
        g.fillStyle = "rgba(12,8,8,0.55)";
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = 5;
        g.strokeStyle = "#b8924a";
        g.stroke();
      }
      g.shadowBlur = 0;
    }
    t.hearts.texture.needsUpdate = true;
  }

  const api: Tags = {
    add(id, name, accent) {
      api.remove(id);
      const t: TagEntry = {
        id,
        name,
        accent,
        tag: sprite(TAG.w, TAG.h),
        hearts: sprite(HEARTS.w, HEARTS.h),
        at: new THREE.Vector3(),
        radius: 0.25,
        hidden: false,
        shown: 0,
        hurt: null,
      };
      t.tag.sprite.visible = t.hearts.sprite.visible = false;
      group.add(t.tag.sprite, t.hearts.sprite);
      tags.set(id, t);
      drawName(t);
      document.fonts?.load(`600 52px ${font}`).then(() => { if (tags.get(id) === t) drawName(t); }).catch(() => {});
    },
    remove(id) {
      const t = tags.get(id);
      if (!t) return;
      for (const s of [t.tag, t.hearts]) {
        group.remove(s.sprite);
        s.texture.dispose();
        s.material.dispose();
      }
      tags.delete(id);
    },
    group,
    clear() {
      for (const id of [...tags.keys()]) api.remove(id);
    },
    place(id, middle, radius) {
      const t = tags.get(id);
      if (t) {
        t.at.copy(middle);
        t.radius = radius;
      }
    },
    hide(id, on = true) {
      const t = tags.get(id);
      if (t) t.hidden = on;
    },
    calm(id) {
      const t = tags.get(id);
      if (t) t.hurt = null;
    },
    hurt(id, { had, has, of }) {
      const t = tags.get(id);
      if (!t) return;
      t.hurt = { t: 0, had, has, of, drawn: null };
    },
    update(dt, camera, height) {
      const fov = "fov" in camera && typeof camera.fov === "number" ? camera.fov : 40;
      const perMetre = height / 2 / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
      for (const t of tags.values()) {
        const dist = Math.max(0.1, camera.position.distanceTo(t.at));
        const px = (t.radius * perMetre) / dist;
        const metre = dist / perMetre;
        const want = !t.hidden && px < below ? 1 : 0;
        t.shown += (want - t.shown) * (1 - Math.exp(-dt * 8));
        const s = t.tag.sprite;
        s.visible = t.shown > 0.02;
        if (s.visible) {
          s.material.opacity = t.shown;
          s.scale.set(TAG.px * (TAG.w / TAG.h) * metre, TAG.px * metre, 1);
          s.position.copy(t.at).setY(t.at.y + t.radius + over + TAG.px * 0.9 * metre);
        }
        const hs = t.hearts.sprite;
        if (t.hurt) {
          const H = t.hurt;
          H.t += dt;
          const stage = H.t < 0.9 ? "going" : "gone";
          if (H.drawn !== stage) {
            drawHearts(t, H.has, stage === "going" ? H.had - H.has : 0, H.of);
            H.drawn = stage;
          }
          const a = Math.min(1, H.t / 0.15) * (1 - Math.min(1, Math.max(0, (H.t - 2.3) / 0.5)));
          const tall = Math.max(HEARTS.px * metre, t.radius * 0.5);
          const pop = 1 + 0.25 * Math.exp(-H.t * 7);
          hs.visible = true;
          hs.material.opacity = a;
          hs.scale.set(tall * (HEARTS.w / HEARTS.h) * pop, tall * pop, 1);
          hs.position.copy(t.at).setY(t.at.y + t.radius + 0.2 + tall * 0.6 + (s.visible ? TAG.px * 1.6 * metre : 0));
          if (H.t > 2.8) {
            t.hurt = null;
            hs.visible = false;
          }
        } else {
          hs.visible = false;
        }
      }
    },
    dispose() {
      api.clear();
      parent.remove(group);
    },
  };
  return api;
}
