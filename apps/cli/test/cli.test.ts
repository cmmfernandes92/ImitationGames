import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const main = join(import.meta.dirname, "../src/main.ts");
const dir = mkdtempSync(join(tmpdir(), "ig-cli-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const cli = (...args: string[]) => execFileSync(process.execPath, [main, ...args], { encoding: "utf8", cwd: dir });

describe("CLI (ADR 22: one command plays a whole match in seconds)", () => {
  it("plays a match, stores it in SQLite and writes its txt log", () => {
    const started = Date.now();
    const out = cli("--seed", "cli", "--quiet", "--db", join(dir, "match.db"), "--logs", join(dir, "logs"));
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(out).toMatch(/the (village|wolves) win/);
    const logPath = /txt log: (.+)/.exec(out)?.[1]?.trim() as string;
    expect(readFileSync(logPath, "utf8")).toContain("== Round 1 · night");
  });

  it("plays the same match from the same seed", () => {
    const strip = (s: string) => s.replace(/werewolf-cli-\w+/g, "EP").replace(/ in \d+ ms/, "").replace(/txt log: .+/, "");
    const a = cli("--seed", "cli", "--memory", "--logs", join(dir, "a"));
    const b = cli("--seed", "cli", "--memory", "--logs", join(dir, "b"));
    expect(strip(a)).toBe(strip(b));
  });

  it("summarises a batch with no aborted matches", () => {
    const out = cli("--count", "50", "--seed", "batch");
    expect(out).toMatch(/50 scripted matches/);
    expect(out).toContain("aborted 0");
  });
});
