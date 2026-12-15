// A contestant's notebook (glossary: notebook; ADR 16): append-only edits, folded into files. The six notebook
// commands follow Anthropic's memory tool and are pure: they read the current files and return the edit to append
// (if any) and the text the contestant reads back. The store gives edits their sequence number, session and time.

/** Every notebook path lives under this folder. */
export const NOTEBOOK_ROOT = "/memories";
/** The mind (glossary: mind): the one file loaded into every episode prompt. */
export const MIND_PATH = "/memories/mind.md";

export interface NotebookLimits {
  readonly mindChars: number;
  readonly fileChars: number;
  readonly files: number;
}

/** The memory design's limits (docs/memory/design.md); design numbers, not architecture. */
export const NOTEBOOK_LIMITS: NotebookLimits = { mindChars: 10000, fileChars: 12000, files: 30 };

export type EditOp = "create" | "str_replace" | "insert" | "delete" | "rename";

/** An edit as a command produces it, before the store gives it a sequence number. */
export interface EditDraft {
  readonly op: EditOp;
  readonly path: string;
  /** The file's whole content after the edit (create, str_replace, insert), so the fold stays trivial. */
  readonly content?: string;
  readonly newPath?: string;
}

/** An edit as stored: append-only, with its revision (`seq`) and the memory session that made it. */
export interface Edit extends EditDraft {
  readonly seq: number;
  readonly sessionId: string;
  readonly at: string;
}

export type Files = ReadonlyMap<string, string>;

/** The current notebook: a fold over its edits, in sequence order. */
export function foldNotebook(edits: readonly EditDraft[]): Map<string, string> {
  const files = new Map<string, string>();
  for (const e of edits) {
    if (e.op === "delete") files.delete(e.path);
    else if (e.op === "rename") {
      files.set(e.newPath ?? e.path, files.get(e.path) ?? "");
      files.delete(e.path);
    } else files.set(e.path, e.content ?? "");
  }
  return new Map([...files].sort(([a], [b]) => a.localeCompare(b)));
}

/** The notebook as a list, as the contestant reads it. */
export function listing(files: Files): string {
  if (!files.size) return `${NOTEBOOK_ROOT} is empty: no files yet.`;
  return [`${NOTEBOOK_ROOT} (${files.size} files):`, ...[...files].map(([p, c]) => `- ${p} (${c.length} characters, ${c.split("\n").length} lines)`)].join("\n");
}

export interface CommandResult {
  /** The edit to append, when the command changes the notebook. */
  readonly edit?: EditDraft;
  /** What the contestant reads back. */
  readonly output: string;
  readonly error: boolean;
}

export const NOTEBOOK_COMMANDS = ["view", "create", "str_replace", "insert", "delete", "rename"] as const;
export type NotebookCommand = (typeof NOTEBOOK_COMMANDS)[number];

export function isNotebookCommand(name: string): name is NotebookCommand {
  return (NOTEBOOK_COMMANDS as readonly string[]).includes(name);
}

const fail = (output: string): CommandResult => ({ output: `Error: ${output}`, error: true });

/** Runs one notebook command against the current files. Never throws for bad input: errors are returned as text. */
export function runNotebookCommand(files: Files, name: NotebookCommand, args: Readonly<Record<string, unknown>>, limits: NotebookLimits = NOTEBOOK_LIMITS): CommandResult {
  const limitFor = (p: string) => (p === MIND_PATH ? limits.mindChars : limits.fileChars);
  const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
  const path = checkPath(args.path, name === "view");
  if ("error" in path) return fail(path.error);
  // A missing or misnamed argument is refused, never read as empty text.
  const required = { view: [], create: ["file_text"], str_replace: ["old_str", "new_str"], insert: ["insert_text"], delete: [], rename: [] }[name];
  const missing = required.filter((key) => typeof args[key] !== "string");
  if (missing.length) return fail(`${name} needs ${missing.join(" and ")} as text. Nothing was changed.`);
  const p = path.path;
  switch (name) {
    case "view": {
      if (p === NOTEBOOK_ROOT) return { output: listing(files), error: false };
      const content = files.get(p);
      if (content === undefined) return fail(`${p} does not exist. ${listing(files)}`);
      return { output: content.split("\n").map((line, i) => `${String(i + 1).padStart(4)}  ${line}`).join("\n"), error: false };
    }
    case "create": {
      const content = text("file_text");
      if (!files.has(p) && files.size >= limits.files) return fail(`the notebook already has ${files.size} files, the most allowed. Delete or merge files first.`);
      if (content.length > limitFor(p)) return fail(`${p} would be ${content.length} characters; the limit is ${limitFor(p)}. Nothing was written.`);
      return { edit: { op: "create", path: p, content }, output: `${files.has(p) ? "Overwrote" : "Created"} ${p} (${content.length} characters).`, error: false };
    }
    case "str_replace": {
      const content = files.get(p);
      if (content === undefined) return fail(`${p} does not exist.`);
      const oldStr = text("old_str");
      const count = oldStr ? content.split(oldStr).length - 1 : 0;
      if (count !== 1) return fail(`old_str must appear exactly once in ${p}; it appears ${count} times. Nothing was changed.`);
      const next = content.replace(oldStr, () => text("new_str"));
      if (next.length > limitFor(p)) return fail(`${p} would be ${next.length} characters; the limit is ${limitFor(p)}. Nothing was changed.`);
      return { edit: { op: "str_replace", path: p, content: next }, output: `Edited ${p} (${next.length} characters).`, error: false };
    }
    case "insert": {
      const content = files.get(p);
      if (content === undefined) return fail(`${p} does not exist.`);
      const lines = content.split("\n");
      const at = args.insert_line;
      if (typeof at !== "number" || !Number.isInteger(at) || at < 0 || at > lines.length) return fail(`insert_line must be a whole number from 0 to ${lines.length}.`);
      const added = text("insert_text").split("\n");
      lines.splice(at, 0, ...added);
      const next = lines.join("\n");
      if (next.length > limitFor(p)) return fail(`${p} would be ${next.length} characters; the limit is ${limitFor(p)}. Nothing was changed.`);
      return { edit: { op: "insert", path: p, content: next }, output: `Inserted ${added.length} lines into ${p} after line ${at} (${next.length} characters).`, error: false };
    }
    case "delete": {
      if (!files.has(p)) return fail(`${p} does not exist.`);
      return { edit: { op: "delete", path: p }, output: `Deleted ${p}. It is gone from your notebook; the history of your edits is kept.`, error: false };
    }
    case "rename": {
      const target = checkPath(args.new_path, false);
      if ("error" in target) return fail(target.error);
      const content = files.get(p);
      if (content === undefined) return fail(`${p} does not exist.`);
      if (files.has(target.path)) return fail(`${target.path} already exists.`);
      if (content.length > limitFor(target.path)) return fail(`${p} is too long to become ${target.path} (limit ${limitFor(target.path)}).`);
      return { edit: { op: "rename", path: p, newPath: target.path }, output: `Renamed ${p} to ${target.path}.`, error: false };
    }
  }
}

/** Whether an edit touches the mind: writes it, deletes it, or renames into or out of it. */
export function touchesMind(edit: EditDraft): boolean {
  return edit.path === MIND_PATH || edit.newPath === MIND_PATH;
}

/** Path safety (ADR 16): every path resolves inside the notebook; no `..`, no odd characters, at most two folders deep. */
export function checkPath(path: unknown, allowRoot: boolean): { path: string } | { error: string } {
  if (typeof path !== "string" || !path.trim()) return { error: `a path is required, under ${NOTEBOOK_ROOT}.` };
  const p = path.trim().replace(/\/+$/, "");
  if (allowRoot && p === NOTEBOOK_ROOT) return { path: p };
  if (!p.startsWith(`${NOTEBOOK_ROOT}/`)) return { error: `${path} is outside the notebook. Every path starts with ${NOTEBOOK_ROOT}/.` };
  const rest = p.slice(NOTEBOOK_ROOT.length + 1);
  const parts = rest.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return { error: `${path} is not a valid notebook path.` };
  if (!/^[A-Za-z0-9 _\-./]+$/.test(rest)) return { error: `${path} has characters a notebook path can't have. Use letters, digits, spaces, - _ . and /.` };
  if (parts.length > 3) return { error: `${path} is nested too deep (at most two folders).` };
  return { path: p };
}
