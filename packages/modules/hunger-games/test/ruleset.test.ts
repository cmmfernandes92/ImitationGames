import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RULES } from "../src/index.ts";

const src = join(import.meta.dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));
const code = files(src)
  .filter((f) => !f.endsWith("ruleset.ts"))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");
const ids = RULES.map((r) => r.id);

/** Every id a citation names, ranges ("HG1-RES-5..7") expanded. */
function cited(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/HG1-([A-Z]+)-(\d+)(?:\.\.(\d+))?/g)) {
    const [, group, from, to] = m;
    for (let i = Number(from); i <= Number(to ?? from); i++) out.add(`HG1-${group}-${i}`);
  }
  return out;
}

describe("Hunger Games v1 ruleset", () => {
  it("has unique rule IDs", () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every rule the code cites exists", () => {
    expect([...cited(code)].filter((id) => !ids.includes(id as never))).toEqual([]);
  });

  it("every rule is cited by the code that carries it out", () => {
    const all = cited(code);
    expect(ids.filter((id) => !all.has(id))).toEqual([]);
  });
});
