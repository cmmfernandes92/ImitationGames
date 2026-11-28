import { runEpisode } from "@ig/core/application";
import type { Request, SeatView } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { parseConfig, werewolf } from "@ig/werewolf";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { describe, expect, it } from "vitest";
import { createTerminalHumanAgent } from "../src/human.ts";

const config = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 }, pins: { akela: "wolf", fenrir: "wolf", lupin: "seer", ghost: "doctor", hati: "jester" } };

/** One real (view, request) per request kind, captured from a scripted match. */
async function samples(): Promise<Map<string, { view: SeatView; request: Request }>> {
  const scripted = scriptedAgents(FAMOUS_WOLVES, "human-test");
  const seen = new Map<string, { view: SeatView; request: Request }>();
  const agents: Record<string, Agent> = Object.fromEntries(
    FAMOUS_WOLVES.map((s) => [
      s.seatId,
      {
        act(view, request) {
          if (!seen.has(request.kind)) seen.set(request.kind, { view, request });
          return scripted[s.seatId]!.act(view, request);
        },
      } satisfies Agent,
    ]),
  );
  await runEpisode({ module: werewolf, episodeId: "h", seed: "human-test", config, seats: FAMOUS_WOLVES, agents, store: createMemoryEventStore(), clock: { now: () => "t" } });
  return seen;
}

function terminal(answers: string[]) {
  const printed: string[] = [];
  const queue = [...answers];
  const agent = createTerminalHumanAgent({
    input: { question: async (prompt) => (printed.push(prompt), queue.shift() ?? "") },
    print: (line) => printed.push(line),
    kit: werewolfPromptKit(parseConfig(config), FAMOUS_WOLVES.map((s) => s.seatId)),
  });
  return { agent, printed, queue };
}

describe("the terminal human player", () => {
  it("turns plain answers into a valid form for every request kind", async () => {
    const seen = await samples();
    const answersFor: Record<string, string[]> = {
      "jester-plan": ["I'll make them vote for me."],
      "wolf-message": ["Let's take Lobo."],
      kill: ["1", ""],
      inspect: ["1", "Checking someone."],
      protect: ["1", ""],
      bid: ["5", "I have a read"],
      speech: ["I think Lobo is lying.", "1", "", ""],
      vote: ["1", "I vote that way."],
      "last-words": ["Good luck."],
    };
    for (const [kind, answers] of Object.entries(answersFor)) {
      const sample = seen.get(kind);
      if (!sample) continue; // not every kind comes up in one match (last words need an exile)
      const { agent, queue } = terminal(answers);
      const form = await agent.act(sample.view, sample.request);
      expect(sample.request.schema.safeParse(form).success, `${kind}: ${JSON.stringify(form)}`).toBe(true);
      expect(queue, kind).toEqual([]);
    }
    expect(seen.size).toBeGreaterThanOrEqual(7);
  });

  it("shows the same instructions the AI players read, and fills mentions from the speech", async () => {
    const { view, request } = (await samples()).get("speech")!;
    const { agent, printed } = terminal(["Lobo and Hati are too quiet.", "", "", ""]);
    const form = (await agent.act(view, request)) as { mentions: string[]; intent: string };
    expect(printed.some((l) => l.includes("You have the floor in the day discussion."))).toBe(true);
    expect(form.mentions.sort()).toEqual(["hati", "lobo"]);
    expect(form.intent).toBe("other");
  });

  it("never offers a human a confessional in the bid", async () => {
    const { view, request } = (await samples()).get("bid")!;
    const { agent, printed } = terminal(["3", ""]);
    const form = (await agent.act(view, request)) as { bid: number; confessional?: boolean };
    expect(printed.join("\n")).not.toMatch(/confessional/i);
    expect(form.bid).toBe(3);
    expect(form.confessional).toBeUndefined();
  });

  it("keeps asking until a choice is valid, and offers the vote for nobody", async () => {
    const { view, request } = (await samples()).get("vote")!;
    const nobody = request.options.indexOf("nobody") + 1;
    const { agent, printed } = terminal(["99", "zzz", String(nobody), "No exile today."]);
    const form = (await agent.act(view, request)) as { target: string };
    expect(form.target).toBe("nobody");
    expect(printed.some((l) => l.includes("nobody (no exile)"))).toBe(true);
  });
});
