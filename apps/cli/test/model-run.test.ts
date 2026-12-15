import type { ModelCallTelemetry, RequestTelemetry, Telemetry } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { budgetLabel, createProviders, parseBudget, spendCap, spendReport } from "../src/model-run.ts";

const call = (costUsd: number, error?: string): ModelCallTelemetry => ({
  episodeId: "e",
  requestId: "e:r1",
  seat: "ash",
  contestantId: "haiku",
  attempt: 1,
  kind: "orders",
  provider: "anthropic",
  model: "claude-haiku-5-5",
  prompt: "",
  outputSchema: "",
  reply: "",
  stopReason: "end_turn",
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  costUsd,
  latencyMs: 0,
  ...(error ? { error } : {}),
});
const request = (fallback: boolean, attempts: number): RequestTelemetry => ({ episodeId: "e", requestId: "e:r1", seat: "ash", kind: "orders", attempts, validFirstTry: attempts === 1, fallback, errors: [] });
const nowhere: Telemetry = { recordRequest: () => {}, recordModelCall: () => {} };

function run(budgetUsd: number, controller = new AbortController()) {
  const warnings: string[] = [];
  const passed: string[] = [];
  const sink: Telemetry = { recordRequest: () => passed.push("request"), recordModelCall: () => passed.push("call") };
  const { telemetry, spend } = spendCap({ budgetUsd, sink, controller, warn: (line) => warnings.push(line) });
  return { telemetry, spend, controller, warnings, passed };
}

describe("the shared real-model runner", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads --budget as dollars or none, and refuses anything else", () => {
    expect(parseBudget("2.5")).toBe(2.5);
    expect(parseBudget("none")).toBe(Number.POSITIVE_INFINITY);
    expect(() => parseBudget("0")).toThrow();
    expect(() => parseBudget("lots")).toThrow();
    expect(budgetLabel(2.5)).toBe("budget $2.5");
    expect(budgetLabel(Number.POSITIVE_INFINITY)).toBe("no spend cap");
  });

  it("aborts once the recorded cost passes the budget, saying so, and passes every entry on", () => {
    const r = run(1);
    r.telemetry.recordModelCall(call(0.6));
    expect(r.controller.signal.aborted).toBe(false);
    r.telemetry.recordModelCall(call(0.6));
    expect(r.controller.signal.aborted).toBe(true);
    expect(String(r.controller.signal.reason)).toContain("spend cap reached: $1.2000 of $1");
    expect(r.passed).toEqual(["call", "call"]);
  });

  it("never aborts with no budget, and ignores a cost it can't count", () => {
    const r = run(Number.POSITIVE_INFINITY);
    for (let i = 0; i < 100; i++) r.telemetry.recordModelCall(call(1000));
    r.telemetry.recordModelCall(call(Number.NaN));
    expect(r.controller.signal.aborted).toBe(false);
    expect(r.spend.costUsd).toBe(100_000);
  });

  it("keeps an earlier abort's reason", () => {
    const controller = new AbortController();
    controller.abort(new Error("the terminal closed"));
    const r = run(0.1, controller);
    r.telemetry.recordModelCall(call(1));
    expect(String(r.controller.signal.reason)).toContain("the terminal closed");
  });

  it("tallies requests and calls, and warns of fallbacks and failed calls as they happen", () => {
    const r = run(100);
    r.telemetry.recordModelCall(call(0.1, "boom"));
    r.telemetry.recordRequest(request(true, 2));
    r.telemetry.recordRequest(request(false, 2));
    r.telemetry.recordRequest(request(false, 1));
    expect(r.spend).toMatchObject({ calls: 1, failedCalls: 1, requests: 3, fallbacks: 1, repaired: 1 });
    expect(r.warnings).toEqual(["  !  ash (claude-haiku-5-5) orders attempt 1 failed: boom", "  !! ash orders: fallback answer after 2 attempts"]);
  });

  it("warns nowhere when the command passes a silent warn", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { telemetry } = spendCap({ budgetUsd: 1, sink: nowhere, controller: new AbortController(), warn: () => {} });
    telemetry.recordRequest(request(true, 2));
    telemetry.recordModelCall(call(0, "boom"));
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("creates only the providers asked for, and names the missing key", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(Object.keys(createProviders(["anthropic", "anthropic"]))).toEqual(["anthropic"]);
    expect(() => createProviders(["gemini"])).toThrow("GEMINI_API_KEY is not set");
    expect(() => createProviders(["nobody"])).toThrow("no provider nobody");
  });

  it("reports requests, tokens, cost and where the logs are", () => {
    const spend = { costUsd: 0, calls: 3, failedCalls: 1, requests: 2, repaired: 1, fallbacks: 0 };
    const report = spendReport(spend, { calls: 3, costUsd: 0.5, input: 100, output: 10, cacheRead: 300, cacheWrite: 0 }, { logPath: "data/logs/x.txt", db: "data/match.db" });
    expect(report).toContain("requests 2 · model calls 3 (1 failed) · repaired 1 · fallbacks 0");
    expect(report).toContain("cache read 300 (75% of prompt tokens)");
    expect(report).toContain("cost $0.5000");
    expect(report).toContain("match db: data/match.db");
    const bare = spendReport(spend, { calls: 0, costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, { logPath: "x.txt" });
    expect(bare).toContain("(0% of prompt tokens)");
    expect(bare).not.toContain("match db");
  });
});
