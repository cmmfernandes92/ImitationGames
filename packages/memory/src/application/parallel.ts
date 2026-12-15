// Several contestants reflect at once (docs/memory/design.md): each writes only its own notebook, so sessions are
// independent. A limit per provider keeps one provider's rate limit out of reach.
import { runReflection, type ReflectionDeps, type ReflectionJob, type ReflectionOutcome } from "./session.ts";

const failed = (job: ReflectionJob, err: unknown): ReflectionOutcome => ({
  sessionId: job.sessionId, contestantId: job.contestantId, status: "failed", endRevision: 0, mindChanged: false, guardFired: false,
  turns: 0, costUsd: 0, error: err instanceof Error ? err.message : String(err), toolCalls: 0, toolErrors: 0, mindChars: 0,
});

export async function reflectInParallel(jobs: readonly ReflectionJob[], deps: ReflectionDeps, perProvider = 2): Promise<ReflectionOutcome[]> {
  const queues = new Map<string, ReflectionJob[]>();
  for (const job of jobs) queues.set(job.provider.name, [...(queues.get(job.provider.name) ?? []), job]);
  const outcomes = new Map<string, ReflectionOutcome>();
  await Promise.all(
    [...queues.values()].flatMap((queue) =>
      Array.from({ length: Math.min(perProvider, queue.length) }, async () => {
        // runReflection fails a session rather than throwing; this catch only keeps one bad job from stopping the rest.
        for (let job = queue.shift(); job; job = queue.shift()) {
          const current = job;
          outcomes.set(current.sessionId, await runReflection(current, deps).catch((err: unknown) => failed(current, err)));
        }
      }),
    ),
  );
  return jobs.map((job) => outcomes.get(job.sessionId) as ReflectionOutcome);
}
