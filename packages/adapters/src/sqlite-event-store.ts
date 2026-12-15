import Database from "better-sqlite3";
import type { Audience, Ending, EventEnvelope } from "@ig/core/domain";
import type { EpisodeRecord, EpisodeSetup, EventStore, NewEpisode } from "@ig/core/ports";
import { assertAppendable, assertCanonSettable, withMatchCanon } from "./event-store-rules.ts";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS episodes (
  episode_id      TEXT PRIMARY KEY,
  module_id       TEXT NOT NULL,
  ruleset_version TEXT NOT NULL,
  seed            TEXT NOT NULL,
  config_json     TEXT NOT NULL,
  seats_json      TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('running', 'ended')),
  ending_json     TEXT,
  created_at      TEXT NOT NULL,
  ended_at        TEXT
);
-- One events table: envelope columns plus a JSON payload.
CREATE TABLE IF NOT EXISTS events (
  episode_id    TEXT NOT NULL REFERENCES episodes (episode_id),
  seq           INTEGER NOT NULL,
  event_id      TEXT NOT NULL UNIQUE,
  round         INTEGER NOT NULL,
  phase         TEXT NOT NULL,
  audience_json TEXT NOT NULL,
  type          TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  PRIMARY KEY (episode_id, seq)
) WITHOUT ROWID;
`;

interface EpisodeRow {
  episode_id: string;
  module_id: string;
  ruleset_version: string;
  seed: string;
  config_json: string;
  seats_json: string;
  status: "running" | "ended";
  ending_json: string | null;
  created_at: string;
  ended_at: string | null;
  canon: number;
  canon_locked_by: string | null;
  setup_json: string | null;
  linked_to: string | null;
}

interface EventRow {
  episode_id: string;
  seq: number;
  event_id: string;
  round: number;
  phase: string;
  audience_json: string;
  type: string;
  payload_json: string;
}

/** The Match DB's event store: SQLite in WAL mode (ADR 19). Pass ":memory:" for a throwaway database. */
export function createSqliteEventStore(filename: string): EventStore & { close(): void } {
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  // Columns added for memory (5 Dec 2026, ADR 11); older databases get them with every episode not canon.
  const columns = new Set(db.prepare<[], { name: string }>("PRAGMA table_info(episodes)").all().map((c) => c.name));
  if (!columns.has("canon")) db.exec("ALTER TABLE episodes ADD COLUMN canon INTEGER NOT NULL DEFAULT 0");
  if (!columns.has("canon_locked_by")) db.exec("ALTER TABLE episodes ADD COLUMN canon_locked_by TEXT");
  if (!columns.has("setup_json")) db.exec("ALTER TABLE episodes ADD COLUMN setup_json TEXT");
  // Added for linked episodes (ADR 28): the match an aftermath belongs to.
  if (!columns.has("linked_to")) db.exec("ALTER TABLE episodes ADD COLUMN linked_to TEXT");
  db.exec("CREATE INDEX IF NOT EXISTS episodes_linked_to ON episodes (linked_to)");

  const insertEpisode = db.prepare(
    `INSERT INTO episodes (episode_id, module_id, ruleset_version, seed, config_json, seats_json, status, created_at, canon, setup_json, linked_to)
     VALUES (@episode_id, @module_id, @ruleset_version, @seed, @config_json, @seats_json, 'running', @created_at, @canon, @setup_json, @linked_to)`,
  );
  const updateCanon = db.prepare("UPDATE episodes SET canon = @canon WHERE episode_id = @episode_id AND canon_locked_by IS NULL");
  const lock = db.prepare("UPDATE episodes SET canon_locked_by = COALESCE(canon_locked_by, @session) WHERE episode_id = @episode_id AND canon = 1");
  const selectEpisode = db.prepare<[string], EpisodeRow>("SELECT * FROM episodes WHERE episode_id = ?");
  const selectEpisodes = db.prepare<[], EpisodeRow>("SELECT * FROM episodes ORDER BY created_at, episode_id");
  const countEvents = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM events WHERE episode_id = ?");
  const insertEvent = db.prepare(
    `INSERT INTO events (episode_id, seq, event_id, round, phase, audience_json, type, payload_json)
     VALUES (@episode_id, @seq, @event_id, @round, @phase, @audience_json, @type, @payload_json)`,
  );
  const selectEvents = db.prepare<[string], EventRow>("SELECT * FROM events WHERE episode_id = ? ORDER BY seq");
  const finish = db.prepare(
    "UPDATE episodes SET status = 'ended', ending_json = @ending_json, ended_at = @ended_at WHERE episode_id = @episode_id",
  );

  /** An episode as readers see it: a linked one with its match's canon flag. */
  const read = (row: EpisodeRow): EpisodeRecord => {
    if (!row.linked_to) return toEpisode(row);
    const match = selectEpisode.get(row.linked_to);
    return withMatchCanon(toEpisode(row), match ? toEpisode(match) : undefined);
  };

  const append = db.transaction((envelope: EventEnvelope) => {
    const episode = selectEpisode.get(envelope.episodeId);
    const length = countEvents.get(envelope.episodeId)?.n ?? 0;
    assertAppendable(episode ? read(episode) : undefined, length, envelope);
    insertEvent.run({
      episode_id: envelope.episodeId,
      seq: envelope.seq,
      event_id: envelope.id,
      round: envelope.at.round,
      phase: envelope.at.phase,
      audience_json: JSON.stringify(envelope.audience),
      type: envelope.event.type,
      payload_json: JSON.stringify(envelope.event),
    });
  });

  return {
    createEpisode(episode: NewEpisode) {
      insertEpisode.run({
        episode_id: episode.episodeId,
        module_id: episode.moduleId,
        ruleset_version: episode.rulesetVersion,
        seed: episode.seed,
        config_json: JSON.stringify(episode.config),
        seats_json: JSON.stringify(episode.seats),
        created_at: episode.createdAt,
        // A linked episode holds no canon flag of its own (ADR 11).
        canon: episode.canon && !episode.linkedTo ? 1 : 0,
        setup_json: episode.setup ? JSON.stringify(episode.setup) : null,
        linked_to: episode.linkedTo ?? null,
      });
    },
    setCanon(episodeId, canon) {
      const row = selectEpisode.get(episodeId);
      if (!row) throw new Error(`unknown episode ${episodeId}`);
      assertCanonSettable(toEpisode(row));
      if (row.canon_locked_by) throw new Error(`episode ${episodeId}: canon is locked by memory session ${row.canon_locked_by}`);
      updateCanon.run({ episode_id: episodeId, canon: canon ? 1 : 0 });
    },
    // Reading a linked episode locks its match, whose flag it follows (ADR 11).
    lockCanon: (episodeId, sessionId) => lock.run({ episode_id: selectEpisode.get(episodeId)?.linked_to ?? episodeId, session: sessionId }).changes > 0,
    append: (envelope) => append(envelope),
    finishEpisode(episodeId, ending: Ending, endedAt) {
      const result = finish.run({ episode_id: episodeId, ending_json: JSON.stringify(ending), ended_at: endedAt });
      if (result.changes === 0) throw new Error(`unknown episode ${episodeId}`);
    },
    getEpisode(episodeId) {
      const row = selectEpisode.get(episodeId);
      return row ? read(row) : undefined;
    },
    listEpisodes: () => selectEpisodes.all().map(read),
    readEvents: (episodeId) => selectEvents.all(episodeId).map(toEnvelope),
    close: () => db.close(),
  };
}

function toEpisode(row: EpisodeRow): EpisodeRecord {
  return {
    episodeId: row.episode_id,
    moduleId: row.module_id,
    rulesetVersion: row.ruleset_version,
    seed: row.seed,
    config: JSON.parse(row.config_json),
    seats: JSON.parse(row.seats_json),
    status: row.status,
    createdAt: row.created_at,
    ...(row.ending_json ? { ending: JSON.parse(row.ending_json) as Ending } : {}),
    ...(row.ended_at ? { endedAt: row.ended_at } : {}),
    ...(row.canon ? { canon: true } : {}),
    ...(row.canon_locked_by ? { canonLockedBy: row.canon_locked_by } : {}),
    ...(row.setup_json ? { setup: JSON.parse(row.setup_json) as EpisodeSetup } : {}),
    ...(row.linked_to ? { linkedTo: row.linked_to } : {}),
  };
}

function toEnvelope(row: EventRow): EventEnvelope {
  return {
    id: row.event_id,
    episodeId: row.episode_id,
    seq: row.seq,
    at: { round: row.round, phase: row.phase },
    audience: JSON.parse(row.audience_json) as Audience,
    event: JSON.parse(row.payload_json),
  };
}
