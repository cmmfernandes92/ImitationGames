import Database from "better-sqlite3";
import type { ModelCallTelemetry, RequestTelemetry, SessionCallTelemetry, SessionTelemetry, Telemetry } from "@ig/core/ports";

const SCHEMA = `
-- Telemetry is its own stream, never part of the event log (ADR 5). Linked to events by request_id.
CREATE TABLE IF NOT EXISTS requests (
  episode_id      TEXT NOT NULL,
  request_id      TEXT NOT NULL,
  seat            TEXT NOT NULL,
  kind            TEXT NOT NULL,
  attempts        INTEGER NOT NULL,
  valid_first_try INTEGER NOT NULL,
  fallback        INTEGER NOT NULL,
  errors_json     TEXT NOT NULL,
  PRIMARY KEY (episode_id, request_id)
);
CREATE TABLE IF NOT EXISTS model_calls (
  episode_id    TEXT NOT NULL,
  request_id    TEXT NOT NULL,
  attempt       INTEGER NOT NULL,
  kind          TEXT NOT NULL,
  seat          TEXT NOT NULL,
  contestant_id TEXT NOT NULL,
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL,
  prompt        TEXT NOT NULL,
  output_schema TEXT NOT NULL,
  reply         TEXT NOT NULL,
  stop_reason   TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read    INTEGER NOT NULL,
  cache_write   INTEGER NOT NULL,
  thinking      INTEGER,
  thinking_text TEXT,
  cost_usd      REAL,
  latency_ms    INTEGER NOT NULL,
  error         TEXT
);
CREATE INDEX IF NOT EXISTS model_calls_request ON model_calls (episode_id, request_id);
-- Memory sessions' turns (ADR 26): no episode, request or seat. Calls are kept by name and size; full arguments
-- only for calls that failed, since a successful create's arguments are already in the Memory DB's edits.
CREATE TABLE IF NOT EXISTS session_calls (
  session_id    TEXT NOT NULL,
  contestant_id TEXT NOT NULL,
  turn          INTEGER NOT NULL,
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL,
  calls_json    TEXT NOT NULL,
  text          TEXT NOT NULL,
  thinking_text TEXT,
  stop_reason   TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read    INTEGER NOT NULL,
  cache_write   INTEGER NOT NULL,
  thinking      INTEGER,
  cost_usd      REAL,
  latency_ms    INTEGER NOT NULL,
  error         TEXT,
  PRIMARY KEY (session_id, turn)
);
`;

export interface SqliteTelemetry extends Telemetry, SessionTelemetry {
  /** Total cost and tokens recorded for an episode. */
  totals(episodeId: string): { calls: number; costUsd: number; input: number; output: number; cacheRead: number; cacheWrite: number };
  close(): void;
}

/** Telemetry in the Match DB (ADR 19), next to the event log. Writes after `close()` are dropped. */
export function createSqliteTelemetry(filename: string): SqliteTelemetry {
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec(SCHEMA);
  // Columns added after the first real runs (15 Nov 2026); older databases get them empty.
  const columns = new Set(db.prepare<[], { name: string }>("PRAGMA table_info(model_calls)").all().map((c) => c.name));
  for (const column of ["kind", "output_schema"]) {
    if (!columns.has(column)) db.exec(`ALTER TABLE model_calls ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
  // The model's own thinking text (ADR 23): for developers and analysts, never an event.
  if (!columns.has("thinking_text")) db.exec("ALTER TABLE model_calls ADD COLUMN thinking_text TEXT");
  let open = true;

  const insertRequest = db.prepare(
    `INSERT OR REPLACE INTO requests (episode_id, request_id, seat, kind, attempts, valid_first_try, fallback, errors_json)
     VALUES (@episode_id, @request_id, @seat, @kind, @attempts, @valid_first_try, @fallback, @errors_json)`,
  );
  const insertCall = db.prepare(
    `INSERT INTO model_calls (episode_id, request_id, attempt, kind, seat, contestant_id, provider, model, prompt, output_schema, reply, stop_reason,
       input_tokens, output_tokens, cache_read, cache_write, thinking, thinking_text, cost_usd, latency_ms, error)
     VALUES (@episode_id, @request_id, @attempt, @kind, @seat, @contestant_id, @provider, @model, @prompt, @output_schema, @reply, @stop_reason,
       @input_tokens, @output_tokens, @cache_read, @cache_write, @thinking, @thinking_text, @cost_usd, @latency_ms, @error)`,
  );
  const selectTotals = db.prepare<
    [string],
    { calls: number; costUsd: number | null; input: number | null; output: number | null; cacheRead: number | null; cacheWrite: number | null }
  >(
    `SELECT COUNT(*) AS calls, SUM(cost_usd) AS costUsd, SUM(input_tokens) AS input, SUM(output_tokens) AS output,
       SUM(cache_read) AS cacheRead, SUM(cache_write) AS cacheWrite
     FROM model_calls WHERE episode_id = ?`,
  );

  const insertSessionCall = db.prepare(
    `INSERT OR REPLACE INTO session_calls (session_id, contestant_id, turn, provider, model, calls_json, text, thinking_text, stop_reason,
       input_tokens, output_tokens, cache_read, cache_write, thinking, cost_usd, latency_ms, error)
     VALUES (@session_id, @contestant_id, @turn, @provider, @model, @calls_json, @text, @thinking_text, @stop_reason,
       @input_tokens, @output_tokens, @cache_read, @cache_write, @thinking, @cost_usd, @latency_ms, @error)`,
  );

  return {
    recordSessionCall(entry: SessionCallTelemetry) {
      if (!open) return;
      insertSessionCall.run({
        session_id: entry.sessionId,
        contestant_id: entry.contestantId,
        turn: entry.turn,
        provider: entry.provider,
        model: entry.model,
        calls_json: JSON.stringify(entry.calls),
        text: entry.text,
        thinking_text: entry.thinking ?? null,
        stop_reason: entry.stopReason,
        input_tokens: entry.usage.input,
        output_tokens: entry.usage.output,
        cache_read: entry.usage.cacheRead,
        cache_write: entry.usage.cacheWrite,
        thinking: entry.usage.thinking ?? null,
        cost_usd: Number.isFinite(entry.costUsd) ? entry.costUsd : null,
        latency_ms: entry.latencyMs,
        error: entry.error ?? null,
      });
    },
    recordRequest(entry: RequestTelemetry) {
      if (!open) return;
      insertRequest.run({
        episode_id: entry.episodeId,
        request_id: entry.requestId,
        seat: entry.seat,
        kind: entry.kind,
        attempts: entry.attempts,
        valid_first_try: entry.validFirstTry ? 1 : 0,
        fallback: entry.fallback ? 1 : 0,
        errors_json: JSON.stringify(entry.errors),
      });
    },
    recordModelCall(entry: ModelCallTelemetry) {
      if (!open) return;
      insertCall.run({
        episode_id: entry.episodeId,
        request_id: entry.requestId,
        attempt: entry.attempt,
        kind: entry.kind,
        seat: entry.seat,
        contestant_id: entry.contestantId,
        provider: entry.provider,
        model: entry.model,
        prompt: entry.prompt,
        output_schema: entry.outputSchema,
        reply: entry.reply,
        stop_reason: entry.stopReason,
        input_tokens: entry.usage.input,
        output_tokens: entry.usage.output,
        cache_read: entry.usage.cacheRead,
        cache_write: entry.usage.cacheWrite,
        thinking: entry.usage.thinking ?? null,
        thinking_text: entry.thinking ?? null,
        cost_usd: Number.isFinite(entry.costUsd) ? entry.costUsd : null,
        latency_ms: entry.latencyMs,
        error: entry.error ?? null,
      });
    },
    totals(episodeId) {
      const row = selectTotals.get(episodeId);
      return {
        calls: row?.calls ?? 0,
        costUsd: row?.costUsd ?? 0,
        input: row?.input ?? 0,
        output: row?.output ?? 0,
        cacheRead: row?.cacheRead ?? 0,
        cacheWrite: row?.cacheWrite ?? 0,
      };
    },
    close() {
      open = false;
      db.close();
    },
  };
}
