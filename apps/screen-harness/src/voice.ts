// Listens to the game through bin/listen and says when its voice has finished, so a move never
// cuts a spoken line short. If the listener isn't hearing anything, play is never held up.

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const LISTEN = fileURLToPath(new URL("../bin/listen", import.meta.url));

export type Voice = {
  /** Resolves once nobody has spoken for `quietMs` (or after `maxMs`, or when `stop()` is true). Returns the wait in ms. */
  finished(opts: { quietMs: number; maxMs: number; stop: () => boolean }): Promise<number>;
  close(): void;
};

export function listenTo(pid: number, threshold: number, onProblem: (message: string) => void): Voice {
  let lastResult = 0;
  let lastSpeech = 0;
  let alive = true;
  let errors = "";

  const proc = spawn(LISTEN, [String(pid)], { stdio: ["ignore", "pipe", "pipe"] });
  createInterface({ input: proc.stdout }).on("line", (line) => {
    try {
      const r = JSON.parse(line) as { speech?: number };
      if (typeof r.speech !== "number") return;
      lastResult = Date.now();
      if (r.speech >= threshold) lastSpeech = lastResult;
    } catch {
      // not a result line
    }
  });
  proc.stderr.on("data", (d) => (errors += String(d)));
  proc.on("exit", (code) => {
    alive = false;
    if (code) onProblem(`the voice listener stopped: ${errors.trim().split("\n").pop() ?? `exit ${code}`}`);
  });

  const hearing = () => alive && Date.now() - lastResult < 3000;

  return {
    async finished({ quietMs, maxMs, stop }) {
      const started = Date.now();
      while (Date.now() - started < maxMs && !stop() && hearing() && Date.now() - lastSpeech < quietMs) {
        await new Promise((r) => setTimeout(r, 120));
      }
      return Date.now() - started;
    },
    close() {
      alive = false;
      proc.kill();
    },
  };
}
