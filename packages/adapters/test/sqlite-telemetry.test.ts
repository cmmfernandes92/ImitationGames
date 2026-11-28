import type { ModelCallTelemetry, RequestTelemetry } from "@ig/core/ports";
import Database from "better-sqlite3";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteTelemetry } from "../src/sqlite-telemetry.ts";

const call = (episodeId: string, requestId: string, extra: Partial<ModelCallTelemetry> = {}): ModelCallTelemetry => ({
  episodeId,
  requestId,
  seat: "akela",
  contestantId: "c1",
  attempt: 1,
  kind: "vote",
  provider: "anthropic",
  model: "claude-haiku-5-5",
  prompt: "p",
  outputSchema: "{}",
  reply: "{}",
  stopReason: "end_turn",
  usage: { input: 100, output: 10, cacheRead: 50, cacheWrite: 5, thinking: 3 },
  costUsd: 0.25,
  latencyMs: 40,
  ...extra,
});

const request: RequestTelemetry = {
  episodeId: "e1",
  requestId: "r1",
  seat: "akela",
  kind: "vote",
  attempts: 1,
  validFirstTry: true,
  fallback: false,
  errors: [],
};

describe("sqlite telemetry", () => {
  it("keeps the model's own thinking text with its call, for developers only (ADR 23)", () => {
    const file = join(mkdtempSync(join(tmpdir(), "telemetry-")), "match.db");
    const t = createSqliteTelemetry(file);
    t.recordModelCall(call("e1", "r1", { thinking: "Two seer claims; one is lying." }));
    t.recordModelCall(call("e1", "r2"));
    t.close();
    const db = new Database(file, { readonly: true });
    const rows = db.prepare("SELECT request_id, thinking_text FROM model_calls ORDER BY rowid").all();
    db.close();
    expect(rows).toEqual([
      { request_id: "r1", thinking_text: "Two seer claims; one is lying." },
      { request_id: "r2", thinking_text: null },
    ]);
  });

  it("records requests and calls and sums totals per episode", () => {
    const t = createSqliteTelemetry(":memory:");
    t.recordRequest(request);
    t.recordRequest(request); // same key: replaced, not an error
    t.recordModelCall(call("e1", "r1"));
    t.recordModelCall(call("e1", "r1", { attempt: 2, costUsd: 0.5, usage: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } }));
    t.recordModelCall(call("e2", "r9", { costUsd: 100 }));
    expect(t.totals("e1")).toEqual({ calls: 2, costUsd: 0.75, input: 101, output: 12, cacheRead: 53, cacheWrite: 9 });
    expect(t.totals("e2").calls).toBe(1);
    t.close();
  });

  it("treats NaN cost as unknown and returns zeros for an unknown episode", () => {
    const t = createSqliteTelemetry(":memory:");
    t.recordModelCall(call("e1", "r1", { costUsd: Number.NaN }));
    expect(t.totals("e1")).toMatchObject({ calls: 1, costUsd: 0 });
    expect(t.totals("nope")).toEqual({ calls: 0, costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    t.close();
  });

  it("drops writes after close without throwing", () => {
    const t = createSqliteTelemetry(":memory:");
    t.close();
    expect(() => t.recordRequest(request)).not.toThrow();
    expect(() => t.recordModelCall(call("e1", "r1"))).not.toThrow();
  });
});
