/**
 * Look development: one place of a module on its own, with stand-in seats, no feed and no Director.
 *
 *   ?module=<id>         which module (default: the first one there is)
 *   ?place=<id>          which of its places (default: its opening, else its first)
 *   ?seats=8             how many stand-in seats
 *   ?present=1,3         which of them are there, by number (default: all)
 *   ?shot=home | <name> | seat:3
 *   ?dpr=1               cap the pixel ratio
 *
 * In the console, `__look` plays the rest: __look.shot("seat:2"), __look.play({ type: "wake", on: true }),
 * __look.show("<place>").
 */
import type { ContestantId, Seat, SeatId } from "@ig/core/domain";
import { castSeats } from "./cast/cast.ts";
import type { Effect, Shot } from "./director/beat.ts";
import { MODULE_IDS, presentationFor } from "./modules/registry.ts";
import { createOverlay } from "./overlay/overlay.ts";
import { createStage } from "./stage/stage.ts";

const params = new URLSearchParams(location.search);
const moduleId = params.get("module") ?? MODULE_IDS[0] ?? "";
const presentation = presentationFor(moduleId);
if (!presentation) throw new Error(`no module called "${moduleId}"`);
const placeIds = Object.keys(presentation.places);
const placeId = params.get("place") ?? presentation.opening ?? placeIds[0] ?? "";

const count = Math.max(1, Number(params.get("seats")) || 8);
const seats: Seat[] = Array.from({ length: count }, (_, i) => ({
  seatId: `seat-${i + 1}` as SeatId,
  contestantId: `stand-in-${i + 1}` as ContestantId,
  displayName: `Seat ${i + 1}`,
  agentKind: "scripted",
}));
const seatId = (n: number): SeatId => (seats[Math.min(Math.max(n, 1), count) - 1] as Seat).seatId;
const present = (params.get("present")?.split(",").map(Number).filter(Boolean) ?? seats.map((_, i) => i + 1)).map(seatId);

const pixelRatio = Number(params.get("dpr")) || undefined;
const stage = createStage(document.getElementById("stage") as HTMLElement, pixelRatio ? { pixelRatio } : {});
const overlay = createOverlay(document.getElementById("overlay") as HTMLElement);
overlay.veil(false);
stage.cast(presentation.places, castSeats(seats));

const toShot = (text: string): Shot => (text.startsWith("seat:") ? { seat: seatId(Number(text.slice(5))) } : { name: text });
const look = {
  stage,
  seats,
  places: placeIds,
  show(id: string, who: readonly SeatId[] = present): void {
    stage.show(id);
    stage.play({ type: "present", seats: who });
    overlay.status(`${moduleId} · ${id}`);
  },
  shot: (text: string): number => stage.frame(toShot(text)),
  play: (effect: Effect): number => stage.play(effect),
  seat: seatId,
};
look.show(placeId);
const shot = params.get("shot");
if (shot) look.shot(shot);
Object.assign(window, { __look: look });
