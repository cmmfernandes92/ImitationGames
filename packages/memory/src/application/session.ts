// One reflection: a native tool session (ADR 26) between a contestant and its archive and notebook. It ends
// completed only after `finish` or a clean stop, past the finish guard; anything else fails, keeping its edits.
import type { ModelEffort } from "@ig/core/domain";
import type { Clock, SessionTelemetry, ToolCall, ToolSessionInput, ToolSessionProvider, ToolTurn } from "@ig/core/ports";
import { foldNotebook, isNotebookCommand, listing, NOTEBOOK_LIMITS, runNotebookCommand, touchesMind, type NotebookLimits } from "../domain/index.ts";
import type { MemorySessions, NotebookStore, SessionResult } from "../ports/index.ts";
import type { Archive, ArchiveEpisode } from "./archive.ts";
import { finishGuard, reflectionOpening, reflectionSystem } from "./prompt.ts";
import { REFLECTION_TOOLS } from "./tools.ts";

export interface ReflectionJob {
  readonly sessionId: string;
  readonly contestantId: string;
  /** The name the contestant plays under, for example "Claude Opus". */
  readonly contestantName: string;
  /** The episode this reflection is about; it must be in the archive. */
  readonly episode: ArchiveEpisode;
  readonly archive: Archive;
  readonly provider: ToolSessionProvider;
  readonly model: string;
  readonly effort?: ModelEffort;
  /** Only the episode's aftermath is new: the match itself was reflected on before the aftermath ended (ADR 28). */
  readonly onlyAftermath?: boolean;
}

export interface ReflectionDeps {
  readonly notebook: NotebookStore;
  readonly sessions: MemorySessions;
  readonly clock: Clock;
  readonly telemetry?: SessionTelemetry;
  readonly limits?: NotebookLimits;
  readonly maxTurns?: number;
  readonly costCapUsd?: number;
  readonly maxOutputTokens?: number;
  /** The process id stored on the session row, so a crashed session can be told apart later. */
  readonly pid: number;
  readonly signal?: AbortSignal;
}

export interface ReflectionOutcome extends SessionResult {
  readonly sessionId: string;
  readonly contestantId: string;
  readonly toolCalls: number;
  readonly toolErrors: number;
  readonly mindChars: number;
}

/** Stop reasons that mean the model finished its turn on its own (ADR 25's shared vocabulary). */
const CLEAN_STOP = new Set(["end_turn", "tool_use"]);

export async function runReflection(job: ReflectionJob, deps: ReflectionDeps): Promise<ReflectionOutcome> {
  const limits = deps.limits ?? NOTEBOOK_LIMITS;
  const maxTurns = deps.maxTurns ?? 30;
  const costCap = deps.costCapUsd ?? 1;
  const c = job.contestantId;
  const failedToStart = (error: string): ReflectionOutcome => ({
    sessionId: job.sessionId, contestantId: c, status: "failed", endRevision: deps.notebook.revision(c), mindChanged: false, guardFired: false,
    turns: 0, costUsd: 0, error, toolCalls: 0, toolErrors: 0, mindChars: deps.notebook.mind(c)?.text.length ?? 0,
  });
  const startRevision = deps.notebook.revision(c);
  const mindAtStart = deps.notebook.mind(c)?.text;
  const previous = deps.sessions.history(c, job.episode.episodeId)[0];
  try {
    deps.sessions.start({
      sessionId: job.sessionId,
      contestantId: c,
      kind: "reflection",
      episodeId: job.episode.episodeId,
      ...(job.episode.after ? { covers: [job.episode.after.episodeId] } : {}),
      startRevision,
      pid: deps.pid,
      startedAt: deps.clock.now(),
    });
  } catch (err) {
    // Another session of this contestant is running: nothing of ours started, so there is no row to finish.
    return failedToStart(message(err));
  }

  let mindTouched = false;
  let guardFired = false;
  let turns = 0;
  let cost = 0;
  let toolCalls = 0;
  let toolErrors = 0;
  let status: "completed" | "failed" | undefined;
  let error: string | undefined;

  try {
    const files = () => foldNotebook(deps.notebook.edits(c));
    const session = job.provider.startToolSession({
      model: job.model,
      system: reflectionSystem(job.contestantName, limits),
      firstMessage: reflectionOpening(job.episode, listing(files()), previous?.status === "failed" ? { reason: failureReason(previous.error) } : undefined, job.onlyAftermath === true),
      tools: REFLECTION_TOOLS,
      maxOutputTokens: deps.maxOutputTokens ?? 16_000,
      ...(job.effort ? { effort: job.effort } : {}),
      ...(deps.signal ? { signal: deps.signal } : {}),
    });

    let input: ToolSessionInput | undefined;
    const mindEmpty = () => !(deps.notebook.mind(c)?.text.trim());
    const needsGuard = () => !guardFired && (!mindTouched || mindEmpty());

    const run = (call: ToolCall): { output: string; error: boolean } => {
      if (call.name === "list_matches") return { output: job.archive.listMatches(), error: false };
      if (call.name === "read_match") return job.archive.readMatch(call.args.match_id, call.args.from_round, call.args.to_round, call.args.from_line);
      if (isNotebookCommand(call.name)) {
        const result = runNotebookCommand(files(), call.name, call.args, limits);
        if (result.edit) {
          deps.notebook.append(c, job.sessionId, result.edit, deps.clock.now());
          if (touchesMind(result.edit)) mindTouched = true;
        }
        return { output: result.output, error: result.error };
      }
      return { output: `Error: there is no tool ${call.name}. Tools: ${REFLECTION_TOOLS.map((t) => t.name).join(", ")}.`, error: true };
    };

    while (!status) {
      if (turns >= maxTurns) {
        status = "failed";
        error = `turn cap (${maxTurns})`;
        break;
      }
      let turn: ToolTurn;
      try {
        turn = await session.next(input);
      } catch (err) {
        status = "failed";
        error = message(err);
        deps.telemetry?.recordSessionCall({ sessionId: job.sessionId, contestantId: c, turn: turns + 1, provider: job.provider.name, model: job.model, calls: [], text: "", stopReason: "error", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0, latencyMs: 0, error });
        break;
      }
      turns++;
      cost += turn.costUsd;
      const clean = CLEAN_STOP.has(turn.stopReason);

      // A turn that didn't end cleanly (cut off, declined) is not run: its calls may be half-written.
      let finished = false;
      const results: { call: ToolCall; output: string; error: boolean }[] = [];
      if (clean) {
        // Every call but finish runs first, in order; finish is judged last, against the others' results.
        for (const call of turn.calls) if (call.name !== "finish") results.push({ call, ...run(call) });
        for (const call of turn.calls.filter((x) => x.name === "finish")) {
          if (results.some((r) => r.error)) results.push({ call, output: "Not ended: another call in this turn failed (see its result). Fix it, then call finish.", error: true });
          else if (needsGuard()) {
            const empty = mindEmpty();
            guardFired = true;
            results.push({ call, output: finishGuard(empty, "after-finish"), error: false });
          } else {
            finished = true;
            results.push({ call, output: "Session ended.", error: false });
          }
        }
      }
      const inOrder = turn.calls.flatMap((call) => results.filter((r) => r.call === call));
      toolCalls += inOrder.length;
      toolErrors += inOrder.filter((r) => r.error).length;
      deps.telemetry?.recordSessionCall({
        sessionId: job.sessionId,
        contestantId: c,
        turn: turns,
        provider: job.provider.name,
        model: turn.model,
        calls: (clean ? inOrder : turn.calls.map((call) => ({ call, output: "", error: true }))).map((r) => {
          const args = JSON.stringify(r.call.args);
          return { name: r.call.name, argsChars: args.length, outputChars: r.output.length, error: r.error, ...(r.error ? { args } : {}) };
        }),
        text: turn.text,
        ...(turn.thinkingSummary ? { thinking: turn.thinkingSummary } : {}),
        stopReason: turn.stopReason,
        usage: turn.usage,
        costUsd: turn.costUsd,
        latencyMs: turn.latencyMs,
      });

      if (!clean) {
        status = "failed";
        error = `stopped: ${turn.stopReason}`;
      } else if (finished) {
        status = "completed";
      } else if (inOrder.length) {
        input = { kind: "results", results: inOrder.map((r) => ({ callId: r.call.id, output: r.output })) };
      } else if (needsGuard()) {
        // A clean stop without finish gets the same guard, as a plain message.
        const empty = mindEmpty();
        guardFired = true;
        input = { kind: "message", text: finishGuard(empty, "after-stop") };
      } else if (toolCalls === 0) {
        // Prose only, never a tool: nothing was read or written, so it doesn't count as a reflection.
        status = "failed";
        error = "ended without using any tool";
      } else {
        status = "completed";
      }
      if (!status && cost > costCap) {
        status = "failed";
        error = `cost cap ($${costCap})`;
      }
    }
  } catch (err) {
    // Anything unexpected (a store or telemetry write, a bug) fails this session alone, never the whole run.
    status = "failed";
    error = message(err);
  }

  const mindNow = deps.notebook.mind(c)?.text;
  const result: SessionResult = {
    status: status ?? "failed",
    endRevision: deps.notebook.revision(c),
    mindChanged: mindNow !== mindAtStart,
    guardFired,
    turns,
    costUsd: cost,
    ...(error ? { error } : {}),
  };
  try {
    deps.sessions.finish(job.sessionId, result, deps.clock.now());
  } catch {
    // The row stays running; the next run marks it failed when its process is gone.
  }
  return { ...result, sessionId: job.sessionId, contestantId: c, toolCalls, toolErrors, mindChars: mindNow?.length ?? 0 };
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Why an earlier session was cut short, in a few fixed words for the retry's opening. Provider error text never
 * reaches a prompt: it differs per provider (principle 4) and can name things prompts never mention (ADR 23).
 */
export function failureReason(error: string | undefined): string {
  if (!error) return "it did not finish";
  if (error.startsWith("stopped: max_tokens")) return "it ran out of room";
  if (error.startsWith("stopped: refusal")) return "the answer was declined";
  if (error.startsWith("turn cap")) return "it reached its turn limit";
  if (error.startsWith("cost cap")) return "it reached its cost limit";
  if (error.startsWith("ended without using any tool")) return "it ended without using a tool";
  if (error.includes("process running it stopped")) return "the program running it stopped";
  return "an error on the service's side";
}
