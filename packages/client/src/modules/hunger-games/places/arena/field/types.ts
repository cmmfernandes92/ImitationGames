import type { SectorId } from "@ig/hunger-games/contract";
import type * as THREE from "three";
import type { Look, LookId } from "../../../../../cast/looks.ts";
import type { HexFog } from "../../../../../stage/kit/hex-fog/hex-fog.ts";
import type { Orb } from "../../../../../stage/kit/orb.ts";
import type { LocalMirror } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import type { CastSeat } from "../../../../../stage/place.ts";
import type { BoardHex } from "../../../board/geometry.ts";
import type { CornerIndex, SlotIndex } from "../../../board/recipes/slots.ts";
import type { Horn } from "../horn.ts";
import type { Plinth } from "../plinth.ts";
import type { Sector } from "../sectors/index.ts";
import type { FieldClosure, SectorNights } from "./closure.ts";
import type { FieldLayout, FieldOrbSpec } from "./layout.ts";
import type { FieldPods, PodCounts } from "./pods.ts";
import type { Screen } from "./screen.ts";
import type { FieldSwarms } from "./swarms.ts";

/** Host renderer hooks required by `createField`. */
export interface FieldContext {
  bakeEnvironment(
    scene: THREE.Scene,
    options?: {
      sigma?: number;
      near?: number;
      far?: number;
      size?: number;
      replaces?: THREE.Texture | null;
    },
  ): THREE.Texture;
  invalidateShadows(): void;
  setExposure?(exposure: number): void;
}

/** Optional overrides accepted by `createField`. */
export interface FieldOptions {
  /** Cast seats supplying each tribute's `Look` (stone and eyes). */
  readonly cast?: readonly CastSeat[];
  /** Restrict which sectors build their full biome (others stand in as plain ground). */
  readonly focus?: "all" | readonly SectorId[];
  /** Override layout orbs: `"none"` starts empty (for a match), `"auto"` scatters preview orbs, or explicit list. */
  readonly orbs?: "none" | "auto" | readonly FieldOrbSpec[];
  /** Override dome screen radius in metres. */
  readonly domeRadius?: number;
  /** Override hex fog resolution scale. */
  readonly fogScale?: number;
  /** Initial sector closure state (`{ [sector]: nights }`). */
  readonly closed?: SectorNights;
  /** Smooth cutout leaf/litter edges with MSAA alpha-to-coverage (default true). */
  readonly alphaToCoverage?: boolean;
}

/** Live tribute orb entry tracked on the arena board. */
export interface FieldOrbEntry {
  readonly id: string;
  readonly look: Look;
  readonly character?: LookId;
  readonly orb: Orb;
  hex: string;
  slot: SlotIndex;
  mirrored: boolean;
}

/** Named camera preset target for the arena field. */
export interface FieldShot {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly time: number;
}

/** Default home camera configuration and orbit limits for the arena field. */
export interface FieldHome {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly fov: number;
  readonly limits: Readonly<Record<string, unknown>>;
}

/** Post-processing and raymarched hex-fog configuration exposed by the field. */
export interface FieldPost {
  exposure: number;
  readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
  readonly grade: { readonly vignette: number; readonly grain: number };
  readonly hexFog: HexFog;
}

/** Single hex cell descriptor for the field minimap. */
export interface FieldMapCell {
  readonly key: string;
  readonly centre: readonly [number, number];
  readonly group: string;
  readonly colour: string;
  readonly label: string;
}

/** Minimap geometry and highlight metadata for the arena field. */
export interface FieldMap {
  readonly size: number;
  readonly cells: readonly FieldMapCell[];
  readonly marked: readonly string[];
}

/** Interactive keyboard action bound to the arena field. */
export interface FieldKeyAction {
  readonly label: string;
  run(): void;
}

/** Per-frame update payload passed to `ArenaField.update`. */
export interface FieldUpdate {
  readonly dt: number;
  readonly time?: number;
  readonly camera: THREE.Camera;
  readonly height?: number;
}

/** Public handle for the full-size 37-hex Hunger Games arena field. */
export interface ArenaField {
  readonly name: string;
  readonly layout: FieldLayout;
  readonly warnings: readonly string[];
  readonly scene: THREE.Scene;
  readonly home: FieldHome;
  readonly skyDir: THREE.Vector3;
  readonly post: FieldPost;
  readonly hexes: readonly BoardHex[];
  readonly sectors: ReadonlyMap<SectorId, Sector>;
  readonly cornucopia: Horn;
  readonly plinth: Plinth;
  readonly orbs: ReadonlyMap<string, FieldOrbEntry>;
  readonly pods: FieldPods;
  heightAt(x: number, z: number): number;
  hexAt(x: number, z: number): string | null;
  slotPoint(hexKey: string, slot: SlotIndex): THREE.Vector3;
  cornerPoint(hexKey: string, corner: CornerIndex): THREE.Vector3;
  setOrbs(list: readonly FieldOrbSpec[]): void;
  /** Places the live tributes on the arena board (typed alias of `setOrbs`). */
  setTributes(list: readonly FieldOrbSpec[]): void;
  setPods(counts: PodCounts): void;
  /** Sets a moving orb down on the ground at `(x, z)` without altering its game slot. */
  carry(id: string, x: number, z: number): THREE.Vector3;
  readonly mirror: LocalMirror | null;
  showOrbs(on: boolean): boolean;
  readonly times: readonly { readonly name: string; readonly key: string | undefined }[];
  readonly time: string | null;
  setTime(name: string): void;
  setGuides(on: boolean): boolean;
  readonly guides: boolean;
  readonly lights: { readonly sun: THREE.DirectionalLight; readonly hemi: THREE.HemisphereLight };
  readonly shots: Readonly<Record<string, () => FieldShot>>;
  look(hexKey: string): FieldShot;
  readonly map: FieldMap;
  readonly screen: Screen | null;
  readonly closure: FieldClosure;
  readonly swarms: FieldSwarms;
  /** Fetches every hour's sky HDR texture so hour switches do not stall. */
  preload(): Promise<(THREE.DataTexture | null)[]>;
  setClosed(closed?: SectorNights): void;
  readonly keys: Readonly<Record<string, FieldKeyAction>>;
  update(frame: FieldUpdate): void;
  dispose(): void;
}
