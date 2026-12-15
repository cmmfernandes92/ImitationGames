/**
 * Line input for the terminal player and the puppetmaster. Lines are queued as they arrive, so input
 * typed (or piped) ahead of a question isn't lost, and closing the input rejects every question.
 */
import { createInterface } from "node:readline";
import type { LineInput } from "./human.ts";

export interface TerminalInput extends LineInput {
  /** Called when a question can't be answered: the input has closed (Ctrl-D, end of a pipe) and no line is left. */
  onClose(listener: () => void): void;
  close(): void;
}

export function createTerminalInput(): TerminalInput {
  // In a real terminal, readline does the line editing (backspace, arrows) and echoes what you type;
  // when input is piped, lines are read as they come.
  const interactive = Boolean(process.stdin.isTTY);
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout, terminal: true }) : createInterface({ input: process.stdin, terminal: false });
  const queue: string[] = [];
  const waiting: { resolve: (line: string) => void; reject: (error: Error) => void }[] = [];
  const closeListeners: (() => void)[] = [];
  let closed = false;

  rl.on("line", (line) => {
    const next = waiting.shift();
    if (next) next.resolve(line);
    else queue.push(line);
  });
  const exhausted = () => {
    for (const listener of closeListeners) listener();
    return new Error("the terminal closed");
  };
  rl.on("close", () => {
    closed = true;
    if (waiting.length > 0) {
      const error = exhausted();
      for (const w of waiting.splice(0)) w.reject(error);
    }
  });

  return {
    question(prompt) {
      process.stdout.write(prompt);
      const queued = queue.shift();
      if (queued !== undefined) {
        if (!interactive) process.stdout.write(`${queued}\n`);
        return Promise.resolve(queued);
      }
      if (closed) return Promise.reject(exhausted());
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    onClose(listener) {
      closeListeners.push(listener);
    },
    close() {
      rl.close();
    },
  };
}
