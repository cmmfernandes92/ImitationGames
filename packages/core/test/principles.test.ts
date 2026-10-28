import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Source checks for the principles that import rules can't see (docs/architecture/principles.md). */
const repo = join(import.meta.dirname, "../../..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
  );
}

function offending(file: string, pattern: RegExp) {
  return readFileSync(file, "utf8")
    .split("\n")
    .map((text, i) => ({ line: i + 1, text: text.trim() }))
    .filter(({ text }) => pattern.test(text));
}

const rel = (file: string) => file.slice(repo.length + 1);
const modules = readdirSync(join(repo, "packages/modules")).map((m) => join(repo, "packages/modules", m, "src"));
const engine = ["packages/core/src", "packages/mechanics/src"].map((p) => join(repo, p)).flatMap(files);
const inner = [...engine, ...modules.flatMap(files)];

describe("principle 1: the core knows no game and no winner", () => {
  // Not even in comments.
  const GAME_WORDS = /\b(werewolf|werewolves|wolf|wolves|seer|villagers?|village|traitors?|doctor|win|wins|winner|winners|winning|lose|loser)\b/i;

  it("scans the engine and mechanics sources", () => {
    expect(engine.length).toBeGreaterThan(5);
  });

  it.each(engine.map(rel))("%s uses no game vocabulary", (file) => {
    expect(offending(join(repo, file), GAME_WORDS)).toEqual([]);
  });
});

describe("principle 5: the engine never sleeps; time and chance come through ports", () => {
  // Timers, the system clock and unseeded randomness are banned in the core, mechanics and modules.
  const BANNED = /\b(setTimeout|setInterval|setImmediate|Date\.now|new Date|Math\.random|performance\.now|process\.)/;

  it("scans the core, mechanics and every module", () => {
    expect(modules.length).toBeGreaterThan(0);
    expect(inner.length).toBeGreaterThan(engine.length);
  });

  it.each(inner.map(rel))("%s uses no timers, clock or unseeded randomness", (file) => {
    expect(offending(join(repo, file), BANNED)).toEqual([]);
  });
});
