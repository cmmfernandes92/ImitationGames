import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/**
 * Freshness hashes of the client's bake recipes (ADR 31). A recipe is found by `defineRecipe("<id>"` in a file under
 * a `recipes/` folder; its hash covers that file, every repository file it imports (the asset store's own code
 * left out), and the three.js version. A change to any of them makes the recipe's kept results stale.
 */

const DEFINE = /defineRecipe\(\s*["']([^"']+)["']/g;
const IMPORT = /(?:import|export)\s[^'"]*?from\s*["'](\.[^"']+)["']|import\s*["'](\.[^"']+)["']/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith(".ts") ? [join(dir, d.name)] : []));
}

/** The repository files a file imports, itself included, the asset store's code left out. */
function closure(file: string, assetsDir: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file) || file.startsWith(assetsDir)) return seen;
  seen.add(file);
  for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) closure(resolve(dirname(file), m[1] ?? m[2] ?? ""), assetsDir, seen);
  return seen;
}

/** Every recipe's id and hash, for the client in `src` (the package's own folder holds package.json). */
export function recipeHashes(packageDir: string): Record<string, string> {
  const src = join(packageDir, "src");
  const assetsDir = join(src, "assets");
  const three = (JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies.three ?? "";
  const out: Record<string, string> = {};
  for (const file of files(src).filter((f) => f.includes("/recipes/"))) {
    const ids = [...readFileSync(file, "utf8").matchAll(DEFINE)].map((m) => m[1] ?? "");
    if (!ids.length) continue;
    const hash = createHash("sha256").update(`three@${three}\n`);
    for (const f of [...closure(file, assetsDir)].sort()) hash.update(`${relative(packageDir, f)}\n`).update(readFileSync(f)).update("\n");
    const digest = hash.digest("hex").slice(0, 12);
    for (const id of ids) {
      if (out[id]) throw new Error(`two bake recipes are called "${id}"`);
      out[id] = digest;
    }
  }
  return out;
}
