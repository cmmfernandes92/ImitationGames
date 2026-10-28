import type { Phase } from "@ig/core/domain";
import type { WerewolfConfig } from "../domain/config.ts";
import type { WerewolfEvent } from "../domain/events.ts";
import type { WerewolfState } from "../domain/state.ts";

export type WerewolfPhase = Phase<WerewolfState, WerewolfEvent, WerewolfConfig>;
