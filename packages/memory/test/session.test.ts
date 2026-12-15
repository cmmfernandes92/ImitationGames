import { describe, expect, it } from "vitest";
import type { SessionCallTelemetry } from "@ig/core/ports";
import { MIND_PATH } from "../src/domain/index.ts";
import { failureReason, REFLECTION_TOOLS, reflectInParallel, reflectionOpening, reflectionSystem, runReflection, type ReflectionJob } from "../src/application/index.ts";
import { archiveOf, clock, episode, memoryStore, scriptedProvider, type Step } from "./fixtures.ts";

const job = (script: Step[], over: Partial<ReflectionJob> = {}) => {
  const provider = scriptedProvider("fake", script);
  return { provider, job: { sessionId: "s1", contestantId: "opus", contestantName: "Claude Opus", episode, archive: archiveOf(), provider, model: "m", ...over } as ReflectionJob };
};
const results = (input: unknown) => (input as { kind: string; results: { output: string }[] }).results.map((r) => r.output);
const view: Step = { calls: [["view", { path: "/memories" }]] };

describe("a reflection (docs/memory/design.md)", () => {
  it("reads the record, writes the mind, and completes on finish", async () => {
    const store = memoryStore();
    const { job: j, provider } = job([{ calls: [["read_match", { match_id: "werewolf-1" }]] }, { calls: [["create", { path: MIND_PATH, file_text: "Trust early claims." }]] }, { calls: [["finish", {}]] }]);
    const out = await runReflection(j, { notebook: store, sessions: store, clock, pid: 1 });
    expect(out).toMatchObject({ status: "completed", mindChanged: true, guardFired: false, turns: 3, toolCalls: 3, toolErrors: 0, endRevision: 1 });
    expect(store.mind("opus")?.text).toBe("Trust early claims.");
    expect(results(provider.inputs[1])[0]).toContain("Roles: GPT Sol was a wolf.");
  });

  it("asks once before finishing when the mind wasn't touched, and never forces an edit", async () => {
    const store = memoryStore();
    const { job: j, provider } = job([{ calls: [["create", { path: "/memories/werewolf.md", file_text: "notes" }]] }, { calls: [["finish", {}]] }, { calls: [["finish", {}]] }]);
    const out = await runReflection(j, { notebook: store, sessions: store, clock, pid: 1 });
    expect(out).toMatchObject({ status: "completed", guardFired: true, mindChanged: false });
    expect(results(provider.inputs[2])[0]).toMatch(/nothing in \/memories\/mind\.md.*Call finish again/);
  });

  it("judges finish after the turn's other calls: an edit in the same turn counts, a failed one keeps the session open", async () => {
    const store = memoryStore();
    const both = job([{ calls: [["finish", {}], ["create", { path: MIND_PATH, file_text: "ok" }]] }]);
    expect(await runReflection(both.job, { notebook: store, sessions: store, clock, pid: 1 })).toMatchObject({ status: "completed", guardFired: false });

    const other = memoryStore();
    const failing = job([{ calls: [["create", { path: MIND_PATH, file_text: "x".repeat(11000) }], ["finish", {}]] }, { calls: [["create", { path: MIND_PATH, file_text: "x".repeat(10000) }], ["finish", {}]] }]);
    const out = await runReflection(failing.job, { notebook: other, sessions: other, clock, pid: 1 });
    expect(out).toMatchObject({ status: "completed", turns: 2, toolErrors: 2, mindChars: 10000 });
    expect(results(failing.provider.inputs[1])).toEqual([expect.stringContaining("the limit is 10000"), expect.stringContaining("another call in this turn failed")]);
  });

  it("gives a clean stop without finish the guard as a message, worded for a stop", async () => {
    const store = memoryStore();
    const { job: j, provider } = job([view, { stop: "end_turn", text: "Done." }, { stop: "end_turn" }]);
    const out = await runReflection(j, { notebook: store, sessions: store, clock, pid: 1 });
    expect(out).toMatchObject({ status: "completed", guardFired: true });
    const guard = provider.inputs[2] as { kind: string; text: string };
    expect(guard.kind).toBe("message");
    expect(guard.text).toContain("Call finish to end the session");
    expect(guard.text).not.toContain("again");
  });

  it("fails a session that never used a tool, so it can be redone", async () => {
    const store = memoryStore();
    const out = await runReflection(job([{ stop: "end_turn", text: "I'd note that…" }, { stop: "end_turn" }]).job, { notebook: store, sessions: store, clock, pid: 1 });
    expect(out).toMatchObject({ status: "failed", error: "ended without using any tool" });
    expect(store.completed("opus", "werewolf-1")).toBe(false);
  });

  it("runs none of a cut-off turn's calls, keeps earlier edits, and gives the retry a fixed reason", async () => {
    const store = memoryStore();
    const telemetry: SessionCallTelemetry[] = [];
    const first = job([{ calls: [["create", { path: MIND_PATH, file_text: "half" }]] }, { calls: [["create", { path: MIND_PATH, file_text: "cut off mid-wr" }]], stop: "max_tokens" }]);
    const out = await runReflection(first.job, { notebook: store, sessions: store, clock, pid: 1, telemetry: { recordSessionCall: (e) => telemetry.push(e) } });
    expect(out).toMatchObject({ status: "failed", error: "stopped: max_tokens", toolCalls: 1 });
    expect(store.mind("opus")?.text).toBe("half");
    expect(telemetry.map((t) => t.stopReason)).toEqual(["tool_use", "max_tokens"]);
    const retry = job([{ calls: [["finish", {}]] }], { sessionId: "s2" });
    await runReflection(retry.job, { notebook: store, sessions: store, clock, pid: 1 });
    expect(retry.provider.starts[0]?.firstMessage).toContain("was cut short (it ran out of room)");
  });

  it("fails on an API error, a refusal, the turn cap and the cost cap", async () => {
    const cases: [Step[], string, number?][] = [
      [[{ throws: "Kimi API 500: engine_overloaded" }], "Kimi API 500: engine_overloaded"],
      [[{ stop: "refusal" }], "stopped: refusal"],
      [[view, view, view, view, view], "turn cap (3)"],
      [[view, view, view, view, view], "cost cap ($0.015)", 0.015],
    ];
    for (const [script, error, cap] of cases) {
      const store = memoryStore();
      const out = await runReflection(job(script).job, { notebook: store, sessions: store, clock, pid: 1, maxTurns: 3, ...(cap ? { costCapUsd: cap } : {}) });
      expect(out).toMatchObject({ status: "failed", error });
      expect(store.rows[0]?.status).toBe("failed");
    }
  });

  it("keeps provider error text out of the prompt", () => {
    expect(failureReason("Kimi API 400: invalid reasoning item rs_123")).toBe("an error on the service's side");
    expect(reflectionOpening(episode, "/memories is empty.", { reason: failureReason("Kimi API 400: reasoning") })).not.toMatch(/reasoning|Kimi/);
  });

  it("records every turn for telemetry, with call sizes, and full arguments only for failed calls", async () => {
    const store = memoryStore();
    const telemetry: SessionCallTelemetry[] = [];
    await runReflection(job([{ calls: [["create", { path: MIND_PATH, file_text: "ok" }], ["create", { path: "/etc/x", file_text: "no" }]] }, { calls: [["finish", {}]] }]).job, {
      notebook: store,
      sessions: store,
      clock,
      pid: 1,
      telemetry: { recordSessionCall: (e) => telemetry.push(e) },
    });
    expect(telemetry[0]?.calls.map((c) => [c.name, c.error, c.args !== undefined])).toEqual([
      ["create", false, false],
      ["create", true, true],
    ]);
    expect(telemetry.map((t) => t.turn)).toEqual([1, 2]);
  });

  it("refuses a create with no text instead of writing an empty file", async () => {
    const store = memoryStore();
    const { job: j, provider } = job([{ calls: [["create", { path: MIND_PATH, text: "misnamed" }]] }, { calls: [["create", { path: MIND_PATH, file_text: "x" }]] }, { calls: [["finish", {}]] }]);
    await runReflection(j, { notebook: store, sessions: store, clock, pid: 1 });
    expect(results(provider.inputs[1])[0]).toContain("create needs file_text as text");
    expect(store.edits("opus")).toHaveLength(1);
  });

  it("reports every episode it lists or reads, so its canon flag can be locked, and hides one no longer canon (ADR 11)", async () => {
    const store = memoryStore();
    const read: string[] = [];
    const { job: j } = job([{ calls: [["list_matches", {}], ["read_match", { match_id: "werewolf-1" }]] }, { calls: [["finish", {}]] }, { calls: [["finish", {}]] }], { archive: archiveOf((id) => read.push(id) > 0) });
    await runReflection(j, { notebook: store, sessions: store, clock, pid: 1 });
    expect(read).toEqual(["werewolf-1", "werewolf-1"]);
    expect(archiveOf(() => false).readMatch("werewolf-1")).toMatchObject({ error: true });
  });

  it("runs one session per contestant at a time without throwing, and marks a crashed one failed", async () => {
    const store = memoryStore();
    store.start({ sessionId: "old", contestantId: "opus", kind: "reflection", episodeId: "werewolf-1", startRevision: 0, pid: 999, startedAt: clock.now() });
    expect(await runReflection(job([]).job, { notebook: store, sessions: store, clock, pid: 1 })).toMatchObject({ status: "failed", error: expect.stringContaining("already has a memory session running") });
    expect(store.rows.filter((r) => r.status === "running").map((r) => r.sessionId)).toEqual(["old"]);
    expect(store.failStale((pid) => pid !== 999, clock.now())).toBe(1);
  });

  it("fails one session on an unexpected error without stopping the others", async () => {
    const store = memoryStore();
    const broken = {
      ...store,
      append: () => {
        throw new Error("disk full");
      },
    };
    const a = job([{ calls: [["create", { path: MIND_PATH, file_text: "A" }]] }], { sessionId: "a", contestantId: "opus" });
    const b = job([view, { calls: [["finish", {}]] }, { calls: [["finish", {}]] }], { sessionId: "b", contestantId: "sol" });
    const outs = await reflectInParallel([a.job, b.job], { notebook: broken, sessions: store, clock, pid: 1 });
    expect(outs.map((o) => [o.status, o.error])).toEqual([
      ["failed", "disk full"],
      ["completed", undefined],
    ]);
    expect(store.rows.every((r) => r.status !== "running")).toBe(true);
  });

  it("runs contestants in parallel, each in its own notebook", async () => {
    const store = memoryStore();
    const a = job([{ calls: [["create", { path: MIND_PATH, file_text: "A" }]] }, { calls: [["finish", {}]] }], { sessionId: "a", contestantId: "opus" });
    const b = job([{ calls: [["create", { path: MIND_PATH, file_text: "B" }]] }, { calls: [["finish", {}]] }], { sessionId: "b", contestantId: "sol" });
    const outs = await reflectInParallel([a.job, b.job], { notebook: store, sessions: store, clock, pid: 1 });
    expect(outs.map((o) => o.status)).toEqual(["completed", "completed"]);
    expect([store.mind("opus")?.text, store.mind("sol")?.text]).toEqual(["A", "B"]);
  });
});

describe("what the contestant is told", () => {
  it("states who reads the notebook, the delete rule, the rules caution and where the tools exist, and never mentions thinking (ADR 23)", () => {
    const text = reflectionSystem("Claude Opus");
    expect(text).toContain("No other contestant can ever read it. The Dark, who runs Imitation Games, can read it.");
    expect(text).toContain("the history of your edits is kept");
    expect(text).toContain("Be careful writing rules into your notebook");
    expect(text).toContain("while you play, you have your mind and nothing else");
    expect(text).not.toMatch(/think|reasoning/i);
  });

  it("doesn't claim the episode was just played", () => {
    expect(reflectionOpening(episode, "/memories is empty.")).toContain("This reflection is about Werewolf episode werewolf-1 (2026-12-05), which you played as Claude Opus.");
  });

  it("gives every provider the same tools, each a closed JSON object schema (principle 4)", () => {
    expect(REFLECTION_TOOLS.map((t) => t.name)).toEqual(["list_matches", "read_match", "view", "create", "str_replace", "insert", "delete", "rename", "finish"]);
    for (const t of REFLECTION_TOOLS) expect(t.parameters).toMatchObject({ type: "object", additionalProperties: false });
  });
});
