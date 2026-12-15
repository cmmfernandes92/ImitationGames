import {
  createRng,
  everyone,
  onlySeats,
  privateTo,
  spectatorOnly,
  type Action,
  type Audience,
  type DomainEvent,
  type Ending,
  type EpisodeEvent,
  type EpisodeId,
  type EventEnvelope,
  type EventPosition,
  type HostSpec,
  type ModuleDefinition,
  type PhaseContext,
  type Request,
  type RequestSpec,
  type Seat,
  type SeatId,
  type SeatView,
} from "../domain/index.ts";
import type { Agent, Clock, EpisodeSetup, EventStore, Host, Telemetry } from "../ports/index.ts";
import { seatView } from "./projections.ts";

/** Default runner safety limit (ADR 9). A correct episode never reaches it. */
export const DEFAULT_SAFETY_LIMIT = 20;

export interface RunEpisodeInput<S, E extends DomainEvent, Cfg, O> {
  readonly module: ModuleDefinition<S, E, Cfg, O>;
  readonly episodeId: EpisodeId;
  readonly seed: string;
  readonly config?: unknown;
  readonly seats: readonly Seat[];
  readonly agents: Readonly<Record<SeatId, Agent>>;
  readonly store: EventStore;
  readonly clock: Clock;
  readonly telemetry?: Telemetry;
  /** Whether the episode counts for memory from the start (ADR 11); the caller runs the canon checks first. */
  readonly canon?: boolean;
  /** Setup facts a later canon check needs (a guided seat, a minds override). */
  readonly setup?: EpisodeSetup;
  /** The host of a social episode (ADR 28): the operator, through the host channel. Absent: phases can't ask a host. */
  readonly host?: Host;
  /** For a linked episode (an aftermath): the match it belongs to (ADR 28). */
  readonly linkedTo?: EpisodeId;
  /** Rounds after which the episode is aborted as a bug. */
  readonly safetyLimit?: number;
  /** Called after each event is appended, for live consumers such as the transport. */
  readonly onEvent?: (envelope: EventEnvelope<EpisodeEvent<E>>) => void;
  /**
   * For guided seats (ADR 33): asked before a request to a seat that has a `puppetmaster`, given its
   * current view and the request. Non-empty text is appended as a `direction_given` event (audience:
   * that seat and the spectator, never opening) before the agent is called. Blank/undefined appends nothing.
   */
  readonly direction?: (seat: SeatId, view: SeatView, request: Request) => Promise<string | undefined>;
  /**
   * Aborts the episode from outside, for example when a spend cap is reached or a provider
   * rejects the API key. Checked before and after every request; the ending is `aborted`.
   */
  readonly signal?: AbortSignal;
}

export interface EpisodeResult<S, E extends DomainEvent, O> {
  readonly episodeId: EpisodeId;
  readonly ending: Ending<O>;
  readonly state: S;
  readonly events: readonly EventEnvelope<EpisodeEvent<E>>[];
  /** Set when the episode aborted because of an error. */
  readonly error?: unknown;
}

/** Thrown inside a phase once the episode has ended, so the phase stops where it is. */
class EpisodeOver extends Error {
  constructor() {
    super("episode over");
  }
}

/**
 * The episode runner: runs a module's phases, asks agents, appends events, checks the
 * ending after every event and enforces the safety limit. It never sleeps (principle 5).
 */
export async function runEpisode<S, E extends DomainEvent, Cfg, O>(
  input: RunEpisodeInput<S, E, Cfg, O>,
): Promise<EpisodeResult<S, E, O>> {
  const { module, episodeId, seed, seats, agents, store, clock } = input;
  const safetyLimit = input.safetyLimit ?? DEFAULT_SAFETY_LIMIT;
  const telemetry = input.telemetry;

  const seatIds = new Set(seats.map((s) => s.seatId));
  const guidedSeatIds = new Set(seats.filter((s) => s.puppetmaster !== undefined).map((s) => s.seatId));
  if (seatIds.size !== seats.length) throw new Error("seat ids must be unique");
  for (const seat of seatIds) {
    if (!agents[seat]) throw new Error(`no agent for seat ${seat}`);
  }

  const config = module.parseConfig(input.config ?? {});
  const rng = createRng(seed);
  const phaseRng = rng.fork("phases");

  let state = module.initialState(seats);
  const log: EventEnvelope<EpisodeEvent<E>>[] = [];
  let position: EventPosition = { round: 0, phase: "setup" };
  let ending: Ending<O> | null = null;
  let error: unknown;
  let requestCount = 0;
  let hostRequestCount = 0;
  /** Answers still being produced; awaited before the episode closes, so none outlives it. */
  const inflight = new Set<Promise<unknown>>();

  store.createEpisode({
    episodeId,
    moduleId: module.id,
    rulesetVersion: module.rulesetVersion,
    seed,
    config,
    seats,
    ...(input.canon ? { canon: true } : {}),
    ...(input.setup ? { setup: input.setup } : {}),
    ...(input.linkedTo ? { linkedTo: input.linkedTo } : {}),
    createdAt: clock.now(),
  });

  function append(event: EpisodeEvent<E>, audience: Audience): void {
    const seq = log.length + 1;
    const envelope: EventEnvelope<EpisodeEvent<E>> = {
      id: `${episodeId}:${seq}`,
      episodeId,
      seq,
      at: position,
      audience,
      event,
    };
    store.append(envelope);
    log.push(envelope);
    state = module.apply(state, envelope);
    input.onEvent?.(envelope);
  }

  /** Appends, then runs the ending check: it runs after every event, so every death is checked. */
  function emit(event: EpisodeEvent<E>, audience: Audience): void {
    if (ending) throw new EpisodeOver();
    append(event, audience);
    const reached = module.checkEnd(state);
    if (reached) {
      ending = reached;
      throw new EpisodeOver();
    }
  }

  function throwIfAborted(): void {
    const signal = input.signal;
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error(String(signal.reason ?? "aborted"));
  }

  async function ask<A>(seat: SeatId, spec: RequestSpec<A>): Promise<Action<A>> {
    if (ending) throw new EpisodeOver();
    throwIfAborted();
    if (!seatIds.has(seat)) throw new Error(`unknown seat ${seat}`);
    if (!module.isActive(state, seat)) {
      throw new Error(`${seat} is not active and cannot be asked for ${spec.kind}`);
    }
    const requestNumber = ++requestCount;
    const requestId = `${episodeId}:r${requestNumber}`;
    // Keyed by the request's number, not its id, so the same seed shuffles the same way in any episode.
    const options = spec.options ? rng.fork(`options/${requestNumber}`).shuffle(spec.options) : [];
    const request: Request<A> = {
      requestId,
      seat,
      kind: spec.kind,
      schema: spec.schema,
      options,
      ...(spec.cap ? { cap: spec.cap } : {}),
    };
    const agent = agents[seat] as Agent;
    let view = seatView(log, seat);
    if (input.direction && guidedSeatIds.has(seat)) {
      const asking = input.direction(seat, view, request);
      const signal = input.signal;
      let onAbort: (() => void) | undefined;
      const rawDirection = signal
        ? await Promise.race([
            asking,
            new Promise<never>((_, reject) => {
              if (signal.aborted) reject(signal.reason);
              onAbort = () => reject(signal.reason);
              signal.addEventListener("abort", onAbort, { once: true });
            }),
          ]).finally(() => onAbort && signal.removeEventListener("abort", onAbort))
        : await asking;
      throwIfAborted();
      if (ending) throw new EpisodeOver();
      const text = rawDirection?.trim();
      if (text) {
        emit({ type: "direction_given", seat, text }, onlySeats([seat], { spectator: true }));
        view = seatView(log, seat);
      }
    }
    const errors: string[] = [];

    // One answer, plus one repair attempt, then a recorded fallback (ADR 8).
    for (let attempt = 1; attempt <= 2; attempt++) {
      const asked: Request = attempt === 1 ? request : { ...request, repair: errors.at(-1) ?? "invalid answer" };
      let raw: unknown;
      const answering = agent.act(view, asked, input.signal ? { signal: input.signal } : {});
      inflight.add(answering);
      try {
        raw = await answering;
      } catch (err) {
        throwIfAborted();
        errors.push(`agent error: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      } finally {
        inflight.delete(answering);
      }
      throwIfAborted();
      if (ending) throw new EpisodeOver();
      const strict = spec.schema.safeParse(raw);
      const parsed = !strict.success && attempt === 2 && spec.repairSchema ? spec.repairSchema.safeParse(raw) : strict;
      if (parsed.success) {
        // A mended answer keeps its own error, so telemetry can tell it from a clean repair.
        if (!strict.success) errors.push(describeValidationError(strict.error));
        telemetry?.recordRequest({
          episodeId,
          requestId,
          seat,
          kind: spec.kind,
          attempts: attempt,
          validFirstTry: attempt === 1,
          fallback: false,
          errors,
        });
        return { seat, requestId, form: parsed.data, fallback: false };
      }
      errors.push(describeValidationError(parsed.error));
    }
    telemetry?.recordRequest({
      episodeId,
      requestId,
      seat,
      kind: spec.kind,
      attempts: 2,
      validFirstTry: false,
      fallback: true,
      errors,
    });
    return { seat, requestId, form: spec.fallback(options), fallback: true };
  }

  /**
   * Asks the host (ADR 28). Only while no seat is being asked. The host is a person: no repair, no fallback;
   * the host channel checks the answer and asks again until it is valid, so an invalid one here is a bug.
   */
  async function host<A>(spec: HostSpec<A>): Promise<A> {
    if (ending) throw new EpisodeOver();
    throwIfAborted();
    const hostPort = input.host;
    if (!hostPort) throw new Error(`no host to ask for ${spec.kind}: this episode runs without one`);
    if (inflight.size > 0) throw new Error(`the host is asked only while no seat is being asked (${inflight.size} answering)`);
    const requestId = `${episodeId}:h${++hostRequestCount}`;
    const asking = hostPort.decide(
      { requestId, kind: spec.kind, schema: spec.schema, options: spec.options ?? [] },
      input.signal ? { signal: input.signal } : {},
    );
    const signal = input.signal;
    let onAbort: (() => void) | undefined;
    const raw = signal
      ? await Promise.race([
          asking,
          new Promise<never>((_, reject) => {
            if (signal.aborted) reject(signal.reason);
            onAbort = () => reject(signal.reason);
            signal.addEventListener("abort", onAbort, { once: true });
          }),
        ]).finally(() => onAbort && signal.removeEventListener("abort", onAbort))
      : await asking;
    throwIfAborted();
    if (ending) throw new EpisodeOver();
    const parsed = spec.schema.safeParse(raw);
    if (!parsed.success) throw new Error(`the host channel let through an invalid ${spec.kind}: ${describeValidationError(parsed.error)}`);
    return parsed.data;
  }

  const ctx: PhaseContext<S, E, Cfg> = {
    state: () => state,
    get round() {
      return position.round;
    },
    get phase() {
      return position.phase;
    },
    config,
    rng: phaseRng,
    ask,
    emit: (event, audience) => emit(event, audience),
    reasoning(action, text) {
      if (text?.trim()) emit({ type: "reasoning", seat: action.seat, requestId: action.requestId, text }, privateTo(action.seat));
    },
    aside(action, text) {
      if (text.trim()) emit({ type: "aside", seat: action.seat, requestId: action.requestId, text }, spectatorOnly);
    },
    host,
    hostCommand: () => input.host?.takeCommand(),
  };

  try {
    emit(
      { type: "episode_started", moduleId: module.id, rulesetVersion: module.rulesetVersion, seed, seats },
      everyone,
    );
    for (const emission of module.setup(config, seats, rng.fork("setup"))) emit(emission.event, emission.audience);

    let previous: EventPosition | null = null;
    while (!ending) {
      const next = module.nextPhase(state);
      if (!next) {
        ending = { kind: "aborted", reason: "the module has no next phase and no ending" };
        break;
      }
      if (next.round > safetyLimit) {
        ending = { kind: "aborted", reason: `safety limit of ${safetyLimit} rounds reached` };
        break;
      }
      if (previous && previous.round === next.round && previous.phase === next.phase) {
        ending = { kind: "aborted", reason: `phase ${next.phase} of round ${next.round} did not advance` };
        break;
      }
      const phase = module.phases[next.phase];
      if (!phase) throw new Error(`module ${module.id} has no phase ${next.phase}`);
      position = next;
      previous = next;
      emit({ type: "phase_started", round: next.round, phase: next.phase }, everyone);
      await phase(ctx);
    }
  } catch (err) {
    if (!(err instanceof EpisodeOver)) {
      error = err;
      ending = { kind: "aborted", reason: err instanceof Error ? err.message : String(err) };
    }
  }

  // Parallel requests can still be answering after one of them aborted the episode.
  await Promise.allSettled([...inflight]);

  const final = ending as Ending<O>;
  for (const emission of module.closing(state, final)) append(emission.event, emission.audience);
  append({ type: "episode_ended", ending: final }, everyone);
  store.finishEpisode(episodeId, final, clock.now());

  return { episodeId, ending: final, state, events: log, ...(error === undefined ? {} : { error }) };
}

function describeValidationError(error: unknown): string {
  if (error && typeof error === "object" && "issues" in error && Array.isArray(error.issues)) {
    return error.issues
      .map((issue: { path?: unknown[]; message?: string }) => `${(issue.path ?? []).join(".") || "answer"}: ${issue.message}`)
      .join("; ");
  }
  return error instanceof Error ? error.message : String(error);
}
