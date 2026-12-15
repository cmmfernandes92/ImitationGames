import type { SectorId } from "@ig/hunger-games/contract";
import * as THREE from "three";
import { askSky } from "../../../../../stage/kit/skies.ts";
import { CLEAR, SECTORS } from "../../../board/geometry.ts";
import { hexOutline } from "../../../board/recipes/slots.ts";
import { makeClosure } from "./closure.ts";
import { buildFieldGround } from "./ground.ts";
import { createFieldHours } from "./hours.ts";
import { resolveBoard, type FieldLayout, type FieldLayoutSource } from "./layout.ts";
import { createFieldOrbs } from "./orbs.ts";
import { buildGuides, buildHexBorders, buildSurround } from "./overlays.ts";
import { makeSwarms } from "./swarms.ts";
import type {
  ArenaField,
  FieldContext,
  FieldHome,
  FieldKeyAction,
  FieldMap,
  FieldMapCell,
  FieldOptions,
  FieldOrbEntry,
  FieldPost,
  FieldShot,
  FieldUpdate,
} from "./types.ts";
import { buildFieldViews, createDetailTiers } from "./views.ts";

/**
 * Full-size 37-hex Hunger Games arena field: Cornucopia marble plinth and horn, six six-hex biome sectors,
 * Capitol gold hex borders, marble apron and geodesic dome screen, loot pods, cast tribute orbs with screen-size
 * sphere detail tiers, sector-closure raymarched fog, tracker jacker swarms, and time-of-day HDR skies.
 */

export type {
  ArenaField,
  FieldContext,
  FieldHome,
  FieldKeyAction,
  FieldMap,
  FieldMapCell,
  FieldOptions,
  FieldOrbEntry,
  FieldPost,
  FieldShot,
  FieldUpdate,
};

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Builds the full-size 37-hex Hunger Games arena field from a layout source and options. */
export function createField(ctx: FieldContext, source: FieldLayoutSource = {}, options: FieldOptions = {}): ArenaField {
  const resolved = resolveBoard(source);
  const L: FieldLayout = {
    ...resolved,
    ...(options.orbs !== undefined ? { orbs: options.orbs === "none" ? [] : options.orbs } : {}),
    ...(options.focus !== undefined ? { focus: options.focus } : {}),
    ...(resolved.screen && options.domeRadius !== undefined ? { screen: { ...resolved.screen, radius: options.domeRadius } } : {}),
  };
  for (const t of Object.values(L.times)) if (t.picture) askSky(t.picture.url);

  const S = L.hex.size;
  const warnings: string[] = [];
  const scene = new THREE.Scene();
  scene.name = `field-${L.name}`;
  const sceneFog = new THREE.FogExp2(0x000000, 0.004);
  scene.fog = sceneFog;

  const focus: readonly SectorId[] = L.focus === "all" ? [...SECTORS] : L.focus;
  const ground = buildFieldGround({ layout: L, focus, alphaToCoverage: options.alphaToCoverage, scene, warnings });
  const { hexes, byKey, sectors, plinth, mirror, cornucopia, pods, hexAt, landAt, heightAt, standAt, slotPoint, cornerPoint } = ground;

  // ---------- borders, surround, guides, and tribute orbs ----------
  const outline = hexOutline(S);
  const border = buildHexBorders({ layout: L, hexes, outline, landAt, scene });
  const surround = buildSurround({ layout: L, hexes, outline, scene });
  const guides = buildGuides({ hexes, focus, hexSize: S, heightAt, scene });
  const fieldOrbs = createFieldOrbs({ layout: L, cast: options.cast, hexes, byKey, focus, sectors, mirror, scene, hexAt, standAt, slotPoint });
  const orbs = fieldOrbs.entries;

  // ---------- closures, sky/lights, and tracker jacker swarms ----------
  const closure = makeClosure({
    size: S,
    radius: L.screen?.radius ?? S * 6.6,
    seed: L.seed,
    heightAt,
    ...(options.fogScale !== undefined ? { scale: options.fogScale } : {}),
    ...L.closure,
  });
  if (options.closed) closure.set(options.closed);
  const post: FieldPost = {
    exposure: L.times[L.time]!.exposure,
    bloom: L.post.bloom,
    grade: L.post.grade,
    hexFog: closure.fog,
  };
  const hours = createFieldHours({ ctx, layout: L, scene, sceneFog, hexes, focus, sectors, cornucopia, plinth, mirror, closure, post, warnings });

  const swarms = makeSwarms({ seed: L.seed, ...L.muttations });
  scene.add(swarms.group);
  const trial: { eye: THREE.Camera | null; orbs: Map<string, { orb: FieldOrbEntry; home: THREE.Vector3; push: THREE.Vector3 }> } = { eye: null, orbs: new Map() };
  swarms.onSting = (id, { from }) => {
    const h = trial.orbs.get(id);
    if (h) h.push.copy(h.home).sub(from).setY(0).normalize().multiplyScalar(0.14);
  };
  function tryMutts(): void {
    if (!trial.eye) return;
    const ahead = trial.eye.getWorldDirection(V(0, 0, 0));
    const to = V(0, 0, 0);
    let best = -Infinity;
    let o: FieldOrbEntry | null = null;
    for (const x of orbs.values()) {
      const d = to.copy(x.orb.group.position).sub(trial.eye.position).normalize().dot(ahead);
      if (d > best) {
        best = d;
        o = x;
      }
    }
    if (!o) return;
    if (swarms.state(o.id) === "stir") {
      for (const id of swarms.ids()) swarms.strike(id);
      return;
    }
    if (swarms.state(o.id) !== "gone") return;
    const home = o.orb.group.position.clone();
    trial.orbs.set(o.id, { orb: o, home, push: V(0, 0, 0) });
    swarms.stir(o.id, home);
  }
  hours.setTime(L.time);

  // ---------- cameras, minimap, and detail tiers ----------
  const { home, shots, look, map } = buildFieldViews({ layout: L, hexes, byKey, focus, skyDir: hours.skyDir, heightAt });
  const tier = createDetailTiers({ ctx, layout: L, sectors, byKey, orbs, orbSpheres: fieldOrbs.spheres });

  const T = L.tiers;
  let frame = 0;
  const lastView = V(0, 0.4, -1).normalize();
  const { screen } = hours;

  return {
    name: L.name,
    layout: L,
    warnings,
    scene,
    home,
    skyDir: hours.skyDir,
    post,
    hexes,
    sectors,
    cornucopia,
    plinth,
    orbs,
    pods,
    heightAt,
    hexAt,
    slotPoint,
    cornerPoint,
    setOrbs: fieldOrbs.setOrbs,
    setTributes: fieldOrbs.setOrbs,
    setPods: pods.set,
    carry: fieldOrbs.carry,
    mirror,
    showOrbs: fieldOrbs.showOrbs,
    times: hours.times,
    get time() { return hours.time; },
    setTime: hours.setTime,
    setGuides(on) {
      guides.group.visible = !!on;
      return guides.group.visible;
    },
    get guides() { return guides.group.visible; },
    lights: hours.lights,
    shots,
    look,
    map,
    screen,
    closure,
    swarms,
    preload: hours.preload,
    setClosed: (closed) => closure.set(closed),
    keys: {
      ...(screen && {
        h: { label: "light the dome", run: () => { screen.light({ toward: lastView }); } },
        j: { label: "all of it", run: () => { screen.light({ toward: lastView, share: 1 }); } },
      }),
      o: { label: "orbs on/off", run: () => { fieldOrbs.showOrbs(!fieldOrbs.shown); } },
      c: { label: "a night of closure", run: () => { closure.night(); } },
      t: { label: "tracker jackers: come, then sting", run: tryMutts },
      y: { label: "they leave", run: () => { swarms.leave(); } },
      v: {
        label: "close one more",
        run: () => {
          const free = SECTORS.filter((s) => !closure.nights[s]);
          if (free.length) closure.night(free[Math.floor(free.length / 2)]);
        },
      },
    },
    update({ dt, time: t, camera, height = typeof globalThis.innerHeight === "number" ? globalThis.innerHeight : 900 }) {
      for (const s of sectors.values()) s.update({ dt, ...(t !== undefined ? { t } : {}) });
      for (const o of orbs.values()) o.orb.update(dt);
      pods.update(dt);
      closure.update(dt);
      trial.eye = camera;
      swarms.update(dt);
      for (const [id, h] of trial.orbs) {
        h.push.multiplyScalar(Math.exp(-dt * 5));
        h.orb.orb.group.position.copy(h.home).add(h.push);
        if (swarms.state(id) === "gone") trial.orbs.delete(id);
      }
      if (screen) {
        camera.getWorldDirection(lastView).y = Math.max(0.28, lastView.y + 0.45);
        lastView.normalize();
        screen.update(dt);
      }
      const biggest = tier(camera, height);
      if (fieldOrbs.group.visible && ++frame % (biggest >= T.orb.mid ? T.shadows.near : T.shadows.far) === 0) ctx.invalidateShadows();
    },
    dispose() {
      for (const s of sectors.values()) s.dispose();
      plinth.dispose();
      border.dispose();
      surround.dispose();
      guides.dispose();
      cornucopia.dispose();
      closure.dispose();
      swarms.dispose();
      hours.dispose();
      pods.dispose();
      fieldOrbs.dispose();
      scene.environment = null;
    },
  };
}

export { CLEAR };
