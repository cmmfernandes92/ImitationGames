/**
 * Look development for the town hall's stage (hall.html): the hall from the hold shot with eleven
 * contestants in their orbs, no feed, no Director, no server.
 *
 *   ?t=40          start scene time here (seconds)
 *   ?paused=1      hold scene time still: the same URL gives the same picture
 *   ?orbs=0        the space alone
 *   ?fps=0         no frame cap (default 30)
 *   ?adaptive=0    no adaptive render scale
 *   ?dpr=1         cap the pixel ratio
 *
 * In the console, `__hall` is the stage: __hall.play({ type: "speak", seat: "seat-3" }),
 * __hall.play({ type: "host", words: 12 }), __hall.seek(30), __hall.rendered(2), __hall.anchors().
 */
import type { ContestantId, SeatId } from "@ig/core/domain";
import { LOOKS, type LookId } from "../../cast/looks.ts";
import type { CastSeat } from "../../stage/place.ts";
import { HALL, TownHallStage } from "./town-hall-stage.ts";

/** Left to right along the arc: each contestant and its Look. */
const CAST: readonly (readonly [ContestantId, LookId])[] = [
  ["fable", "jasper"],
  ["opus", "orange"],
  ["sonnet", "sandquartz"],
  ["kimi-pro", "moonstone"],
  ["astra", "obsidian"],
  ["sol", "pearl"],
  ["terra", "lapis"],
  ["deepseek-pro", "larimar"],
  ["carbon", "basalt"],
  ["neon", "jade"],
  ["hydrogen", "rose"],
];

const params = new URLSearchParams(location.search);
const number = (key: string): number | undefined => {
  const raw = params.get(key);
  const value = raw === null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(value) ? value : undefined;
};
const dpr = number("dpr");
const fps = number("fps");

const stage = new TownHallStage(document.getElementById("stage") as HTMLElement, {
  time: number("t") ?? 0,
  paused: params.get("paused") === "1",
  adaptive: params.get("adaptive") !== "0",
  ...(fps === undefined ? {} : { fpsCap: fps }),
  ...(dpr === undefined ? {} : { pixelRatio: dpr }),
});

const seats: CastSeat[] = CAST.map(([contestantId, look], i) => ({
  seat: { seatId: `seat-${i + 1}` as SeatId, contestantId, displayName: contestantId, agentKind: "scripted" },
  look: LOOKS[look],
}));
Object.assign(window, { __hall: stage });

if (params.get("orbs") !== "0") stage.cast({}, seats);
await stage.prepare();
stage.show(HALL);
stage.frame({ name: "hold" });
