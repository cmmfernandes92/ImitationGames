import * as THREE from "three";
import { stoneMat } from "../../../../stage/kit/builder.ts";
import { RECIPES } from "../../../../stage/kit/materials.ts";
import {
  chiselledStone,
  cobbledStone,
  hewnStone,
  honedStone,
  patinaBronze,
  weatheredStone,
  weave,
  type ChiselledOptions,
  type HonedOptions,
  type PatinaOptions,
} from "../../../../stage/kit/textures.ts";

/**
 * Room material builder supporting all sandbox material kinds (`honed`, `patina`, `chiselled`, `weathered` with
 * `metal`, `hewn`, `cobbled`, `cloth`, `plain`, `glow`) on top of the kit's `RECIPES` defaults and texture recipes.
 */

type Rgb = readonly [number, number, number];
type RawRecipe = Readonly<Record<string, unknown>>;

export interface RoomMaterials {
  readonly materials: Readonly<Record<string, THREE.MeshStandardMaterial>>;
  dispose(): void;
}

function buildOne(name: string, o: RawRecipe): THREE.MeshStandardMaterial {
  const kind = o.kind as string;
  switch (kind) {
    case "hewn":
      return stoneMat(name, hewnStone({ rows: o.rows as number, tint: o.tint as Rgb, seed: o.seed as number }), o.tile as number, {
        tone: true,
        ...(o.bump !== undefined ? { bump: o.bump as number } : {}),
        ...(o.rough !== undefined ? { rough: o.rough as number } : {}),
      });
    case "weathered":
      return stoneMat(
        name,
        weatheredStone({
          tint: o.tint as Rgb,
          seed: o.seed as number,
          grain: o.grain as "v" | "h",
          ...(o.contrast !== undefined ? { contrast: o.contrast as number } : {}),
          ...(o.dust !== undefined ? { dust: o.dust as number } : {}),
          ...(o.pits !== undefined ? { pits: o.pits as number } : {}),
        }),
        o.tile as number,
        {
          tone: true,
          ...(o.bump !== undefined ? { bump: o.bump as number } : {}),
          ...(o.rough !== undefined ? { rough: o.rough as number } : {}),
          ...(o.metal !== undefined ? { metal: o.metal as number } : {}),
        },
      );
    case "cobbled":
      return stoneMat(
        name,
        cobbledStone({
          cells: o.cells as number,
          tint: o.tint as Rgb,
          seed: o.seed as number,
          ...(o.joint !== undefined ? { joint: o.joint as number } : {}),
          ...(o.spread !== undefined ? { spread: o.spread as number } : {}),
          ...(o.grit !== undefined ? { grit: o.grit as number } : {}),
        }),
        o.tile as number,
        {
          tone: true,
          ...(o.bump !== undefined ? { bump: o.bump as number } : {}),
          ...(o.rough !== undefined ? { rough: o.rough as number } : {}),
        },
      );
    case "chiselled":
      return stoneMat(
        name,
        chiselledStone({
          ...(o.size !== undefined ? { size: o.size as number } : {}),
          ...(o.tint !== undefined ? { tint: o.tint as Rgb } : {}),
          ...(o.seed !== undefined ? { seed: o.seed as number } : {}),
          ...(o.marks !== undefined ? { marks: o.marks as number } : {}),
          ...(o.cut !== undefined ? { cut: o.cut as number } : {}),
          ...(o.streaks !== undefined ? { streaks: o.streaks as number } : {}),
          ...(o.contrast !== undefined ? { contrast: o.contrast as number } : {}),
        } satisfies ChiselledOptions),
        o.tile as number,
        {
          tone: true,
          ...(o.bump !== undefined ? { bump: o.bump as number } : {}),
          ...(o.rough !== undefined ? { rough: o.rough as number } : {}),
        },
      );
    case "honed": {
      const tex = honedStone({
        ...(o.size !== undefined ? { size: o.size as number } : {}),
        ...(o.tint !== undefined ? { tint: o.tint as Rgb } : {}),
        ...(o.seed !== undefined ? { seed: o.seed as number } : {}),
        ...(o.mottle !== undefined ? { mottle: o.mottle as number } : {}),
        ...(o.speckle !== undefined ? { speckle: o.speckle as number } : {}),
        ...(o.veins !== undefined ? { veins: o.veins as number } : {}),
        ...(o.relief !== undefined ? { relief: o.relief as number } : {}),
      } satisfies HonedOptions);
      const tile = o.tile as number;
      for (const t of [tex.map, tex.rough, tex.normal]) t.repeat.set(1 / tile, 1 / tile);
      return new THREE.MeshStandardMaterial({
        name,
        map: tex.map,
        roughnessMap: tex.rough,
        normalMap: tex.normal,
        roughness: (o.rough as number | undefined) ?? 0.5,
        metalness: 0,
        vertexColors: true,
      });
    }
    case "patina": {
      const tex = patinaBronze({
        ...(o.size !== undefined ? { size: o.size as number } : {}),
        ...(o.seed !== undefined ? { seed: o.seed as number } : {}),
        ...(o.tint !== undefined ? { tint: o.tint as Rgb } : {}),
        ...(o.gold !== undefined ? { gold: o.gold as Rgb } : {}),
        ...(o.crackle !== undefined ? { crackle: o.crackle as number } : {}),
        ...(o.figure !== undefined ? { figure: o.figure as readonly [number, number] } : {}),
        ...(o.cloud !== undefined ? { cloud: o.cloud as number } : {}),
        ...(o.flakes !== undefined ? { flakes: o.flakes as number } : {}),
        ...(o.roughs !== undefined ? { rough: o.roughs as readonly [number, number] } : {}),
        ...(o.metals !== undefined ? { metal: o.metals as readonly [number, number] } : {}),
        ...(o.cut !== undefined ? { cut: o.cut as number } : {}),
        ...(o.run !== undefined ? { run: o.run as number } : {}),
        ...(o.fine !== undefined ? { fine: o.fine as number } : {}),
        ...(o.line !== undefined ? { line: o.line as readonly [number, number] } : {}),
      } satisfies PatinaOptions);
      const tile = o.tile as number;
      for (const t of [tex.map, tex.orm, tex.bump]) t.repeat.set(1 / tile, 1 / tile);
      return new THREE.MeshStandardMaterial({
        name,
        map: tex.map,
        roughnessMap: tex.orm,
        metalnessMap: tex.orm,
        bumpMap: tex.bump,
        bumpScale: (o.bump as number | undefined) ?? 0.6,
        roughness: (o.rough as number | undefined) ?? 1,
        metalness: (o.metal as number | undefined) ?? 1,
        vertexColors: true,
      });
    }
    case "cloth":
      return new THREE.MeshStandardMaterial({
        name,
        color: o.color as THREE.ColorRepresentation,
        map: weave({ tint: o.weave as string, pitch: o.pitch as number }),
        roughness: (o.rough as number | undefined) ?? 1,
      });
    case "plain":
      return new THREE.MeshStandardMaterial({
        name,
        color: o.color as THREE.ColorRepresentation,
        roughness: (o.rough as number | undefined) ?? 1,
        metalness: (o.metal as number | undefined) ?? 0,
        vertexColors: Boolean(o.tone),
      });
    case "glow":
      return new THREE.MeshStandardMaterial({
        name,
        color: (o.color as THREE.ColorRepresentation | undefined) ?? "#000000",
        emissive: o.emissive as THREE.ColorRepresentation,
        emissiveIntensity: o.intensity as number,
        roughness: 1,
      });
    default:
      throw new Error(`room materials: unknown kind "${kind}" for "${name}"`);
  }
}

/** Builds all materials declared in a room layout's `materials` map (inheriting `RECIPES` defaults by name). */
export function makeRoomMaterials(specs: Readonly<Record<string, RawRecipe>>): RoomMaterials {
  const materials: Record<string, THREE.MeshStandardMaterial> = {};
  const defaults = RECIPES as Readonly<Record<string, RawRecipe>>;
  for (const [name, spec] of Object.entries(specs)) {
    const base = defaults[name];
    const merged = base ? { ...base, ...spec } : spec;
    if (typeof merged.kind !== "string") continue;
    materials[name] = buildOne(name, merged);
  }
  return {
    materials,
    dispose() {
      const textures = new Set<THREE.Texture>();
      for (const m of Object.values(materials)) {
        for (const t of [m.map, m.bumpMap, m.roughnessMap, m.metalnessMap, m.normalMap]) if (t) textures.add(t);
        m.dispose();
      }
      for (const t of textures) t.dispose();
    },
  };
}
