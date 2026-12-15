import * as THREE from "three";
import { makePolishedFloor } from "../../../../stage/kit/surfaces/polished-floor.ts";
import { buildBoard, CORNUCOPIA, hexCentre, hexOutline, hexSlots } from "../../board.ts";
import { checkArena, resolveArena, type ArenaLayoutSource } from "../../layout.ts";
import { makeGamemakers } from "../../props/gamemakers.ts";
import { makeDome } from "../arena/dome.ts";
import { makeHorn } from "../arena/horn.ts";
import { buildRoomArchitecture } from "./arena/board-mesh.ts";
import { buildRoomCamera } from "./arena/camera.ts";
import { buildRoomLandmarks, createRoomTributes } from "./arena/tributes.ts";
import type { ArenaContext, ArenaRoom, ArenaShot, ArenaTributePiece, ArenaTributeState } from "./arena/types.ts";
import { makeRoomMaterials } from "./materials.ts";
import { makePool } from "./table.ts";

/**
 * The Gamemakers' room and tabletop arena: assembles the hall, polished floor, hexagonal table, hex tiles, sector
 * inlay lines, tabletop landmarks, Cornucopia horn, tribute miniatures, force-field dome, and Gamemakers' effects.
 */

export type { ArenaContext, ArenaRoom, ArenaShot, ArenaTributePiece, ArenaTributeState };

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;

/** Builds the Gamemakers' room and arena table from a layout source. */
export function createArena(ctx: ArenaContext, source: ArenaLayoutSource = {}): ArenaRoom {
  const L = resolveArena(source);
  const warnings = checkArena(L);
  const board = buildBoard(L.board.radius);
  const S = L.board.hex;
  const top = L.table.height;
  const ground = top + L.board.lift;

  const scene = new THREE.Scene();
  scene.name = `arena-${L.name}`;
  scene.background = new THREE.Color(L.light.fog.color);
  scene.fog = new THREE.FogExp2(L.light.fog.color, L.light.fog.density);

  const reach = Math.max(...board.keys.map((k) => Math.hypot(...hexCentre(k, S)))) + S;
  const furthest = Math.max(...board.keys.flatMap((k) => hexOutline(hexCentre(k, S), S).map((p) => Math.hypot(p[0], p[1]))));
  const domeRadius = L.dome.radius ?? furthest + L.dome.pad;

  // Stone architecture: hall, table, hex tiles, sector lines, and strip lights
  const roomMats = makeRoomMaterials(L.materials);
  const { group: archGroup, hall, table } = buildRoomArchitecture({ layout: L, board, materials: roomMats.materials, domeRadius });
  scene.add(archGroup);

  // Polished floor and under-table light pool
  const { reach: walls } = hall;
  const floor = makePolishedFloor({ ...L.floor, seed: L.seed, size: [walls.x * 2, walls.front - walls.deep], centre: [0, (walls.front + walls.deep) / 2] });
  scene.add(floor.mesh);
  const pool = makePool(table.bars, L.table.pool);
  scene.add(pool.mesh);

  // Board slot coordinates
  const slots = hexSlots(S, L.board.slotReach);
  const hornSlots = hexSlots(S, L.cornucopia.slotReach);
  const hexPoint = (k: string, slot = 0): THREE.Vector3 => {
    const [cx, cz] = hexCentre(k, S);
    const [sx, sz] = ((k === CORNUCOPIA ? hornSlots : slots)[slot] ?? [0, 0]) as [number, number];
    return V(cx + sx, ground, cz + sz);
  };

  // Tabletop sector landmarks, Cornucopia horn, and tribute miniatures
  const landmarks = buildRoomLandmarks({ layout: L, board, slots, ground, scene, warnings });

  const cornucopia = makeHorn({ size: L.cornucopia.size, seed: L.seed, glow: 0, light: false });
  cornucopia.group.position.copy(hexPoint(CORNUCOPIA, 0));
  cornucopia.group.rotation.y = rad(L.cornucopia.turn);
  scene.add(cornucopia.group);

  const { tributes, setTributes, setPositions } = createRoomTributes({ ctx, layout: L, board, landmarks, ground, scene, hexPoint });

  // Force-field dome
  const dome = makeDome({ seed: L.seed, ...L.dome, radius: domeRadius });
  dome.group.position.set(0, top, 0);
  scene.add(dome.group);

  // Lighting and baked room environment
  const HL = L.light.hemi;
  scene.add(new THREE.HemisphereLight(HL.sky, HL.ground, HL.intensity));
  const BL = L.light.board;
  const over = V(BL.at[0], top + BL.at[1], BL.at[2]);
  const boardLight = new THREE.SpotLight(BL.color, BL.intensity, 0, Math.atan((table.apothem * BL.spread) / BL.at[1]), 0.7, 2);
  boardLight.position.copy(over);
  boardLight.target.position.set(0, top, 0);
  boardLight.castShadow = true;
  boardLight.shadow.mapSize.set(2048, 2048);
  boardLight.shadow.bias = -0.0004;
  boardLight.shadow.radius = 5;
  Object.assign(boardLight.shadow.camera, { near: 1, far: BL.at[1] + top + 1 });
  scene.add(boardLight, boardLight.target);

  scene.environment = ctx.bakeEnvironment(scene, {
    sigma: L.light.env.blur,
    near: 0.1,
    far: 80,
    position: V(0, top + domeRadius * 0.45, 0),
    size: L.light.env.size,
  });
  scene.environmentIntensity = L.light.env.intensity;

  // Camera home, nave collider fence, and named shots
  const { home, shots } = buildRoomCamera({ layout: L, walls, top, ground, reach, domeRadius, scene });

  // Gamemakers' tabletop effects
  const gamemakers = makeGamemakers({ board, size: S, gap: L.board.gap, ground, seed: L.seed, ...L.gamemakers });
  scene.add(gamemakers.group);
  let muttsTo = 0;
  let closing = 0;
  const tryMutts = (): void => {
    const target = tributes[muttsTo++ % tributes.length];
    if (!target?.hex) return;
    gamemakers.clearMutts();
    gamemakers.mutts(target.hex);
  };
  const tryClose = (): void => {
    if (closing >= 6) {
      closing = 0;
      gamemakers.setClosed([]);
      return;
    }
    const id = (["N", "NE", "SE", "S", "SW", "NW"] as const)[closing++];
    gamemakers.close(board.keys.filter((k) => {
      const c = board.cells.get(k);
      return c !== undefined && c.sector === id && c.ring === L.board.radius;
    }));
  };

  floor.leaveOut(cornucopia.group, gamemakers.group, ...tributes.map((t) => t.miniature.group), ...[...landmarks.values()].map((m) => m.group));

  const air = { pos: V(0, top + domeRadius * 0.45, 0), radius: L.post.air.radius, color: new THREE.Color(0) };

  return {
    name: L.name,
    layout: L,
    warnings,
    scene,
    home,
    skyDir: V(0, 1, -0.35).normalize(),
    post: { exposure: L.post.exposure, bloom: L.post.bloom, grade: L.post.grade, air: { noise: null, glows: [air] } },
    board,
    tributes,
    cornucopia,
    dome,
    hexPoint,
    landmarks,
    gamemakers,
    floor,
    keys: { m: { label: "send muttations", run: tryMutts }, f: { label: "close a landmark", run: tryClose } },
    lights: { boardLight },
    shots,
    setTributes,
    setPositions,
    update({ dt }) {
      for (const t of tributes) t.miniature.update(dt);
      dome.update(dt);
      gamemakers.update(dt);
      air.color.copy(dome.glow).multiplyScalar(L.post.air.gain);
    },
    dispose() {
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) o.geometry?.dispose();
        if ("material" in o && o.material) {
          for (const m of [o.material].flat() as THREE.Material[]) {
            for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
            m.dispose();
          }
        }
        if ("shadow" in o && o.shadow && typeof o.shadow === "object" && "map" in o.shadow) {
          (o.shadow.map as THREE.WebGLRenderTarget | null)?.dispose();
        }
      });
      roomMats.dispose();
      cornucopia.dispose();
      for (const mark of landmarks.values()) mark.dispose();
      gamemakers.dispose();
      dome.dispose();
      floor.dispose();
      pool.dispose();
      for (const t of tributes) t.miniature.dispose();
      scene.environment = null;
    },
  };
}
