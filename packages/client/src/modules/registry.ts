import type { ModulePresentation } from "./presentation.ts";
import { hungerGamesPresentation } from "./hunger-games/index.ts";
import { townHallPresentation } from "./town-hall/index.ts";
import { werewolfPresentation } from "./werewolf/index.ts";

/**
 * The one place the shared client code meets a module (ADR 24): each module's presentation, by the
 * module id its episodes carry.
 */
const PRESENTATIONS: Readonly<Record<string, ModulePresentation<never>>> = {
  [werewolfPresentation.moduleId]: werewolfPresentation as unknown as ModulePresentation<never>,
  [townHallPresentation.moduleId]: townHallPresentation as unknown as ModulePresentation<never>,
  [hungerGamesPresentation.moduleId]: hungerGamesPresentation as unknown as ModulePresentation<never>,
};

export function presentationFor(moduleId: string): ModulePresentation<unknown> | undefined {
  return PRESENTATIONS[moduleId] as ModulePresentation<unknown> | undefined;
}

/** Every module the client can show. */
export const MODULE_IDS: readonly string[] = Object.keys(PRESENTATIONS);
