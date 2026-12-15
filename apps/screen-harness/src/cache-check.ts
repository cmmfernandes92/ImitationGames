// A few real calls with the play prompt on any saved screenshot, through the same ModelProvider port
// the harness uses, to check before a run that:
//   - the prefix is cached (calls 2 and on read from the cache),
//   - the model answers the form, note and spoken line included, without a refusal,
//   - (with --fold) a fold of a saved log works.
//
//   node src/cache-check.ts <image.jpg> [--model haiku|opus] [--game disco-elysium] [--effort medium] [--calls 3]
//                           [--log <runs/…/log.txt> --fold]

import { createProviders } from "@ig/adapters/providers";
import type { ModelEffort } from "@ig/core/domain";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { gameFor } from "./games/index.ts";
import { modelFor } from "./models.ts";
import { buildFoldRequest, buildRequest, describeMove, logEntry, parseAnswer } from "./prompt.ts";

const run = promisify(execFile);
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
process.loadEnvFile(join(REPO, ".env"));

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string", default: "haiku" },
    game: { type: "string", default: "disco-elysium" },
    effort: { type: "string", default: "medium" },
    calls: { type: "string", default: "3" },
    log: { type: "string" },
    fold: { type: "boolean", default: false },
  },
});
const image = positionals[0];
if (!image) throw new Error("usage: node src/cache-check.ts <image.jpg> [--model haiku|opus]");
const model = modelFor(opt.model!);
const game = gameFor(opt.game!);
const effort = opt.effort as ModelEffort;
const provider = createProviders([model.provider])[model.provider]!;

const { stdout } = await run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", image]);
const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
const shot = { width, height, base64: (await readFile(image)).toString("base64") };

const saved = opt.log ? (await readFile(opt.log, "utf8")).split("\n").filter(Boolean) : [];
const log = saved.length ? saved : [`The run begins, ${new Date().toDateString()}.`];
let total = 0;
console.log(`${model.name} (${model.id}) · ${game.id} · ${width}×${height} · effort ${effort} · log ${log.length} entries`);

for (let turn = 1; turn <= Number(opt.calls); turn++) {
  const m = await provider.complete(buildRequest({ game, model, effort, log, shot, turn }));
  const u = m.usage;
  total += m.costUsd;
  console.log(
    `call ${turn}: ${(m.latencyMs / 1000).toFixed(1)} s · stop ${m.stopReason} · in ${u.input} · cache read ${u.cacheRead} · write ${u.cacheWrite} · out ${u.output} · ${(m.costUsd * 100).toFixed(2)}¢`,
  );
  if (m.stopReason === "refusal") {
    console.log("  REFUSAL");
    break;
  }
  const a = parseAnswer(m.text, width, height, game);
  if (typeof a === "string") {
    console.log("  unusable:", a, m.text.slice(0, 300));
    log.push(`Turn ${turn}: your answer couldn't be used (${a}). Nothing happened.`);
  } else {
    console.log(`  ${describeMove(a.move)} — ${a.remember}${a.say ? `\n  says: "${a.say}"` : ""}`);
    log.push(logEntry(turn, a));
  }
}

if (opt.fold) {
  const m = await provider.complete(buildFoldRequest({ game, model, effort, log, turn: log.length + 1, keep: 10 }));
  total += m.costUsd;
  const summary = String((JSON.parse(m.text) as { summary?: unknown }).summary ?? "");
  console.log(`fold: stop ${m.stopReason} · cache read ${m.usage.cacheRead} · ${(m.costUsd * 100).toFixed(2)}¢ · ${summary.split(/\s+/).length} words\n  ${summary.slice(0, 400)}…`);
}
console.log(`total ${(total * 100).toFixed(2)}¢`);
