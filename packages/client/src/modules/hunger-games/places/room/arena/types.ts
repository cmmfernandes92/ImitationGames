import type * as THREE from "three";
import type { LookId } from "../../../../../cast/looks.ts";
import type { PolishedFloor } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import type { Board } from "../../../board.ts";
import type { ArenaLayout } from "../../../layout.ts";
import type { Gamemakers } from "../../../props/gamemakers.ts";
import type { Dome } from "../../arena/dome.ts";
import type { Horn } from "../../arena/horn.ts";
import type { Landmark } from "../landmarks/index.ts";
import type { Miniature } from "../miniature.ts";

/** Host renderer hooks required by `createArena`. */
export interface ArenaContext {
  bakeEnvironment(
    scene: THREE.Scene,
    options?: {
      sigma?: number;
      near?: number;
      far?: number;
      position?: THREE.Vector3;
      size?: number;
      replaces?: THREE.Texture | null;
    },
  ): THREE.Texture;
  invalidateShadows(): void;
}

/** Placed tabletop miniature representing one tribute in the Gamemakers' room. */
export interface ArenaTributePiece {
  readonly id: string;
  readonly character: LookId;
  readonly miniature: Miniature;
  hex: string | null;
  slot: number;
  readonly bearing: number;
  readonly seat: THREE.Vector3;
}

/** Camera preset target for the Gamemakers' room. */
export interface ArenaShot {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly time: number;
}

/** Live tribute board state passed to `ArenaRoom.setTributes`. */
export interface ArenaTributeState {
  readonly id: string;
  readonly hex: string;
  readonly slot: number;
  readonly alive: boolean;
}

/** Public handle for the Gamemakers' room and tabletop arena scene. */
export interface ArenaRoom {
  readonly name: string;
  readonly layout: ArenaLayout;
  readonly warnings: readonly string[];
  readonly scene: THREE.Scene;
  readonly home: {
    readonly position: THREE.Vector3;
    readonly target: THREE.Vector3;
    readonly fov: number;
    readonly limits: Record<string, unknown>;
  };
  readonly skyDir: THREE.Vector3;
  readonly post: {
    readonly exposure: number;
    readonly bloom: ArenaLayout["post"]["bloom"];
    readonly grade: ArenaLayout["post"]["grade"];
    readonly air: { readonly noise: null; readonly glows: readonly { pos: THREE.Vector3; radius: number; color: THREE.Color }[] };
  };
  readonly board: Board;
  readonly tributes: readonly ArenaTributePiece[];
  readonly cornucopia: Horn;
  readonly dome: Dome;
  hexPoint(hexKey: string, slot?: number): THREE.Vector3;
  readonly landmarks: ReadonlyMap<string, Landmark>;
  readonly gamemakers: Gamemakers;
  readonly floor: PolishedFloor;
  readonly keys: {
    readonly m: { readonly label: string; run(): void };
    readonly f: { readonly label: string; run(): void };
  };
  readonly lights: { readonly boardLight: THREE.SpotLight };
  readonly shots: {
    board(): ArenaShot;
    cornucopia(): ArenaShot;
    dome(): ArenaShot;
  };
  setTributes(list: readonly ArenaTributeState[]): void;
  setPositions(next: Readonly<Record<string, string>>): void;
  update(frame: { readonly dt: number; readonly time?: number; readonly camera?: THREE.Camera }): void;
  dispose(): void;
}
