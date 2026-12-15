import { describe, expect, it } from "vitest";
import { checkPath, foldNotebook, MIND_PATH, runNotebookCommand, touchesMind, type EditDraft } from "../src/domain/index.ts";

const apply = (edits: EditDraft[], name: Parameters<typeof runNotebookCommand>[1], args: Record<string, unknown>) => {
  const result = runNotebookCommand(foldNotebook(edits), name, args, { mindChars: 50, fileChars: 100, files: 2 });
  return { result, edits: result.edit ? [...edits, result.edit] : edits };
};

describe("a notebook is a fold over its edits (ADR 16)", () => {
  it("creates, edits, inserts, renames and deletes, with every edit kept", () => {
    let edits: EditDraft[] = [];
    edits = apply(edits, "create", { path: MIND_PATH, file_text: "a\nb" }).edits;
    edits = apply(edits, "str_replace", { path: MIND_PATH, old_str: "b", new_str: "c" }).edits;
    edits = apply(edits, "insert", { path: MIND_PATH, insert_line: 1, insert_text: "x" }).edits;
    expect(foldNotebook(edits).get(MIND_PATH)).toBe("a\nx\nc");
    edits = apply(edits, "rename", { path: MIND_PATH, new_path: "/memories/old.md" }).edits;
    edits = apply(edits, "delete", { path: "/memories/old.md" }).edits;
    expect(foldNotebook(edits).size).toBe(0);
    expect(edits).toHaveLength(5);
  });

  it("refuses what would break a limit, and changes nothing", () => {
    const tooLong = apply([], "create", { path: MIND_PATH, file_text: "x".repeat(51) });
    expect(tooLong.result.error).toBe(true);
    expect(tooLong.result.edit).toBeUndefined();
    let edits = apply([], "create", { path: "/memories/a.md", file_text: "1" }).edits;
    edits = apply(edits, "create", { path: "/memories/b.md", file_text: "2" }).edits;
    expect(apply(edits, "create", { path: "/memories/c.md", file_text: "3" }).result.output).toContain("most allowed");
  });

  it("needs old_str to appear exactly once", () => {
    const edits = apply([], "create", { path: MIND_PATH, file_text: "a a" }).edits;
    expect(apply(edits, "str_replace", { path: MIND_PATH, old_str: "a", new_str: "b" }).result.output).toContain("appears 2 times");
  });

  it("knows which edits touch the mind", () => {
    expect(touchesMind({ op: "create", path: MIND_PATH })).toBe(true);
    expect(touchesMind({ op: "rename", path: "/memories/x.md", newPath: MIND_PATH })).toBe(true);
    expect(touchesMind({ op: "create", path: "/memories/x.md" })).toBe(false);
  });
});

describe("path safety (ADR 16)", () => {
  it.each(["/etc/passwd", "/memories/../x", "/memories/a/b/c/d.md", "/memories/bad|name.md", "", 42])("refuses %s", (p) => {
    expect("error" in checkPath(p, false)).toBe(true);
  });

  it("accepts paths inside the notebook, and the root only for viewing", () => {
    expect(checkPath("/memories/games/werewolf.md", false)).toEqual({ path: "/memories/games/werewolf.md" });
    expect(checkPath("/memories", true)).toEqual({ path: "/memories" });
    expect("error" in checkPath("/memories", false)).toBe(true);
  });
});
