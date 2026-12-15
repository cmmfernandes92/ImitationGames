import {
  everyone,
  privateTo,
  type ModuleDefinition,
  type Phase,
  type RequestSpec,
  type Schema,
  type Seat,
  type SeatId,
} from "../../src/domain/index.ts";

/**
 * A tiny module that knows nothing about any real game: seats take turns adding 1–3 to a
 * shared total, and the episode ends when the total reaches the target. Config switches make
 * it misbehave, so the runner's guards can be tested.
 */
export interface CountConfig {
  /** 0 means the episode never ends by itself. */
  target: number;
  /** Seats the module considers inactive. The phase still asks them when `askInactive` is set. */
  inactive: SeatId[];
  askInactive: boolean;
  /** nextPhase keeps returning the same position. */
  stall: boolean;
  /** The phase throws this message. */
  throwMessage: string;
  /** Ask every seat at once instead of in turn. */
  parallel: boolean;
  /** A repair attempt over 3 is mended to 3 instead of falling back. */
  mendRepairs?: boolean;
}

export type CountEvent =
  | { type: "rules"; target: number; inactive: SeatId[]; stall: boolean }
  | { type: "secret"; seat: SeatId }
  | { type: "said"; seat: SeatId; n: number }
  | { type: "closing_note"; total: number };

export interface CountState {
  seats: SeatId[];
  target: number;
  inactive: SeatId[];
  stall: boolean;
  total: number;
  round: number;
  lastSpeaker: SeatId | null;
}

export type SayAnswer = { n: number; reasoning: string; aside: string };

export const saySchema: Schema<SayAnswer> = {
  safeParse(input) {
    const v = input as Partial<SayAnswer> | null;
    const ok = !!v && [1, 2, 3].includes(v.n as number) && typeof v.reasoning === "string" && typeof v.aside === "string";
    return ok ? { success: true, data: v as SayAnswer } : { success: false, error: new Error("n must be 1, 2 or 3") };
  },
};

export const sayRequest = (): RequestSpec<SayAnswer> => ({
  kind: "say",
  schema: saySchema,
  options: ["1", "2", "3"],
  fallback: () => ({ n: 1, reasoning: "", aside: "" }),
});

const speak: Phase<CountState, CountEvent, CountConfig> = async (ctx) => {
  if (ctx.config.throwMessage) throw new Error(ctx.config.throwMessage);
  const state = ctx.state();
  const askable = state.seats.filter((s) => ctx.config.askInactive || !state.inactive.includes(s));
  const mended: Schema<SayAnswer> = {
    safeParse: (input) => saySchema.safeParse({ ...(input as SayAnswer), n: Math.min(3, (input as SayAnswer).n) }),
  };
  const say = (seat: SeatId) => ctx.ask(seat, { ...sayRequest(), ...(ctx.config.mendRepairs ? { repairSchema: mended } : {}) });
  const answers = ctx.config.parallel ? await Promise.all(askable.map(say)) : undefined;
  for (const [i, seat] of askable.entries()) {
    const action = answers ? answers[i]! : await say(seat);
    ctx.reasoning(action, action.form.reasoning);
    ctx.aside(action, action.form.aside);
    ctx.emit({ type: "said", seat, n: action.form.n }, everyone);
  }
};

export const countModule: ModuleDefinition<CountState, CountEvent, CountConfig, { by: SeatId }> = {
  id: "count",
  kind: "game",
  rulesetVersion: "count-test",
  parseConfig: (input) => ({
    target: 10,
    inactive: [],
    askInactive: false,
    stall: false,
    throwMessage: "",
    parallel: false,
    ...(input as Partial<CountConfig>),
  }),
  setup: (config, seats: readonly Seat[]) => [
    { event: { type: "rules", target: config.target, inactive: config.inactive, stall: config.stall }, audience: everyone },
    ...seats.map((s) => ({ event: { type: "secret" as const, seat: s.seatId }, audience: privateTo(s.seatId) })),
  ],
  initialState: (seats) => ({
    seats: seats.map((s) => s.seatId),
    target: 0,
    inactive: [],
    stall: false,
    total: 0,
    round: 0,
    lastSpeaker: null,
  }),
  apply(state, envelope) {
    const event = envelope.event;
    switch (event.type) {
      case "rules":
        return { ...state, target: event.target, inactive: event.inactive, stall: event.stall };
      case "phase_started":
        return { ...state, round: event.round };
      case "said":
        return { ...state, total: state.total + event.n, lastSpeaker: event.seat };
      default:
        return state;
    }
  },
  nextPhase: (state) => ({ round: state.stall ? Math.max(state.round, 1) : state.round + 1, phase: "speak" }),
  phases: { speak },
  isActive: (state, seat) => !state.inactive.includes(seat),
  checkEnd: (state) =>
    state.target > 0 && state.total >= state.target && state.lastSpeaker
      ? { kind: "outcome", outcome: { by: state.lastSpeaker } }
      : null,
  closing: (state) => [{ event: { type: "closing_note", total: state.total }, audience: everyone }],
  floorRules: {},
  rulesText: () => "Say 1, 2 or 3. Whoever reaches the target ends it.",
};

export function makeSeats(...ids: string[]): Seat[] {
  return ids.map((id) => ({ seatId: id, contestantId: id, displayName: id.toUpperCase(), agentKind: "scripted" }));
}
