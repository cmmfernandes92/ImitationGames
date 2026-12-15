import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { openPage } from "./chrome.ts";

/**
 * Fills a module's asset store (ADR 31): opens its look page headless, where every place is built, and the dev
 * server keeps whatever the store lacked.
 *
 *   npm run bake -- <module>            werewolf, if none is named
 *   npm run bake -- <module> --check    also makes every kept entry again and compares it, byte for byte
 */

const PACKAGE = fileURLToPath(new URL("..", import.meta.url));
const PORT = 5186;
const args = process.argv.slice(2);
const moduleId = args.find((a) => !a.startsWith("--")) ?? "werewolf";
const check = args.includes("--check");

const server = await createServer({ configFile: join(PACKAGE, "vite.config.ts"), root: PACKAGE, logLevel: "warn", server: { host: "127.0.0.1", port: PORT, strictPort: true } });
await server.listen();
const page = await openPage(`http://127.0.0.1:${PORT}/look.html?module=${moduleId}&prepare&dpr=1${check ? "&baked=check" : ""}`);
let failed = false;
try {
  if (!(await page.until("window.__look?.ready === true", 600))) throw new Error(`the look page never got ready: ${page.complaints.slice(0, 3).join(" | ")}`);
  const report = await page.evaluate<{ read: number; used: number; made: number; stale: number; unkept: string[]; readMs: number }>("__assets.report()");
  console.log(`${moduleId}: ${report.read} entries read (${report.readMs} ms), ${report.used} used, ${report.made} made, ${report.stale} stale`);
  for (const why of new Set(report.unkept)) console.log(`  not kept: ${why}`);
  for (const complaint of page.complaints.slice(0, 5)) console.log(`  page: ${complaint.slice(0, 200)}`);
  if (check) {
    const result = await page.evaluate<{ checked: number; differ: { key: string; field: string; bad: number }[] }>("__assets.check()");
    console.log(`checked ${result.checked} textures: ${result.differ.length} differ`);
    for (const d of result.differ) console.log(`  ${d.key} ${d.field}: ${d.bad} bytes`);
    failed = result.differ.length > 0;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  failed = true;
} finally {
  await page.quit();
  await server.close();
}
process.exit(failed ? 1 : 0);
