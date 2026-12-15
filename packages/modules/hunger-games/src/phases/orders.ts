import { privateTo } from "@ig/core/domain";
import { defaultOrders, describeOrders, legalOrders } from "../domain/legal.ts";
import { ordersRequest } from "../domain/requests.ts";
import { alive } from "../domain/state.ts";
import { tributeView } from "../domain/view.ts";
import { seenBy } from "./audience.ts";
import { live } from "./live.ts";
import type { HungerGamesPhase } from "./types.ts";

/**
 * HG1-ORDERS-1..4: every living tribute gives its orders, secretly and all at once. Everyone is briefed
 * from the same state, asked in parallel, and its orders recorded in seat order (ADR 3).
 */
export const orders: HungerGamesPhase = async (ctx) => {
  const now = live(ctx);
  const s = now.state();
  const jobs = alive(s).map((t) => ({ t, legal: legalOrders(s, now.board, t), fallback: defaultOrders(s, now.board, t) }));
  for (const { t, legal } of jobs) ctx.emit({ type: "orders_briefing", tribute: t.id, view: tributeView(s, now.board, t.id), legal }, privateTo(t.id));
  const answers = await Promise.all(jobs.map(({ t, legal, fallback }) => ctx.ask(t.id, ordersRequest(legal, fallback))));
  answers.forEach((action, i) => {
    const job = jobs[i];
    if (!job) return;
    const { move, action: act, itemUses, reasoning, aside } = action.form;
    ctx.reasoning(action, reasoning);
    ctx.aside(action, aside);
    const decision = { move, action: act, itemUses };
    ctx.emit(
      { type: "orders_submitted", requestId: action.requestId, tribute: job.t.id, ...decision, summary: describeOrders(ctx.state(), job.legal, decision), fallback: action.fallback },
      seenBy([job.t.id]),
    );
  });
};
