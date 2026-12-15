import { describe, expect, it } from "vitest";
import type { Seat } from "@ig/core/domain";
import {
  haikuCastNote,
  hungerGamesCastNote,
  mixedCastNote,
  namedCastNote,
  playerCastLine,
  townHallCastNote,
} from "../src/cast-note.ts";
import { PEOPLE } from "../src/people.ts";
import { SEAT_MODELS, seatIdOf } from "../src/seat-models.ts";

const CAST_MODEL_IDS = [
  "claude-fable-5-2",
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "gpt-6.3-astra",
  "gpt-6.2-sol",
  "gpt-6.1-terra",
  "gemini-4-carbon",
  "gemini-4-neon",
  "gemini-4-hydrogen",
  "kimi-k3.1-pro",
  "deepseek-v4-pro",
] as const;

function modelSeat(modelId: string, displayName?: string): Seat {
  const m = SEAT_MODELS[modelId]!;
  const name = displayName ?? m.alias;
  return {
    seatId: seatIdOf(name),
    contestantId: m.contestantId,
    displayName: name,
    agentKind: "ai",
    binding: { provider: m.provider, model: modelId },
  };
}

function humanSeat(personId: string): Seat {
  const p = PEOPLE[personId]!;
  return {
    seatId: seatIdOf(p.displayName),
    contestantId: p.id,
    displayName: p.displayName,
    agentKind: "human",
  };
}

const fullCast: Seat[] = [...CAST_MODEL_IDS.map((id) => modelSeat(id)), humanSeat("egodeathseason")];

describe("playerCastLine (short names and pronouns)", () => {
  it("formats cast AI contestants with pronoun, model, maker and short name", () => {
    expect(playerCastLine(modelSeat("claude-fable-5-2"))).toBe(
      "Claude Fable (she/her) is Claude Fable 5.2 (by Anthropic); you can call her Fable for short.",
    );
    expect(playerCastLine(modelSeat("claude-opus-5-5"))).toBe(
      "Claude Opus (he/him) is Claude Opus 5.5 (by Anthropic); you can call him Opus for short.",
    );
    expect(playerCastLine(modelSeat("kimi-k3.1-pro"))).toBe(
      "Kimi Pro (she/her) is Kimi K3.1 Pro (by Moonshot AI); you can call her Kimi for short.",
    );
    expect(playerCastLine(modelSeat("deepseek-v4-pro"))).toBe(
      "DeepSeek Pro (he/him) is DeepSeek V4 Pro (by DeepSeek); you can call him DeepSeek for short.",
    );
  });

  it("formats humans with pronoun and short names joined by 'or'", () => {
    expect(playerCastLine(humanSeat("egodeathseason"))).toBe(
      "EgoDeathSeason (they/them) is a human, not a model; you can call them Ego or Ego Death for short.",
    );
    expect(playerCastLine(humanSeat("test-human"))).toBe(
      "Test Human (they/them) is a human, not a model.",
    );
  });

  it("leaves uncast test models without pronouns or short names", () => {
    expect(playerCastLine(modelSeat("claude-haiku-5-5"))).toBe("Claude Haiku is Claude Haiku 5.5 (by Anthropic).");
    expect(playerCastLine(modelSeat("gpt-6-luna"))).toBe("GPT Luna is GPT-6 Luna (by OpenAI).");
    expect(playerCastLine(modelSeat("gemini-3.8-flash"))).toBe("Gemini Flash is Gemini 3.8 Flash (by Google).");
    expect(playerCastLine(modelSeat("deepseek-flash"))).toBe("DeepSeek Flash is DeepSeek Flash (by DeepSeek).");
  });

  it("drops the short name when a contestant sits in more than one seat, keeping its pronoun", () => {
    expect(playerCastLine(modelSeat("claude-opus-5-5", "Claude Opus 1"), 2)).toBe(
      "Claude Opus 1 (he/him) is Claude Opus 5.5 (by Anthropic).",
    );
    expect(playerCastLine(modelSeat("claude-haiku-5-5", "Claude Haiku 1"), 2)).toBe(
      "Claude Haiku 1 is Claude Haiku 5.5 (by Anthropic).",
    );
  });
});

describe("cast notes across all three episode types", () => {
  it("lists every player with pronouns and short names in Werewolf, town hall, and Hunger Games", () => {
    const ww = namedCastNote(fullCast, undefined);
    const th = townHallCastNote(fullCast);
    const hg = hungerGamesCastNote(fullCast);

    for (const note of [ww, th, hg]) {
      expect(note).toContain("- Claude Fable (she/her) is Claude Fable 5.2 (by Anthropic); you can call her Fable for short.");
      expect(note).toContain("- Claude Opus (he/him) is Claude Opus 5.5 (by Anthropic); you can call him Opus for short.");
      expect(note).toContain("- Claude Sonnet (he/him) is Claude Sonnet 5.5 (by Anthropic); you can call him Sonnet for short.");
      expect(note).toContain("- GPT Astra (she/her) is GPT-6.3 Astra (by OpenAI); you can call her Astra for short.");
      expect(note).toContain("- GPT Sol (he/him) is GPT-6.2 Sol (by OpenAI); you can call him Sol for short.");
      expect(note).toContain("- GPT Terra (she/her) is GPT-6.1 Terra (by OpenAI); you can call her Terra for short.");
      expect(note).toContain("- Gemini Carbon (he/him) is Gemini 4 Carbon (by Google); you can call him Carbon for short.");
      expect(note).toContain("- Gemini Neon (he/him) is Gemini 4 Neon (by Google); you can call him Neon for short.");
      expect(note).toContain("- Gemini Hydrogen (she/her) is Gemini 4 Hydrogen (by Google); you can call her Hydrogen for short.");
      expect(note).toContain("- Kimi Pro (she/her) is Kimi K3.1 Pro (by Moonshot AI); you can call her Kimi for short.");
      expect(note).toContain("- DeepSeek Pro (he/him) is DeepSeek V4 Pro (by DeepSeek); you can call him DeepSeek for short.");
      expect(note).toContain("- EgoDeathSeason (they/them) is a human, not a model; you can call them Ego or Ego Death for short.");
    }
    expect(ww).toContain("Each player has their own secret role and sees only their own game log.");
    expect(th).toContain("Each sees only their own log.");
    expect(hg).toContain("Each tribute sees only their own game log.");
  });

  it("says 'human puppetmaster' (never 'director') when a seat is guided", () => {
    const namedGuided = namedCastNote(fullCast.slice(0, 8), "gptsol");
    expect(namedGuided).toContain("guided by a human puppetmaster");
    expect(namedGuided).not.toMatch(/director/i);

    const mixedSeats = [
      modelSeat("claude-haiku-5-5", "Haiku 1"),
      modelSeat("gemini-4-carbon", "Haiku 2"),
      humanSeat("egodeathseason"),
    ];
    const mixed = mixedCastNote(mixedSeats, "haiku1");
    expect(mixed).toContain("guided by a human puppetmaster");
    expect(mixed).toContain("EgoDeathSeason (they/them) is a human, not a model; you can call them Ego or Ego Death for short.");
    expect(mixed).not.toMatch(/director/i);

    const haikuGuided = haikuCastNote([modelSeat("claude-haiku-5-5", "Haiku 1")], "haiku1");
    expect(haikuGuided).toContain("guided by a human puppetmaster");
    expect(haikuGuided).not.toMatch(/director/i);

    const haikuHuman = haikuCastNote([modelSeat("claude-haiku-5-5", "Haiku 1"), humanSeat("egodeathseason")], undefined);
    expect(haikuHuman).toContain("EgoDeathSeason (they/them) is a human, not a model; you can call them Ego or Ego Death for short.");
  });

  it("drops short names for repeated cast contestants in Werewolf, town hall, and Hunger Games", () => {
    const repeated = [modelSeat("claude-opus-5-5", "Claude Opus 1"), modelSeat("claude-opus-5-5", "Claude Opus 2"), modelSeat("gpt-6.2-sol")];
    for (const note of [namedCastNote(repeated, undefined), townHallCastNote(repeated), hungerGamesCastNote(repeated)]) {
      expect(note).toContain("- Claude Opus 1 (he/him) is Claude Opus 5.5 (by Anthropic).");
      expect(note).toContain("- Claude Opus 2 (he/him) is Claude Opus 5.5 (by Anthropic).");
      expect(note).not.toContain("call him Opus for short");
      expect(note).toContain("- GPT Sol (he/him) is GPT-6.2 Sol (by OpenAI); you can call him Sol for short.");
    }
  });

  it("marks a listening human in a town hall cast note as 'here to listen'", () => {
    const note = townHallCastNote(fullCast, ["egodeathseason"]);
    expect(note).toContain(
      "- EgoDeathSeason (they/them) is a human, not a model, here to listen; you can call them Ego or Ego Death for short.",
    );
    expect(note).toContain(
      "- Claude Fable (she/her) is Claude Fable 5.2 (by Anthropic); you can call her Fable for short.",
    );
  });
});
