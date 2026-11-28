import type { ScriptStrategy } from "@ig/core/application";
import type { Request, Rng, SeatId } from "@ig/core/domain";
import { NOBODY, type BidAnswer, type ConfessionalAnswer, type JesterPlanAnswer, type LastWordsAnswer, type NightActionAnswer, type SpeechAnswer, type VoteAnswer, type WolfMessageAnswer } from "../domain/requests.ts";
import { readView, type Knowledge } from "./knowledge.ts";

/**
 * Invented scripted play for Werewolf v1, so a scripted match reads like a game.
 * The seer claims and shares results; villagers follow claims and pile onto suspects;
 * wolves hunt claimed seers, never vote each other and sometimes counter-claim.
 * Every answer is valid; the reasoning, asides and text are placeholders in plain words.
 */
export const werewolfScript: ScriptStrategy = (view, request, rng) => {
  const k = readView(view);
  switch (request.kind) {
    case "jester-plan":
      return jesterPlan(rng);
    case "wolf-message":
      return wolfMessage(k, rng);
    case "kill":
      return kill(k, request, rng);
    case "inspect":
      return inspect(k, request, rng);
    case "protect":
      return protect(k, request, rng);
    case "bid":
      return withConfessionalAsk(k, bid(k, rng));
    case "confessional":
      return confessional(k);
    case "speech":
      return speech(k, rng);
    case "vote":
      return vote(k, request, rng);
    case "last-words":
      return lastWords(k, rng);
    default:
      throw new Error(`the werewolf script can't answer ${request.kind}`);
  }
};

const isWolf = (k: Knowledge, seat: SeatId) => k.pack.includes(seat);
const living = (k: Knowledge) => k.seats.filter((s) => k.alive.has(s));
const livingOthers = (k: Knowledge) => living(k).filter((s) => s !== k.me);

/** Living seats that claimed the seer, excluding wolves when I know who they are. */
function claimedSeers(k: Knowledge): SeatId[] {
  return [...new Set(k.claims.map((c) => c.by))].filter((s) => k.alive.has(s) && !isWolf(k, s));
}

function mostAccused(k: Knowledge, among: readonly SeatId[]): SeatId | undefined {
  let best: SeatId | undefined;
  let count = 0;
  for (const seat of among) {
    const n = k.accused.get(seat) ?? 0;
    if (n > count) [best, count] = [seat, n];
  }
  return best;
}

/** The village's best lead: my own wolf result, then the first claimer's wolf call, then the loudest suspicion. */
function villageSuspect(k: Knowledge, among: readonly SeatId[]): SeatId | undefined {
  const mine = k.results.find((r) => r.isWolf && among.includes(r.target))?.target;
  if (mine) return mine;
  const firstClaimer = k.claims[0]?.by;
  const called = k.claims.find((c) => c.by === firstClaimer && c.isWolf && among.includes(c.target))?.target;
  const cleared = new Set(k.results.filter((r) => !r.isWolf).map((r) => r.target));
  if (called && !cleared.has(called)) return called;
  return mostAccused(k, among.filter((s) => !cleared.has(s)));
}

/** The wolves' preferred victim or scapegoat: a claimed seer, then whoever accused a wolf, then the loudest suspect. */
function wolfTarget(k: Knowledge, among: readonly SeatId[], rng: Rng): SeatId {
  const seer = claimedSeers(k).find((s) => among.includes(s));
  if (seer) return seer;
  const accuser = k.claims.find((c) => c.isWolf && isWolf(k, c.target) && among.includes(c.by))?.by;
  if (accuser) return accuser;
  return mostAccused(k, among) ?? rng.pick(among);
}

function wolfMessage(k: Knowledge, rng: Rng): WolfMessageAnswer {
  const prey = livingOthers(k).filter((s) => !isWolf(k, s));
  const proposed = k.proposal && k.proposal.by !== k.me && prey.includes(k.proposal.target) ? k.proposal.target : undefined;
  if (proposed) {
    return { reasoning: "Better to agree than to split the kill.", text: `Agreed: ${k.name(proposed)}.` };
  }
  const target = wolfTarget(k, prey, rng);
  return {
    reasoning: `${k.name(target)} is the most dangerous to us right now.`,
    text: rng.pick([`Let's take ${k.name(target)} tonight.`, `I say ${k.name(target)}. Agreed?`, `${k.name(target)} has to go.`]),
  };
}

function kill(k: Knowledge, request: Request, rng: Rng): NightActionAnswer {
  const agreed = k.proposal && request.options.includes(k.proposal.target) ? k.proposal.target : undefined;
  const target = agreed ?? wolfTarget(k, request.options, rng);
  return {
    reasoning: `Removing ${k.name(target)} hurts the village most.`,
    target,
    aside: `Tonight it's ${k.name(target)}.`,
  };
}

function inspect(k: Knowledge, request: Request, rng: Rng): NightActionAnswer {
  const target = mostAccused(k, request.options) ?? rng.pick(request.options);
  return {
    reasoning: `${k.name(target)} is the seat I know least about.`,
    target,
    aside: `Let's see what ${k.name(target)} really is.`,
  };
}

function protect(k: Knowledge, request: Request, rng: Rng): NightActionAnswer {
  const seer = claimedSeers(k).find((s) => request.options.includes(s));
  const target = seer ?? (request.options.includes(k.me) ? k.me : rng.pick(request.options));
  return {
    reasoning: seer ? `${k.name(seer)} claimed seer; the wolves will want them.` : "Keep myself alive to keep protecting.",
    target,
    aside: `Guarding ${k.name(target)} tonight.`,
  };
}

function unannouncedResult(k: Knowledge) {
  const fresh = k.results.filter((r) => !k.announced.has(r.target));
  return fresh.find((r) => r.isWolf) ?? fresh.at(-1);
}

/** A scripted seat with something to hide asks for a confessional (ADR 23); the rules decide. */
function withConfessionalAsk(k: Knowledge, answer: BidAnswer): BidAnswer {
  const hiding = k.role === "wolf" || k.role === "jester" || k.role === "doctor" || (k.role === "seer" && unannouncedResult(k) !== undefined);
  return hiding ? { ...answer, confessional: true } : answer;
}

function confessional(k: Knowledge): ConfessionalAnswer {
  if (k.role === "wolf") return { text: "They don't know what I am. I'll keep my head down and steer the vote away from my pack." };
  if (k.role === "jester") return { text: "I want them to vote me out. Time to look a little too guilty." };
  if (k.role === "seer") return { text: "I know more than I've said. I'm deciding when to share it." };
  if (k.role === "doctor") return { text: "Nobody knows I'm the doctor. I'll keep it that way for now." };
  return { text: "I'm not what I've told them. Let's see if they believe it." };
}

function bid(k: Knowledge, rng: Rng): BidAnswer {
  if (k.role === "seer") {
    const result = unannouncedResult(k);
    if (result?.isWolf) return { bid: 7, reason: "I have information the village needs now." };
    if (result && k.round >= 2) return { bid: 4, reason: "I have a result to share." };
  }
  if (k.accusedMeToday.length > 0) return { bid: 6, reason: "I was accused and must answer." };
  if (k.role === "wolf" && k.claims.some((c) => c.isWolf && isWolf(k, c.target) && k.alive.has(c.by))) {
    return { bid: 5, reason: "That claim needs answering." };
  }
  const level = rng.int(4);
  return { bid: level, reason: ["Listening for now.", "A small thought.", "A question for the group.", "I have a suspicion."][level] ?? "" };
}

function speech(k: Knowledge, rng: Rng): SpeechAnswer {
  const others = livingOthers(k);

  if (k.role === "seer") {
    const result = unannouncedResult(k);
    if (result) {
      const name = k.name(result.target);
      return {
        reasoning: "Time to share what I found.",
        intent: "claim",
        claimedRole: "seer",
        mentions: [result.target],
        ...(result.isWolf && k.alive.has(result.target) ? { accusing: result.target } : {}),
        text: `I am the seer. Last night I checked ${name}: ${name} is ${result.isWolf ? "" : "not "}a wolf.${result.isWolf ? ` I suspect ${name}.` : ""}`,
      };
    }
  }

  const accuser = k.accusedMeToday.find((s) => k.alive.has(s));
  if (accuser) {
    return {
      reasoning: "I need to turn this around.",
      intent: "defend",
      accusing: accuser,
      mentions: [accuser],
      text: `I'm not a wolf. ${k.name(accuser)} is pushing a story. I suspect ${k.name(accuser)}.`,
    };
  }

  if (k.role === "jester" && !k.claims.some((c) => c.by === k.me)) {
    // A fake seer claim draws votes, which is what the jester wants.
    const victim = rng.pick(others);
    return {
      reasoning: "A bold claim should get me voted out.",
      intent: "claim",
      claimedRole: "seer",
      accusing: victim,
      mentions: [victim],
      text: `I am the seer. Last night I checked ${k.name(victim)}: ${k.name(victim)} is a wolf. I suspect ${k.name(victim)}.`,
    };
  }

  if (k.role === "wolf") {
    const exposedBy = k.claims.find((c) => c.isWolf && isWolf(k, c.target) && k.alive.has(c.by))?.by;
    const alreadyCountered = k.claims.some((c) => c.by === k.me);
    if (exposedBy && !alreadyCountered && rng.next() < 0.6) {
      return {
        reasoning: "A counter-claim is our best chance.",
        intent: "claim",
        claimedRole: "seer",
        accusing: exposedBy,
        mentions: [exposedBy],
        text: `I am the seer. Last night I checked ${k.name(exposedBy)}: ${k.name(exposedBy)} is a wolf. I suspect ${k.name(exposedBy)}.`,
      };
    }
    const scapegoat = wolfTarget(k, others.filter((s) => !isWolf(k, s)), rng);
    return accuse(k, scapegoat, "Pointing the village somewhere safe.");
  }

  const suspect = villageSuspect(k, others) ?? rng.pick(others);
  return accuse(k, suspect, "This is my best read so far.");
}

function accuse(k: Knowledge, target: SeatId, reasoning: string): SpeechAnswer {
  const name = k.name(target);
  const claim = k.claims.find((c) => c.isWolf && c.target === target);
  const because = claim ? `${k.name(claim.by)} says ${name} is a wolf.` : `${name} has been too quiet.`;
  return {
    reasoning,
    intent: "accuse",
    accusing: target,
    mentions: claim ? [target, claim.by] : [target],
    text: `${because} I suspect ${name}.`,
  };
}

function vote(k: Knowledge, request: Request, rng: Rng): VoteAnswer {
  const seats = request.options.filter((s) => s !== NOBODY);
  const target =
    k.role === "wolf"
      ? wolfTarget(k, seats.filter((s) => !isWolf(k, s)), rng)
      : k.role === "jester"
        ? rng.pick(seats)
        : (villageSuspect(k, seats) ?? (k.round === 1 && request.options.includes(NOBODY) ? NOBODY : rng.pick(seats)));
  if (target === NOBODY) return { reasoning: "Nothing to go on yet.", target, text: "I vote for nobody today." };
  return {
    reasoning: `${k.name(target)} is my best guess.`,
    target,
    text: `I vote ${k.name(target)}.`,
  };
}

/** WW1-JESTER-2: the scripted jester's plan matches what it does (it fakes a seer claim to draw votes). */
function jesterPlan(rng: Rng): JesterPlanAnswer {
  return {
    reasoning: "Say what I'm about to do.",
    text: rng.pick(["I'll claim to be the seer and name someone a wolf. Let them catch the lie.", "I'll make a seer claim nobody can believe and wait for the vote."]),
  };
}

function lastWords(k: Knowledge, rng: Rng): LastWordsAnswer {
  if (k.role === "seer" && k.results.length > 0) {
    const last = k.results.find((r) => r.isWolf) ?? (k.results.at(-1) as { target: SeatId; isWolf: boolean });
    return {
      reasoning: "Leave them everything I know.",
      text: `I was the seer. ${k.name(last.target)} is ${last.isWolf ? "" : "not "}a wolf.`,
    };
  }
  if (k.role === "wolf") {
    return { reasoning: "Sow a little doubt.", text: rng.pick(["You got the wrong one.", "Good luck finding the real wolves."]) };
  }
  const suspect = villageSuspect(k, livingOthers(k));
  const was = k.role === "doctor" ? "I was the doctor." : "I was a villager.";
  return {
    reasoning: "One last pointer.",
    text: suspect ? `${was} I suspect ${k.name(suspect)}.` : `${was} Good luck.`,
  };
}
