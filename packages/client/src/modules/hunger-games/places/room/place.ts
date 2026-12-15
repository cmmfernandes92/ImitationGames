import type { SeatId } from "@ig/core/domain";
import * as THREE from "three";
import { LOOK_IDS, LOOKS, type Look, type LookId } from "../../../../cast/looks.ts";
import type { CastSeat, Framing, Place, PlaceContext, PlaceFactory } from "../../../../stage/place.ts";
import type { HungerGamesEffect, HungerGamesShot } from "../../beats.ts";
import { HUNGER_GAMES_CAMERA } from "../../camera.ts";
import { CORNUCOPIA, hexCentre } from "../../board.ts";
import type { ArenaLayoutSource } from "../../layout.ts";
import { makeTags } from "../../tags/tags.ts";
import { createArena, type ArenaRoom, type ArenaTributeState } from "./arena.ts";

/**
 * The Gamemakers' room as a client `Place`: wraps the hall and tabletop arena (`createArena`), per-miniature
 * name tags, tabletop closure and muttations effects, drifting room shots, warm-up, and instant state settling.
 */

/** Default Hunger Games Gamemakers' room layout (`arenas/hunger-games.json`). */
export const HUNGER_GAMES_ROOM: ArenaLayoutSource = {
  name: "hunger-games",
  title: "The Arena",
  seed: 41,
  board: { radius: 3, hex: 0.2 },
  sectors: {
    N: { kind: "forest" },
    NE: { kind: "mountains" },
    SE: { kind: "lagoon" },
    S: { kind: "jungle" },
    SW: { kind: "ruins" },
    NW: { kind: "pond" },
  },
};

/** Client `Place` for the Gamemakers' room with read-only access to the underlying tabletop `ArenaRoom`. */
export interface RoomPlace extends Place<HungerGamesEffect, HungerGamesShot> {
  readonly room: ArenaRoom;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const FALLBACK_HEXES = [CORNUCOPIA, "0,-1", "1,-1", "1,0", "0,1", "-1,1", "-1,0"] as const;

const lookIdOf = (look: Look): LookId => LOOK_IDS.find((id) => LOOKS[id] === look) ?? "pearl";

/** Builds a drifting room `Framing` that cuts immediately to `(position, target)` and glides smoothly toward `drift`. */
function drifting(
  position: THREE.Vector3,
  target: THREE.Vector3,
  driftPos: THREE.Vector3,
  driftTarget: THREE.Vector3,
  time: number,
): Framing {
  const livePos = position.clone();
  const liveTgt = target.clone();
  return {
    position: position.clone(),
    target: target.clone(),
    time,
    follow(seconds) {
      const elapsed = Math.max(0, seconds - 0.05);
      const k = 1 - Math.exp((-3 * elapsed) / Math.max(0.1, time));
      livePos.lerpVectors(position, driftPos, k);
      liveTgt.lerpVectors(target, driftTarget, k);
      return { position: livePos, target: liveTgt };
    },
  };
}

/** Builds the Gamemakers' room `Place` for the episode's `cast`. */
export function createRoomPlace(
  ctx: PlaceContext,
  cast: readonly CastSeat[],
  options: { readonly layout?: ArenaLayoutSource } = {},
): RoomPlace {
  const tributes = cast.map((c, i) => ({
    id: c.seat.seatId,
    character: lookIdOf(c.look),
    look: c.look,
    hex: i < 6 ? CORNUCOPIA : (FALLBACK_HEXES[Math.floor((i - 6) / 6) + 1] ?? CORNUCOPIA),
  }));
  const room = createArena(ctx, { ...(options.layout ?? HUNGER_GAMES_ROOM), tributes });
  room.dome.auto = false;

  const tags = makeTags({ parent: room.scene, below: Infinity, over: 0.006 });
  for (const c of cast) tags.add(c.seat.seatId, c.seat.displayName, c.look.eyes.color);
  room.floor.leaveOut(tags.group);

  const R = room.layout.miniature.radius;
  const at = V(0, 0, 0);
  const named = (): void => {
    for (const t of room.tributes) {
      tags.hide(t.id, !t.hex);
      tags.place(t.id, at.copy(t.miniature.group.position).setY(t.miniature.group.position.y + R * 1.3), R);
    }
  };
  named();

  const S = room.layout.board.hex;
  const top = room.layout.table.height;
  const G = room.gamemakers;

  const centre = (hexes: readonly string[]): THREE.Vector3 =>
    hexes
      .reduce((m, k) => {
        const [x, z] = hexCentre(k, S);
        return m.add(V(x, 0, z));
      }, V(0, 0, 0))
      .multiplyScalar(1 / Math.max(1, hexes.length));

  const closes = (position: THREE.Vector3, target: THREE.Vector3, time: number, k = 0.1): Framing =>
    drifting(position, target, position.clone().lerp(target, k), target, time);

  function frame(shot: HungerGamesShot): Framing | undefined {
    switch (shot.name) {
      case "room": {
        const h = room.home;
        return drifting(h.position, h.target, h.position.clone().lerp(V(0, top + 1.3, 3.2), 0.42), V(0, top + 0.35, 0), 5);
      }
      case "closing": {
        const c = centre(shot.hexes);
        const far = c.length();
        const out = (far > 1e-3 ? c.clone().normalize() : V(0, 0, 1)).applyAxisAngle(V(0, 1, 0), 0.42);
        const target = c.clone().multiplyScalar(0.8).setY(top + 0.06);
        return closes(out.multiplyScalar(Math.max(1.75, far + 1.25)).setY(top + 0.85), target, 8);
      }
      case "send": {
        const c = centre(shot.hexes);
        const out = c.length() > 1e-3 ? c.clone().normalize() : V(0, 0, 1);
        const side = V(-out.z, 0, out.x);
        if (side.z < 0) side.negate();
        const position = side.multiplyScalar(2.15).addScaledVector(c, 0.75).setY(top + 0.72);
        return closes(position, c.clone().multiplyScalar(0.5).setY(top + 0.24), 9, 0.12);
      }
      default:
        return undefined;
    }
  }

  function play(e: HungerGamesEffect): number {
    switch (e.type) {
      case "close":
        G.close(e.hexes);
        return 4.4 + 0.2 * e.hexes.length;
      case "mutts":
        for (const k of e.hexes) G.mutts(k);
        return 4.2 * Math.max(1, e.hexes.length);
      case "clock":
      case "light":
      case "speak":
      case "whisper":
      case "look":
      case "turn":
      case "travel":
      case "mark":
      case "out":
      case "ready":
      case "use":
      case "drop":
      case "open":
      case "pods":
      case "draw":
      case "fall":
      case "take":
      case "pile":
      case "search":
      case "aim":
      case "strike":
      case "swing":
      case "trap":
      case "hurt":
      case "choke":
      case "rest":
      case "card":
      case "hunger":
      case "fog":
      case "leave":
      case "swarm":
      case "sting":
        return 0;
      default: {
        const exhaustive: never = e;
        return exhaustive;
      }
    }
  }

  function set(effects: readonly HungerGamesEffect[]): void {
    const pieces = new Map<SeatId, ArenaTributeState>();
    const closed: string[] = [];
    const mutts: string[] = [];

    for (const e of effects) {
      switch (e.type) {
        case "travel":
          for (const m of e.moves) pieces.set(m.seat, { id: m.seat, hex: m.to.hex, slot: m.to.slot, alive: true });
          break;
        case "out": {
          const prev = pieces.get(e.seat);
          pieces.set(e.seat, { id: e.seat, hex: prev?.hex ?? CORNUCOPIA, slot: prev?.slot ?? 0, alive: false });
          break;
        }
        case "close":
          closed.push(...e.hexes);
          break;
        case "mutts":
          mutts.push(...e.hexes);
          break;
        case "leave":
          for (let i = mutts.length - 1; i >= 0; i--) {
            if (e.hexes.includes(mutts[i]!)) mutts.splice(i, 1);
          }
          break;
        case "clock":
        case "light":
        case "speak":
        case "whisper":
        case "look":
        case "turn":
        case "mark":
        case "ready":
        case "use":
        case "drop":
        case "open":
        case "pods":
        case "draw":
        case "fall":
        case "take":
        case "pile":
        case "search":
        case "aim":
        case "strike":
        case "swing":
        case "trap":
        case "hurt":
        case "choke":
        case "rest":
        case "card":
        case "hunger":
        case "fog":
        case "swarm":
        case "sting":
          break;
        default: {
          const exhaustive: never = e;
          return exhaustive;
        }
      }
    }

    room.setTributes([...pieces.values()]);
    G.setClosed(closed);
    G.setMutts(mutts);
    room.dome.dismiss();
    named();
  }

  return {
    room,
    scene: room.scene,
    home: { position: room.home.position, target: room.home.target, fov: room.home.fov },
    post: room.post,
    camera: HUNGER_GAMES_CAMERA,
    frame,
    play,
    set,
    async warm(draw) {
      const hidden: THREE.Object3D[] = [];
      G.group.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
      G.setClosed(["0,-3"]);
      G.setMutts(["0,-3"]);
      try {
        await draw();
      } finally {
        for (const o of hidden) o.visible = false;
        G.setClosed([]);
        G.setMutts([]);
      }
    },
    update({ dt, camera, height }) {
      room.update({ dt, camera });
      named();
      tags.update(dt, camera, height);
    },
    dispose() {
      tags.dispose();
      room.dispose();
    },
  };
}

/** Client `PlaceFactory` for the Gamemakers' room. */
export const roomPlace: PlaceFactory<HungerGamesEffect, HungerGamesShot> = (ctx, cast) => createRoomPlace(ctx, cast);
