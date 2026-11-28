import type { EpisodeId, Request, Seat, SeatView } from "../domain/index.ts";
import { ModelCallError, type Agent, type ModelProvider, type ModelUsage, type Telemetry } from "../ports/index.ts";
import { answerFor, promptText, renderPrompt, type PromptIdentity, type PromptKit } from "./prompt-renderer.ts";

export interface AIAgentOptions {
  readonly episodeId: EpisodeId;
  /** An AI seat: its `binding` names the model that answers (ADR 17). */
  readonly seat: Seat;
  readonly provider: ModelProvider;
  readonly identity: PromptIdentity;
  readonly kit: PromptKit;
  /** The contestant's pinned notes, loaded into every prompt (glossary: pinned memory). */
  readonly pinnedNotes?: string;
  /**
   * For a guided seat (glossary): the human director's current direction, awaited before each call,
   * so a direction asked for at the start of a phase is in place before the seat answers.
   */
  readonly direction?: (view: SeatView, request: Request) => Promise<string | undefined>;
  readonly maxOutputTokens: number;
  readonly telemetry?: Telemetry;
  /** Called with errors that make every later call fail too (a rejected key, a malformed request). */
  readonly onFatal?: (error: Error) => void;
}

const NO_USAGE: ModelUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/**
 * An agent that answers by asking a model (glossary: AIAgent). Every call is rendered fresh
 * from the seat's view (ADR 6); the runner validates the reply and owns repair and fallback (ADR 8).
 */
export function createAIAgent(options: AIAgentOptions): Agent {
  const { episodeId, seat, provider, identity, kit, maxOutputTokens, telemetry } = options;
  const binding = seat.binding;
  if (!binding) throw new Error(`seat ${seat.seatId} has no model binding`);

  return {
    async act(view, request, actOptions) {
      const direction = options.direction ? await options.direction(view, request) : undefined;
      const prompt = renderPrompt({
        identity,
        kit,
        view,
        request,
        ...(options.pinnedNotes ? { pinnedNotes: options.pinnedNotes } : {}),
        ...(direction ? { direction } : {}),
      });
      const record = {
        episodeId,
        requestId: request.requestId,
        seat: seat.seatId,
        contestantId: seat.contestantId,
        attempt: request.repair === undefined ? 1 : 2,
        kind: request.kind,
        provider: binding.provider,
        prompt: promptText(prompt),
        outputSchema: JSON.stringify(prompt.schema),
      };

      let reply;
      try {
        reply = await provider.complete({
          model: binding.model,
          system: prompt.system,
          user: prompt.user,
          output: { name: "answer", schema: prompt.schema },
          maxOutputTokens,
          ...(binding.effort ? { effort: binding.effort } : {}),
          ...(actOptions?.signal ? { signal: actOptions.signal } : {}),
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        telemetry?.recordModelCall({
          ...record,
          model: binding.model,
          reply: "",
          stopReason: "error",
          // A failed retry still carries what its billed first attempt cost.
          usage: err instanceof ModelCallError && err.spent ? err.spent.usage : NO_USAGE,
          costUsd: err instanceof ModelCallError && err.spent ? err.spent.costUsd : 0,
          latencyMs: 0,
          error: error.message,
        });
        if (err instanceof ModelCallError && err.fatal) options.onFatal?.(error);
        throw error;
      }

      let answer: unknown;
      let error: string | undefined;
      if (reply.stopReason !== "end_turn") {
        error = `the model stopped with ${reply.stopReason}`;
      } else {
        try {
          answer = answerFor(JSON.parse(reply.text), request.kind);
          if (answer === undefined) error = `the reply left the "${request.kind}" field empty`;
        } catch {
          error = "the reply was not valid JSON";
        }
      }
      telemetry?.recordModelCall({
        ...record,
        model: reply.model,
        reply: reply.text,
        stopReason: reply.stopReason,
        // The model's own thinking goes to telemetry only, never into the game (ADR 23).
        ...(reply.thinkingSummary ? { thinking: reply.thinkingSummary } : {}),
        usage: reply.usage,
        costUsd: reply.costUsd,
        latencyMs: reply.latencyMs,
        ...(error ? { error } : {}),
      });
      if (error) throw new Error(error);
      return answer;
    },
  };
}
