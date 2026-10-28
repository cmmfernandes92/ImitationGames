import type { CoreEvent, EpisodeEvent, SeatId, SeatView } from "@ig/core/domain";
import type { WerewolfEvent } from "../domain/events.ts";
import type { RoleId } from "../domain/roles.ts";

export interface SeerClaim {
  readonly by: SeatId;
  readonly target: SeatId;
  readonly isWolf: boolean;
  readonly round: number;
}

/** What one seat can know, rebuilt from its own view only. Scripted players never peek. */
export interface Knowledge {
  readonly me: SeatId;
  readonly round: number;
  readonly seats: readonly SeatId[];
  readonly alive: ReadonlySet<SeatId>;
  readonly role: RoleId | undefined;
  readonly pack: readonly SeatId[];
  /** My own seer results, in order. */
  readonly results: readonly { readonly target: SeatId; readonly isWolf: boolean }[];
  /** Results I have already announced. */
  readonly announced: ReadonlySet<SeatId>;
  /** Public seer claims, parsed from speech. */
  readonly claims: readonly SeerClaim[];
  /** How often each seat has been accused aloud, this match. */
  readonly accused: ReadonlyMap<SeatId, number>;
  /** Who accused me in today's discussion since I last spoke. */
  readonly accusedMeToday: readonly SeatId[];
  /** Tonight's latest victim named in the wolf meeting, by whom. */
  readonly proposal: { readonly by: SeatId; readonly target: SeatId } | undefined;
  name(seat: SeatId): string;
}

const CLAIM = /I am the seer\. Last night I checked (.+?): .+? is (not )?a wolf\./;
const LAST_CLAIM = /I was the seer\. (.+?) is (not )?a wolf\./;
const SUSPECT = /I suspect (.+?)\./g;

export function readView(view: SeatView): Knowledge {
  const me = view.seat;
  const names = new Map<SeatId, string>();
  const byName = new Map<string, SeatId>();
  let seats: SeatId[] = [];
  let round = 0;
  let phase = "";
  let role: RoleId | undefined;
  let pack: SeatId[] = [];
  const alive = new Set<SeatId>();
  const results: { target: SeatId; isWolf: boolean }[] = [];
  const announced = new Set<SeatId>();
  const claims: SeerClaim[] = [];
  const accused = new Map<SeatId, number>();
  let accusedMeToday: SeatId[] = [];
  let proposal: { by: SeatId; target: SeatId } | undefined;

  const parseSpeech = (speaker: SeatId, text: string) => {
    if (speaker === me) accusedMeToday = [];
    const claim = CLAIM.exec(text) ?? LAST_CLAIM.exec(text);
    if (claim) {
      const target = byName.get(claim[1] ?? "");
      if (target) {
        claims.push({ by: speaker, target, isWolf: !claim[2], round });
        if (speaker === me) announced.add(target);
      }
    }
    for (const match of text.matchAll(SUSPECT)) {
      const target = byName.get(match[1] ?? "");
      if (!target) continue;
      accused.set(target, (accused.get(target) ?? 0) + 1);
      if (target === me && phase === "day-discussion") accusedMeToday.push(speaker);
    }
  };

  for (const { event: raw } of view.events) {
    const event = raw as EpisodeEvent<WerewolfEvent> | CoreEvent;
    switch (event.type) {
      case "episode_started":
        seats = event.seats.map((s) => s.seatId);
        for (const s of event.seats) {
          names.set(s.seatId, s.displayName);
          byName.set(s.displayName, s.seatId);
          alive.add(s.seatId);
        }
        break;
      case "phase_started":
        round = event.round;
        phase = event.phase;
        if (phase === "day-discussion") accusedMeToday = [];
        if (phase === "night") proposal = undefined;
        break;
      case "wolf_message": {
        const named = [...byName].find(([name]) => event.text.includes(name))?.[1];
        if (named) proposal = { by: event.seat, target: named };
        break;
      }
      case "role_assigned":
        if (event.seat === me) role = event.role;
        break;
      case "wolf_pack":
        pack = [...event.wolves];
        break;
      case "seer_result":
        results.push({ target: event.target, isWolf: event.isWolf });
        break;
      case "death":
        alive.delete(event.seat);
        break;
      case "utterance":
      case "last_words":
        parseSpeech(event.seat, event.text);
        break;
      default:
        break;
    }
  }

  return {
    me,
    round,
    seats,
    alive,
    role,
    pack,
    results,
    announced,
    claims,
    accused,
    accusedMeToday,
    proposal,
    name: (seat) => names.get(seat) ?? seat,
  };
}
