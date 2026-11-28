/**
 * A human player in the terminal (glossary: HumanAgent). It shows the request in the same words
 * the AI players read, asks for each field in plain prompts, and returns the form. The runner
 * validates it like any answer and asks once more if it's invalid (ADR 8).
 */
import { seatNames, type PromptKit, type SeatNames } from "@ig/core/application";
import type { CoreEvent, Request, SeatId, SeatView } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { BID_LEVELS, ROLE_IDS, SPEECH_INTENTS } from "@ig/werewolf";

export interface LineInput {
  question(prompt: string): Promise<string>;
}

export interface TerminalHumanOptions {
  readonly input: LineInput;
  readonly print: (line: string) => void;
  readonly kit: PromptKit;
}

export function createTerminalHumanAgent(options: TerminalHumanOptions): Agent {
  const { input, print, kit } = options;

  return {
    async act(view, request) {
      const names = seatNames(view.events);
      print("");
      print("──────── YOUR TURN ────────");
      const instructions = kit.request(request, view, names).instructions;
      // Human seats are never offered a confessional (docs/games/werewolf/design.md), so a human's bid
      // leaves out the lines that ask for one.
      print(request.kind === "bid" ? instructions.split("\n").filter((line) => !/confessional/i.test(line)).join("\n") : instructions);
      if (request.cap) print(`This is ${request.cap.label} ${request.cap.index} of ${request.cap.of}.`);
      if (request.repair) print(`Your last answer was rejected: ${request.repair}. Try again.`);
      return answer(request, view, names, input, print);
    },
  };
}

async function answer(request: Request, view: SeatView, names: SeatNames, input: LineInput, print: (line: string) => void): Promise<unknown> {
  const text = (prompt: string) => input.question(prompt).then((s) => s.trim());
  const reasoning = "";
  switch (request.kind) {
    case "jester-plan":
      return { reasoning, text: await required(text, "Your plan, told to the audience only: ") };
    case "wolf-message":
      return { reasoning, text: await required(text, "Your message to the wolves: ") };
    case "kill":
    case "inspect":
    case "protect":
      return {
        reasoning,
        target: await pick(request.options, names, input, print, "Target"),
        aside: await text("One line to the audience (Enter to skip): "),
      };
    case "bid": {
      BID_LEVELS.forEach((meaning, level) => print(`  ${level}: ${meaning}`));
      const raw = await text("Your bid, 0–7 (Enter for 2): ");
      const bid = raw === "" ? 2 : Number(raw);
      return { bid, reason: await text("Why (seen by you and the analysts only; Enter to skip): ") };
    }
    case "speech": {
      const spoken = await required(text, "What you say to the table: ");
      const intent = await pickFrom(SPEECH_INTENTS, input, print, "What it mainly does", "other");
      const others = allSeats(view).filter((s) => s !== view.seat);
      const accusing = await pickOptional(others, names, input, print, "Who you accuse (Enter for nobody)");
      const claimed = await pickFrom(["none", ...ROLE_IDS], input, print, "Role you claim", "none");
      return {
        reasoning,
        intent,
        ...(accusing ? { accusing } : {}),
        mentions: mentionsIn(spoken, allSeats(view), names),
        ...(claimed !== "none" ? { claimedRole: claimed } : {}),
        text: spoken,
      };
    }
    case "vote":
      return {
        reasoning,
        target: await pick(request.options, names, input, print, "Your vote"),
        text: await required(text, "Your announcement, revealed after the ballot: "),
      };
    case "last-words":
      return { reasoning, text: await required(text, "Your last words: ") };
    default:
      throw new Error(`the terminal can't answer ${request.kind}`);
  }
}

async function required(text: (prompt: string) => Promise<string>, prompt: string): Promise<string> {
  for (;;) {
    const value = await text(prompt);
    if (value) return value;
  }
}

const label = (seat: SeatId, names: SeatNames) => (seat === "nobody" ? "nobody (no exile)" : `${names.name(seat)} (${seat})`);

/** A numbered choice among the request's options; accepts the number or the id. */
async function pick(options: readonly string[], names: SeatNames, input: LineInput, print: (line: string) => void, what: string): Promise<string> {
  options.forEach((o, i) => print(`  ${i + 1}. ${label(o, names)}`));
  for (;;) {
    const raw = (await input.question(`${what} (number): `)).trim();
    const chosen = options[Number(raw) - 1] ?? options.find((o) => o === raw);
    if (chosen) return chosen;
  }
}

async function pickOptional(options: readonly string[], names: SeatNames, input: LineInput, print: (line: string) => void, what: string): Promise<string | undefined> {
  options.forEach((o, i) => print(`  ${i + 1}. ${label(o, names)}`));
  for (;;) {
    const raw = (await input.question(`${what}: `)).trim();
    if (raw === "") return undefined;
    const chosen = options[Number(raw) - 1] ?? options.find((o) => o === raw);
    if (chosen) return chosen;
  }
}

async function pickFrom<T extends string>(values: readonly T[], input: LineInput, print: (line: string) => void, what: string, fallback: T): Promise<T> {
  print(`  ${values.map((v, i) => `${i + 1}. ${v}`).join("   ")}`);
  for (;;) {
    const raw = (await input.question(`${what} (Enter for ${fallback}): `)).trim();
    if (raw === "") return fallback;
    const chosen = values[Number(raw) - 1] ?? values.find((v) => v === raw);
    if (chosen) return chosen;
  }
}

function allSeats(view: SeatView): SeatId[] {
  const started = view.events.find((e) => e.event.type === "episode_started")?.event as Extract<CoreEvent, { type: "episode_started" }> | undefined;
  return started?.seats.map((s) => s.seatId) ?? [];
}

/** Players named in the speech, by display name or id: the form's mentions, filled in for the human. */
function mentionsIn(text: string, seats: readonly SeatId[], names: SeatNames): SeatId[] {
  const lower = text.toLowerCase();
  return seats.filter((s) => {
    const name = names.name(s).toLowerCase();
    return new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower) || lower.includes(s.toLowerCase());
  });
}
