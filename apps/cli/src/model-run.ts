import type { Spend } from "@ig/adapters/providers";

/** What every real-model match command shares: keys, providers and the spend cap (in the adapters), and the closing report. */
export { createProviders, loadEnv, spendCap, type Spend } from "@ig/adapters/providers";

/** --budget: dollars, or "none" to turn the spend cap off (the cost is still recorded and printed). */
export function parseBudget(budget: string): number {
  const budgetUsd = budget === "none" ? Number.POSITIVE_INFINITY : Number(budget);
  if (Number.isNaN(budgetUsd) || budgetUsd <= 0) throw new Error("--budget needs a positive number of dollars, or none");
  return budgetUsd;
}

/** Room for adaptive thinking plus the answer; under the SDK's non-streaming limit. */
export const MAX_OUTPUT_TOKENS = 16_000;

/** How a match's budget reads in its opening line. */
export const budgetLabel = (budgetUsd: number): string => (Number.isFinite(budgetUsd) ? `budget $${budgetUsd}` : "no spend cap");

/** The lines after a match's headline: requests, tokens and cost, then where the logs are. */
export function spendReport(
  spend: Spend,
  totals: { readonly calls: number; readonly costUsd: number; readonly input: number; readonly output: number; readonly cacheRead: number; readonly cacheWrite: number },
  where: { readonly logPath: string; readonly db?: string },
): string {
  const promptTokens = totals.input + totals.cacheRead + totals.cacheWrite;
  const cachedShare = promptTokens > 0 ? (100 * totals.cacheRead) / promptTokens : 0;
  return (
    `\nrequests ${spend.requests} · model calls ${totals.calls} (${spend.failedCalls} failed) · repaired ${spend.repaired} · fallbacks ${spend.fallbacks}` +
    `\ntokens: input ${totals.input} · cache read ${totals.cacheRead} (${cachedShare.toFixed(0)}% of prompt tokens) · cache write ${totals.cacheWrite} · output ${totals.output}` +
    `\ncost $${totals.costUsd.toFixed(4)}` +
    `\ntxt log: ${where.logPath}${where.db ? `\nmatch db: ${where.db} (events, requests, model_calls)` : ""}`
  );
}
