/**
 * Notebooks as markdown files, for reading (ADR 16): a view of the Memory DB, never its source.
 *
 *   npm run notebooks -- export [contestant]   write data/notebooks/<contestant>/… (every contestant, or one)
 *   npm run notebooks -- mind <contestant>     print a contestant's mind
 *   --notebook-db <file>  --out <dir>          defaults data/memory.db, data/notebooks
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { createSqliteMemoryStore } from "@ig/adapters/sqlite-memory-store";
import { foldNotebook, NOTEBOOK_ROOT } from "@ig/memory/domain";
import { DEFAULT_NOTEBOOK_DB } from "./memory-setup.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
    out: { type: "string", default: "data/notebooks" },
  },
});

const [command, contestant] = positionals;
const memory = createSqliteMemoryStore(values["notebook-db"]);
if (command === "export") {
  for (const c of contestant ? [contestant] : memory.contestants()) {
    const dir = join(values.out, c);
    rmSync(dir, { recursive: true, force: true });
    const files = foldNotebook(memory.edits(c));
    for (const [path, content] of files) {
      const file = join(dir, path.slice(NOTEBOOK_ROOT.length + 1));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    console.log(`${c}: ${files.size} files at revision ${memory.revision(c)} → ${dir}`);
  }
} else if (command === "mind" && contestant) {
  const mind = memory.mind(contestant);
  console.log(mind ? `${contestant}'s mind, revision ${mind.revision}:\n\n${mind.text}` : `${contestant} has no mind yet.`);
} else {
  throw new Error("usage: npm run notebooks -- export [contestant] | mind <contestant>");
}
memory.close();
