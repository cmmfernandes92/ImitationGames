import * as THREE from "three";
import { itemMaterials, makeArrow, makeItem, type ItemKind, type ItemMaterials } from "../../props/items/index.ts";

/**
 * Floating items held beside tribute orbs and standalone loose items (pod reveals, fallen spoils, arrows in flight).
 */

/** Kind of any loose or held item, including flight arrows. */
export type HeldKind = ItemKind | "arrow";

/** Pose of a floating item relative to its orb holder. */
export type HeldPose = "side" | "front" | "raised";

/** Fit box for a loose item displayed out of a pod or lying on the ground (metres). */
export interface LooseFit {
  readonly height: number;
  readonly width: number;
  readonly lying?: boolean;
}

/** Live orb holder handle passed to `HeldItems.set`. */
export interface ItemHolder {
  readonly middle: THREE.Vector3;
  readonly radius: number;
  facing(): number;
}

/** A standalone item group with its middle at the origin and front along +z. */
export interface LooseItem {
  readonly group: THREE.Group;
  readonly kind: HeldKind;
  dispose(): void;
}

/** Manager for tribute-held floating items and loose arena items. */
export interface HeldItems {
  loose(kind: HeldKind, fit?: LooseFit | null): LooseItem;
  set(id: string, holder: ItemHolder, kinds: readonly ItemKind[]): void;
  of(id: string): ItemKind[];
  item(id: string, kind: ItemKind): LooseItem | null;
  pose(id: string, kind: ItemKind, name: HeldPose): void;
  drop(id: string, kind: ItemKind): void;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}

interface HeldSpec {
  readonly size: number;
  readonly options?: Readonly<Record<string, unknown>>;
  readonly turn: readonly [number, number, number];
}

interface ShownSpec {
  readonly options: Readonly<Record<string, unknown>>;
  readonly turn: readonly [number, number, number];
}

interface HeldEntry {
  readonly item: LooseItem;
  pose: HeldPose;
  t: number;
  grow: number;
  fresh: boolean;
}

/** How each item is held: size (metres) and Euler turn bringing its front to +z and top to +y. */
const HELD: Readonly<Record<HeldKind, HeldSpec>> = {
  knife: { size: 0.36, options: { tilt: 0 }, turn: [0, Math.PI / 2, 0] },
  spear: { size: 0.95, options: { tilt: 0 }, turn: [0, -Math.PI / 2, 0] },
  bow: { size: 0.62, options: { lean: 0, quiver: false }, turn: [0, Math.PI / 2, 0] },
  spyglass: { size: 0.3, options: { tilt: 0, rest: false }, turn: [0, Math.PI / 2, 0] },
  food: { size: 0.3, options: {}, turn: [0, 0.5, 0] },
  medicine: { size: 0.3, options: {}, turn: [0, 0.4, 0] },
  armour: { size: 0.34, options: {}, turn: [0, 0, 0] },
  trap: { size: 0.36, options: {}, turn: [0.5, 0, 0] },
  arrow: { size: 0.42, turn: [0, -Math.PI / 2, 0] },
};

/** How each item is turned when revealed from a pod so its telling face looks along +z. */
const SHOWN: Readonly<Record<ItemKind, ShownSpec>> = {
  food: { options: {}, turn: [0.12, 0.35, 0] },
  medicine: { options: {}, turn: [0.08, 0.35, 0] },
  knife: { options: { tilt: 0 }, turn: [0, 0, 0.6] },
  spear: { options: { tilt: 0 }, turn: [0, 0, 0.75] },
  bow: { options: {}, turn: [0, 0, 0] },
  armour: { options: {}, turn: [0.05, 0.25, 0] },
  trap: { options: {}, turn: [0.55, 0.3, 0] },
  spyglass: { options: { tilt: 0.25, rest: false }, turn: [0, 0.6, 0.15] },
};

/** Held-item offsets `[right, up, ahead]` in orb radii and nose-up pitch (radians). */
const POSES: Readonly<Record<HeldPose, { readonly at: readonly [number, number, number]; readonly tip: number }>> = {
  side: { at: [1.75, 0.05, 0.25], tip: 0 },
  front: { at: [0.75, 0.0, 1.5], tip: 0 },
  raised: { at: [0.3, -0.1, 1.45], tip: 0.08 },
};

/** Creates the arena's held- and loose-item manager attached under `parent`. */
export function makeHeld({ parent }: { readonly parent: THREE.Object3D }): HeldItems {
  const group = new THREE.Group();
  group.name = "held";
  parent.add(group);
  let materials: ItemMaterials | null = null;
  const holders = new Map<string, { holder: ItemHolder; readonly items: Map<ItemKind, HeldEntry> }>();
  const going: HeldEntry[] = [];

  function buildLoose(kind: HeldKind, fit: LooseFit | null = null): LooseItem {
    const spec: { readonly size?: number; readonly options?: Readonly<Record<string, unknown>>; readonly turn: readonly [number, number, number] } | undefined =
      fit?.lying
        ? { options: {}, turn: [0, 0, 0] }
        : fit
          ? kind === "arrow"
            ? undefined
            : SHOWN[kind]
          : HELD[kind];
    if (!spec) throw new Error(`held: no way to ${fit ? "show" : "hold"} "${kind}"`);
    materials ??= itemMaterials({ seed: 5 });
    const made =
      kind === "arrow"
        ? makeArrow({ ...(spec.size !== undefined ? { size: spec.size } : {}), materials })
        : makeItem(kind, { size: spec.size ?? 1, materials, ...spec.options });
    const box = new THREE.Box3().setFromObject(made.group);
    const mid = box.getCenter(new THREE.Vector3());
    made.group.position.sub(mid);
    const turned = new THREE.Group();
    turned.rotation.set(spec.turn[0], spec.turn[1], spec.turn[2]);
    turned.add(made.group);
    if (fit) {
      const seen = new THREE.Box3().setFromObject(turned).getSize(new THREE.Vector3());
      turned.scale.setScalar(Math.min(fit.height / seen.y, fit.width / Math.max(seen.x, 1e-3)));
      turned.position.sub(new THREE.Box3().setFromObject(turned).getCenter(new THREE.Vector3()));
    }
    const g = new THREE.Group();
    g.name = `held-${kind}`;
    g.add(turned);
    return {
      group: g,
      kind,
      dispose() {
        g.removeFromParent();
        made.dispose();
      },
    };
  }

  const _right = new THREE.Vector3();
  const _ahead = new THREE.Vector3();
  const _want = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();

  function settle(entry: HeldEntry, H: ItemHolder, dt: number, index: number): void {
    const p = POSES[entry.pose];
    const r = H.radius;
    const yaw = H.facing();
    _ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    _right.set(-_ahead.z, 0, _ahead.x);
    const side = index % 2 ? -1 : 1;
    entry.t += dt;
    _want.copy(H.middle).addScaledVector(_right, p.at[0] * r * side).addScaledVector(_ahead, p.at[2] * r);
    _want.y += p.at[1] * r + Math.sin(entry.t * 1.7 + index) * 0.012;
    const g = entry.item.group;
    if (entry.fresh) {
      g.position.copy(_want);
      entry.fresh = false;
    } else {
      g.position.lerp(_want, 1 - Math.exp(-dt * 9));
    }
    const turn = yaw + Math.sin(entry.t * 0.6 + index * 2) * 0.05;
    g.quaternion.slerp(_q.setFromEuler(_e.set(-p.tip, turn, 0, "YXZ")), 1 - Math.exp(-dt * 7));
  }

  const api: HeldItems = {
    loose(kind, fit = null) {
      const item = buildLoose(kind, fit);
      group.add(item.group);
      return item;
    },
    set(id, holder, kinds) {
      const mine = holders.get(id) ?? { holder, items: new Map<ItemKind, HeldEntry>() };
      mine.holder = holder;
      holders.set(id, mine);
      for (const kind of [...mine.items.keys()]) if (!kinds.includes(kind)) api.drop(id, kind);
      for (const kind of kinds) {
        if (mine.items.has(kind)) continue;
        const item = api.loose(kind);
        item.group.scale.setScalar(0.001);
        mine.items.set(kind, { item, pose: "side", t: Math.random() * 6, grow: 0, fresh: true });
      }
    },
    of: (id) => [...(holders.get(id)?.items.keys() ?? [])],
    item: (id, kind) => holders.get(id)?.items.get(kind)?.item ?? null,
    pose(id, kind, name) {
      const e = holders.get(id)?.items.get(kind);
      if (e) e.pose = name;
    },
    drop(id, kind) {
      const mine = holders.get(id);
      const e = mine?.items.get(kind);
      if (!e) return;
      mine?.items.delete(kind);
      going.push(e);
    },
    clear() {
      for (const mine of holders.values()) for (const e of mine.items.values()) e.item.dispose();
      for (const e of going) e.item.dispose();
      holders.clear();
      going.length = 0;
    },
    update(dt) {
      for (const mine of holders.values()) {
        let i = 0;
        for (const e of mine.items.values()) {
          settle(e, mine.holder, dt, i++);
          if (e.grow < 1) {
            e.grow = Math.min(1, e.grow + dt / 0.45);
            const k = e.grow;
            e.item.group.scale.setScalar(Math.max(0.001, 1 - (1 - k) ** 3 + 0.12 * Math.sin(k * Math.PI)));
          }
        }
      }
      for (let i = going.length - 1; i >= 0; i--) {
        const e = going[i]!;
        e.grow -= dt / 0.3;
        e.item.group.scale.setScalar(Math.max(0.001, e.grow));
        if (e.grow <= 0) {
          e.item.dispose();
          going.splice(i, 1);
        }
      }
    },
    dispose() {
      api.clear();
      materials?.dispose();
      parent.remove(group);
    },
  };
  return api;
}
