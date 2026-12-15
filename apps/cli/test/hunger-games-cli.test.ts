import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const command = join(import.meta.dirname, "../src/hunger-games.ts");
// A folder with no .env, and an environment with no API keys: nothing here can call a model.
const dir = mkdtempSync(join(tmpdir(), "ig-hg-cli-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.endsWith("_API_KEY")));
const run = (...args: string[]) => spawnSync(process.execPath, [command, ...args], { encoding: "utf8", cwd: dir, env });

describe("CLI: npm run hunger-games", () => {
  it("plays a scripted match to its end", () => {
    const r = run("--seed", "cli", "--memory", "--quiet", "--logs", join(dir, "logs"));
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/(last tribute alive|Tie: everyone left)/);
  });

  it("summarises a scripted batch with no aborted matches", () => {
    const r = run("--seed", "cli", "--count", "3");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("3 scripted matches");
  });

  it("names the missing key before it opens anything, for a real-model match", () => {
    const r = run("--players", "claude-haiku-5-5,gpt-6.1-terra", "--memory");
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("ANTHROPIC_API_KEY is not set");
  });

  it("refuses a bad cast and clashing flags", () => {
    expect(run("--players", "claude-haiku-5-5").stderr).toContain("a match has 2–6 tributes");
    expect(run("--players", "claude-haiku-5-5:fast,claude-haiku-5-5").stderr).toContain("effort must be one of");
    expect(run("--count", "2", "--players", "claude-haiku-5-5,claude-haiku-5-5").stderr).toContain("not both");
  });
});
