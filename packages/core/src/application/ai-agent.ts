import type { EpisodeId, RequestId, Seat, SeatId } from "../domain/index.ts";
import { ModelCallError, type Agent, type CacheLifetime, type ImageBlock, type ModelProvider, type ModelUsage, type Telemetry } from "../ports/index.ts";
import { answerFor, plainWords, promptText, renderPrompt, type PromptIdentity, type PromptKit } from "./prompt-renderer.ts";

/** One-shot picture (and its prompt note) attached to a seat's next call, or a blind note with no image. */
export interface SeatPicture {
  readonly image?: ImageBlock;
  readonly note: string;
}

export interface AIAgentOptions {
  readonly episodeId: EpisodeId;
  /** An AI seat: its `binding` names the model that answers (ADR 17). */
  readonly seat: Seat;
  readonly provider: ModelProvider;
  readonly identity: PromptIdentity;
  readonly kit: PromptKit;
  /** The contestant's mind, loaded into every prompt (glossary: mind). */
  readonly mind?: string;
  readonly maxOutputTokens: number;
  /** Set for episodes whose turns can be many minutes apart (a hosted aftermath). */
  readonly cacheLifetime?: CacheLifetime;
  readonly telemetry?: Telemetry;
  /** Called with errors that make every later call fail too (a rejected key, a malformed request). */
  readonly onFatal?: (error: Error) => void;
  /** Takes any one-shot picture (or blind note) waiting for this seat before calling the provider. */
  readonly takePicture?: (seat: SeatId) => SeatPicture | undefined;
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
  // Held per requestId so a repair attempt of the same request sends the same picture and note again.
  let heldPicture: { readonly requestId: RequestId; readonly picture: SeatPicture | undefined } | undefined;

  return {
    async act(view, request, actOptions) {
      const rendered = renderPrompt({
        identity,
        kit,
        view,
        request,
        ...(options.mind !== undefined ? { mind: options.mind } : {}),
      });
      let picture: SeatPicture | undefined;
      if (options.takePicture) {
        if (heldPicture?.requestId === request.requestId) {
          picture = heldPicture.picture;
        } else {
          picture = options.takePicture(seat.seatId);
          heldPicture = { requestId: request.requestId, picture };
        }
      }
      const user = picture ? [...rendered.user, { text: picture.note }] : rendered.user;
      const prompt = picture ? { ...rendered, user } : rendered;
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
          ...(picture?.image ? { images: [picture.image] } : {}),
          output: { name: "answer", schema: prompt.schema },
          maxOutputTokens,
          ...(binding.effort ? { effort: binding.effort } : {}),
          ...(options.cacheLifetime ? { cacheLifetime: options.cacheLifetime } : {}),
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
        if (error && kit.plainAnswer) {
          const words = plainWords(reply.text);
          if (words !== undefined) answer = kit.plainAnswer(request.kind, words);
          if (answer !== undefined) error = undefined;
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

/**
 * One agent per seat of a prepared episode (ADR 28): each AI seat asks its model, with its mind and the name it is
 * told it is; every other seat gets the caller's agent (a scripted one in tests and free runs).
 */
export function createSeatAgents(options: {
  readonly episodeId: EpisodeId;
  readonly seats: readonly Seat[];
  readonly providers: Readonly<Record<string, ModelProvider>>;
  readonly kit: PromptKit;
  readonly minds: Readonly<Record<string, { readonly text: string }>>;
  readonly contestantNames: Readonly<Record<string, string>>;
  readonly castNote?: string;
  readonly maxOutputTokens: number;
  /** Set for episodes whose turns can be many minutes apart (a hosted aftermath). */
  readonly cacheLifetime?: CacheLifetime;
  readonly telemetry?: Telemetry;
  readonly onFatal?: (error: Error) => void;
  readonly takePicture?: (seat: SeatId) => SeatPicture | undefined;
  readonly other: (seat: Seat) => Agent;
}): Record<string, Agent> {
  return Object.fromEntries(
    options.seats.map((seat) => {
      if (seat.agentKind !== "ai" || !seat.binding) return [seat.seatId, options.other(seat)];
      const provider = options.providers[seat.binding.provider];
      if (!provider) throw new Error(`no ${seat.binding.provider} provider for ${seat.seatId}`);
      const mind = options.minds[seat.seatId]?.text;
      return [
        seat.seatId,
        createAIAgent({
          episodeId: options.episodeId,
          seat,
          provider,
          identity: { contestantName: options.contestantNames[seat.seatId] ?? seat.displayName, ...(options.castNote ? { castNote: options.castNote } : {}) },
          kit: options.kit,
          ...(mind !== undefined ? { mind } : {}),
          maxOutputTokens: options.maxOutputTokens,
          ...(options.cacheLifetime ? { cacheLifetime: options.cacheLifetime } : {}),
          ...(options.telemetry ? { telemetry: options.telemetry } : {}),
          ...(options.onFatal ? { onFatal: options.onFatal } : {}),
          ...(options.takePicture ? { takePicture: options.takePicture } : {}),
        }),
      ];
    }),
  );
}
