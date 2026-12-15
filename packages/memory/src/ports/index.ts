import type { NotebookReader } from "@ig/core/ports";
import type { Edit, EditDraft } from "../domain/index.ts";

/** The Memory DB for memory sessions (ADR 16): read and append notebook edits. Only the CLI writes. */
export interface NotebookStore extends NotebookReader {
  /** Every edit of a contestant's notebook, in sequence order. */
  edits(contestantId: string): readonly Edit[];
  /** Appends one edit and returns its revision (its `seq`). */
  append(contestantId: string, sessionId: string, edit: EditDraft, at: string): number;
  /** The contestant's current revision: the `seq` of its last edit, or 0. */
  revision(contestantId: string): number;
  /** Every contestant with a notebook. */
  contestants(): readonly string[];
}

export type SessionStatus = "running" | "completed" | "failed";

/** One memory session's row (glossary: memory session; the domain model's ReflectionSession). */
export interface MemorySessionRow {
  readonly sessionId: string;
  readonly contestantId: string;
  readonly kind: "reflection";
  readonly episodeId: string;
  /** Linked episodes read with it (a match's aftermath, ADR 28): a completed session counts for them too. */
  readonly covers?: readonly string[];
  readonly status: SessionStatus;
  readonly startRevision: number;
  readonly endRevision?: number;
  readonly mindChanged?: boolean;
  readonly guardFired?: boolean;
  readonly turns?: number;
  readonly costUsd?: number;
  readonly error?: string;
  /** The process that runs the session, so a later run can tell a crashed session from a live one. */
  readonly pid: number;
  readonly startedAt: string;
  readonly endedAt?: string;
}

export interface SessionResult {
  readonly status: "completed" | "failed";
  readonly endRevision: number;
  readonly mindChanged: boolean;
  readonly guardFired: boolean;
  readonly turns: number;
  readonly costUsd: number;
  readonly error?: string;
}

export interface MemorySessions {
  /** Starts a session. Throws if the contestant already has a running one (one at a time per contestant). */
  start(row: Omit<MemorySessionRow, "status">): void;
  finish(sessionId: string, result: SessionResult, at: string): void;
  /** Whether the contestant has a completed reflection on this episode, or one that covered it (ADR 28). */
  completed(contestantId: string, episodeId: string): boolean;
  /** Earlier sessions of this contestant on this episode, newest first. */
  history(contestantId: string, episodeId: string): readonly MemorySessionRow[];
  /** Marks running sessions whose process is gone as failed; returns how many. */
  failStale(isAlive: (pid: number) => boolean, at: string): number;
}
