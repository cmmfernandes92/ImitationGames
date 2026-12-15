import Database from "better-sqlite3";
import { existsSync } from "node:fs";
import type { NotebookReader } from "@ig/core/ports";
import { foldNotebook, MIND_PATH, type Edit, type EditDraft } from "@ig/memory/domain";
import type { MemorySessionRow, MemorySessions, NotebookStore, SessionResult } from "@ig/memory/ports";

// The Memory DB (ADR 16): notebooks as append-only edits, and memory sessions. Episodes open it read-only;
// only the CLI's memory sessions write. A single process writes synchronously (better-sqlite3), and each
// contestant has at most one running session, so edits never interleave.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS edits (
  contestant_id TEXT NOT NULL,
  seq           INTEGER NOT NULL,
  session_id    TEXT NOT NULL,
  op            TEXT NOT NULL CHECK (op IN ('create', 'str_replace', 'insert', 'delete', 'rename')),
  path          TEXT NOT NULL,
  content       TEXT,
  new_path      TEXT,
  at            TEXT NOT NULL,
  PRIMARY KEY (contestant_id, seq)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sessions (
  session_id     TEXT PRIMARY KEY,
  contestant_id  TEXT NOT NULL,
  kind           TEXT NOT NULL,
  episode_id     TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  start_revision INTEGER NOT NULL,
  end_revision   INTEGER,
  mind_changed   INTEGER,
  guard_fired    INTEGER,
  turns          INTEGER,
  cost_usd       REAL,
  error          TEXT,
  pid            INTEGER NOT NULL,
  started_at     TEXT NOT NULL,
  ended_at       TEXT
);
-- One running session per contestant at a time.
CREATE UNIQUE INDEX IF NOT EXISTS one_running_session ON sessions (contestant_id) WHERE status = 'running';
`;

interface EditRow {
  contestant_id: string;
  seq: number;
  session_id: string;
  op: Edit["op"];
  path: string;
  content: string | null;
  new_path: string | null;
  at: string;
}

interface SessionRow {
  session_id: string;
  contestant_id: string;
  kind: "reflection";
  episode_id: string;
  covers_json: string | null;
  status: MemorySessionRow["status"];
  start_revision: number;
  end_revision: number | null;
  mind_changed: number | null;
  guard_fired: number | null;
  turns: number | null;
  cost_usd: number | null;
  error: string | null;
  pid: number;
  started_at: string;
  ended_at: string | null;
}

const toEdit = (r: EditRow): Edit => ({
  seq: r.seq,
  sessionId: r.session_id,
  op: r.op,
  path: r.path,
  at: r.at,
  ...(r.content !== null ? { content: r.content } : {}),
  ...(r.new_path !== null ? { newPath: r.new_path } : {}),
});

const toSession = (r: SessionRow): MemorySessionRow => ({
  sessionId: r.session_id,
  contestantId: r.contestant_id,
  kind: r.kind,
  episodeId: r.episode_id,
  ...(r.covers_json ? { covers: JSON.parse(r.covers_json) as string[] } : {}),
  status: r.status,
  startRevision: r.start_revision,
  pid: r.pid,
  startedAt: r.started_at,
  ...(r.end_revision !== null ? { endRevision: r.end_revision } : {}),
  ...(r.mind_changed !== null ? { mindChanged: r.mind_changed === 1 } : {}),
  ...(r.guard_fired !== null ? { guardFired: r.guard_fired === 1 } : {}),
  ...(r.turns !== null ? { turns: r.turns } : {}),
  ...(r.cost_usd !== null ? { costUsd: r.cost_usd } : {}),
  ...(r.error !== null ? { error: r.error } : {}),
  ...(r.ended_at !== null ? { endedAt: r.ended_at } : {}),
});

/**
 * Reads minds for episodes over a read-only connection (ADR 16). A missing file means no notebooks yet (`exists` is
 * false, so the caller can say so); any other failure to open it is thrown, never read as "no minds".
 */
export function createSqliteNotebookReader(filename: string): NotebookReader & { readonly exists: boolean; close(): void } {
  const db = existsSync(filename) ? new Database(filename, { readonly: true, fileMustExist: true }) : undefined;
  const select = db?.prepare<[string], EditRow>("SELECT * FROM edits WHERE contestant_id = ? ORDER BY seq");
  return {
    mind(contestantId) {
      if (!select) return undefined;
      const edits = select.all(contestantId).map(toEdit);
      const text = foldNotebook(edits).get(MIND_PATH);
      return text === undefined ? undefined : { text, revision: edits.at(-1)?.seq ?? 0 };
    },
    exists: db !== undefined,
    close: () => db?.close(),
  };
}

/** The Memory DB for memory sessions: notebooks and session rows. Pass ":memory:" for a throwaway database. */
export function createSqliteMemoryStore(filename: string): NotebookStore & MemorySessions & { close(): void } {
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.exec(SCHEMA);
  // Added for linked episodes (ADR 28): the aftermath a reflection on its match read too.
  const sessionColumns = new Set(db.prepare<[], { name: string }>("PRAGMA table_info(sessions)").all().map((c) => c.name));
  if (!sessionColumns.has("covers_json")) db.exec("ALTER TABLE sessions ADD COLUMN covers_json TEXT");

  const selectEdits = db.prepare<[string], EditRow>("SELECT * FROM edits WHERE contestant_id = ? ORDER BY seq");
  const lastSeq = db.prepare<[string], { seq: number | null }>("SELECT MAX(seq) AS seq FROM edits WHERE contestant_id = ?");
  const insertEdit = db.prepare(
    "INSERT INTO edits (contestant_id, seq, session_id, op, path, content, new_path, at) VALUES (@contestant_id, @seq, @session_id, @op, @path, @content, @new_path, @at)",
  );
  const selectContestants = db.prepare<[], { contestant_id: string }>("SELECT DISTINCT contestant_id FROM edits ORDER BY contestant_id");
  const insertSession = db.prepare(
    `INSERT INTO sessions (session_id, contestant_id, kind, episode_id, covers_json, status, start_revision, pid, started_at)
     VALUES (@session_id, @contestant_id, @kind, @episode_id, @covers_json, 'running', @start_revision, @pid, @started_at)`,
  );
  const finishSession = db.prepare(
    `UPDATE sessions SET status = @status, end_revision = @end_revision, mind_changed = @mind_changed, guard_fired = @guard_fired,
     turns = @turns, cost_usd = @cost_usd, error = @error, ended_at = @ended_at WHERE session_id = @session_id`,
  );
  const selectCompleted = db.prepare<[{ c: string; e: string }], { n: number }>(
    // A session counts for its episode and for the linked episodes it covered (ADR 28).
    "SELECT COUNT(*) AS n FROM sessions WHERE contestant_id = @c AND status = 'completed' AND (episode_id = @e OR EXISTS (SELECT 1 FROM json_each(covers_json) WHERE value = @e))",
  );
  const selectHistory = db.prepare<[string, string], SessionRow>("SELECT * FROM sessions WHERE contestant_id = ? AND episode_id = ? ORDER BY started_at DESC, rowid DESC");
  const selectRunning = db.prepare<[], SessionRow>("SELECT * FROM sessions WHERE status = 'running'");
  const failOne = db.prepare("UPDATE sessions SET status = 'failed', error = 'the process running it stopped', ended_at = @at WHERE session_id = @session_id");

  const edits = (contestantId: string) => selectEdits.all(contestantId).map(toEdit);
  const revision = (contestantId: string) => lastSeq.get(contestantId)?.seq ?? 0;

  return {
    edits,
    revision,
    mind(contestantId) {
      const all = edits(contestantId);
      const text = foldNotebook(all).get(MIND_PATH);
      return text === undefined ? undefined : { text, revision: all.at(-1)?.seq ?? 0 };
    },
    append(contestantId, sessionId, edit: EditDraft, at) {
      const seq = revision(contestantId) + 1;
      insertEdit.run({ contestant_id: contestantId, seq, session_id: sessionId, op: edit.op, path: edit.path, content: edit.content ?? null, new_path: edit.newPath ?? null, at });
      return seq;
    },
    contestants: () => selectContestants.all().map((r) => r.contestant_id),
    start(row) {
      try {
        insertSession.run({
          session_id: row.sessionId,
          contestant_id: row.contestantId,
          kind: row.kind,
          episode_id: row.episodeId,
          covers_json: row.covers?.length ? JSON.stringify(row.covers) : null,
          start_revision: row.startRevision,
          pid: row.pid,
          started_at: row.startedAt,
        });
      } catch (err) {
        if (String(err).includes("UNIQUE")) throw new Error(`${row.contestantId} already has a memory session running`);
        throw err;
      }
    },
    finish(sessionId, result: SessionResult, at) {
      finishSession.run({
        session_id: sessionId,
        status: result.status,
        end_revision: result.endRevision,
        mind_changed: result.mindChanged ? 1 : 0,
        guard_fired: result.guardFired ? 1 : 0,
        turns: result.turns,
        cost_usd: result.costUsd,
        error: result.error ?? null,
        ended_at: at,
      });
    },
    completed: (contestantId, episodeId) => (selectCompleted.get({ c: contestantId, e: episodeId })?.n ?? 0) > 0,
    history: (contestantId, episodeId) => selectHistory.all(contestantId, episodeId).map(toSession),
    failStale(isAlive, at) {
      const stale = selectRunning.all().filter((r) => !isAlive(r.pid));
      for (const r of stale) failOne.run({ session_id: r.session_id, at });
      return stale.length;
    },
    close: () => db.close(),
  };
}
