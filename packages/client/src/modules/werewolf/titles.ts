import type { RoleId } from "@ig/werewolf/contract";
import type { Mark, Title } from "../../director/beat.ts";
import { round, traced } from "../../stage/kit/brush.ts";

/* ------------------------------------------------------------------ *
 * Werewolf's marks and titles: what a seat's nameplate says under its
 * name. Each mark is traced from the sheet of brush drawings the
 * operator chose from (8 Dec 2026); the numbers are that sheet's own
 * pixels, and `traced` fits each into the square a mark is drawn in.
 *
 * A stroke runs the way the brush did: full where it landed, frayed
 * where it lifted.
 * ------------------------------------------------------------------ */

/** A house: two roof strokes from the ridge, a wall under each, a door. */
const villager: Mark = traced(24, [
  { line: [[403, 56], [190, 278]] },
  { line: [[395, 60], [610, 290]] },
  { line: [[272, 222], [270, 580]] },
  { line: [[527, 232], [528, 575]] },
  { shape: [[398, 318], [405, 332], [412, 398], [386, 400], [392, 332]] },
]);

/**
 * A wolf sitting, seen from its left: two ears, the long line of its brow down to an open muzzle, the
 * chest and forelegs under it, the back and the haunch behind. The eye is ours: the drawing had none, and
 * one was asked for.
 */
const werewolf: Mark = traced(23, [
  { line: [[405, 52], [246, 272]] },
  { line: [[262, 258], [158, 370]], width: 26 },
  { line: [[162, 364], [278, 343]], width: 24 },
  { line: [[254, 276], [274, 346]], width: 22 },
  { line: [[274, 344], [214, 424]] },
  { line: [[220, 412], [125, 572]], taper: [1, 0.55] },
  { line: [[214, 418], [214, 680]], taper: [0.95, 0.7] },
  { line: [[404, 54], [427, 190]], width: 21 },
  { line: [[421, 188], [497, 122]], width: 21 },
  { line: [[491, 120], [478, 562]], taper: [0.95, 0.7] },
  { line: [[481, 400], [587, 527]], taper: [1, 0.5] },
  { shape: [[377, 205], [363, 231], [335, 243], [349, 217]] },
]);

/** A staff through a ring, a crescent moon on either side, their backs to it. */
const seer: Mark = traced(25, [
  { line: [[348, 65], [346, 630]], width: 27 },
  { line: round(355, 318, 124, -12, 384, 22) },
  { line: [[86, 172], [138, 246], [155, 332], [134, 420], [76, 495]], width: 30, taper: [0.05, 0.05] },
  { line: [[626, 168], [574, 246], [555, 330], [578, 418], [632, 492]], width: 30, taper: [0.05, 0.05] },
]);

/** An arrow set upright: the shaft, two long barbs from its tip, two short feathers below. */
const hunter: Mark = traced(26, [
  { line: [[350, 75], [348, 630]], taper: [0.95, 0.55] },
  { line: [[353, 80], [182, 312]], taper: [1, 0.6] },
  { line: [[347, 80], [510, 305]], taper: [1, 0.6] },
  { line: [[350, 350], [235, 448]], width: 22, taper: [0.95, 0.65] },
  { line: [[350, 350], [482, 465]], width: 22, taper: [0.95, 0.65] },
]);

/** A bow drawn back with its arrow pointing up: the two limbs sweep out from the shaft, a jewel hangs at its foot. */
const cupid: Mark = traced(22, [
  { line: [[375, 118], [375, 478]], width: 18, taper: [0.8, 1] },
  { shape: [[375, 35], [424, 160], [404, 146], [375, 104], [346, 146], [326, 160]] },
  { line: [[373, 404], [361, 346], [326, 297], [242, 258], [162, 275], [90, 332]], width: 24, taper: [0.9, 0.08] },
  { line: [[377, 404], [389, 346], [424, 297], [508, 256], [588, 275], [660, 335]], width: 24, taper: [0.9, 0.08] },
  { shape: [[375, 458], [399, 497], [375, 531], [351, 497]] },
]);

/** A heart of straight strokes: every corner overshoots, and the two long sides cross at the foot. */
const lover: Mark = traced(24, [
  { line: [[258, 70], [128, 238]] },
  { line: [[250, 72], [388, 228]] },
  { line: [[478, 72], [366, 208]] },
  { line: [[472, 74], [602, 184]] },
  { line: [[596, 176], [318, 508]] },
  { line: [[152, 198], [425, 505]] },
]);

/** A cross with a bracket at each corner. */
const doctor: Mark = traced(24, [
  { line: [[345, 48], [345, 520]] },
  { line: [[135, 263], [555, 260]] },
  { line: [[252, 124], [176, 122]], width: 21 },
  { line: [[178, 118], [178, 174]], width: 21 },
  { line: [[438, 124], [514, 125]], width: 21 },
  { line: [[511, 121], [510, 172]], width: 21 },
  { line: [[250, 406], [176, 405]], width: 21 },
  { line: [[180, 409], [182, 352]], width: 21 },
  { line: [[438, 407], [516, 405]], width: 21 },
  { line: [[512, 409], [514, 352]], width: 21 },
]);

/** A fool's cap: a spike between two horns that droop to a bell each, a jewel beneath. */
const jester: Mark = traced(28, [
  { line: [[392, 36], [392, 230]], width: 13, taper: [0.5, 1] },
  { shape: [[388, 60], [396, 60], [409, 250], [424, 398], [414, 418], [405, 402], [396, 421], [387, 404], [378, 418], [368, 398], [377, 250]] },
  { line: [[382, 345], [356, 282], [302, 208], [228, 172], [160, 200], [112, 276]], width: 30, taper: [1, 0.3] },
  { line: [[402, 345], [430, 282], [484, 208], [558, 170], [628, 200], [674, 278]], width: 30, taper: [1, 0.3] },
  { dot: [95, 307], radius: 26 },
  { dot: [686, 307], radius: 26 },
  { shape: [[390, 445], [423, 492], [390, 540], [357, 492]] },
]);

export const MARKS = { villager, werewolf, seer, hunter, cupid, lover, doctor, jester } as const;

/** What each role's nameplate says. */
export const ROLE_TITLES: Readonly<Record<RoleId, Title>> = {
  villager: { mark: villager, text: "Villager" },
  wolf: { mark: werewolf, text: "Werewolf" },
  seer: { mark: seer, text: "Seer" },
  doctor: { mark: doctor, text: "Doctor" },
  jester: { mark: jester, text: "Jester" },
};

/** Drawn and waiting: titles for roles and bonds the rules don't have yet. */
export const TITLES_TO_COME = {
  hunter: { mark: hunter, text: "Hunter" },
  cupid: { mark: cupid, text: "Cupid" },
  lover: { mark: lover, text: "Lover" },
} as const satisfies Record<string, Title>;

/** Every title there is, to look at together. */
export const ALL_TITLES: readonly Title[] = [...Object.values(ROLE_TITLES), ...Object.values(TITLES_TO_COME)];
