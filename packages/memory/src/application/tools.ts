// The tools of a reflection (ADR 26), as every provider sees them before adapter formatting (principle 4).
import type { ToolDefinition } from "@ig/core/ports";
import { NOTEBOOK_ROOT } from "../domain/index.ts";

const str = (description: string) => ({ type: "string", description });
const int = (description: string) => ({ type: "integer", description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });

export const REFLECTION_TOOLS: readonly ToolDefinition[] = [
  {
    name: "list_matches",
    description: "List your past canon episodes in the archive: id, game, date, the seat you played, the players and how it ended.",
    parameters: obj({}, []),
  },
  {
    name: "read_match",
    description:
      "Read the record of one of your episodes: everything you saw and said during play, plus what opened to every player once it ended, round by round. A match's aftermath, if it had one, follows its result. Give a range of rounds to read part of it; without one you get the whole record (long records are cut, and say where to go on).",
    parameters: obj(
      {
        match_id: str("The episode id from list_matches."),
        from_round: int("First round to read (0 is the setup). Optional."),
        to_round: int("Last round to read. Optional."),
        from_line: int("With from_round: the line of that round to start from, when a cut said so. Optional."),
      },
      ["match_id"],
    ),
  },
  { name: "view", description: `Show a notebook file with line numbers, or the list of files if the path is ${NOTEBOOK_ROOT}.`, parameters: obj({ path: str(`A path under ${NOTEBOOK_ROOT}.`) }, ["path"]) },
  { name: "create", description: "Create a notebook file, or overwrite it whole.", parameters: obj({ path: str(`A path under ${NOTEBOOK_ROOT}, for example ${NOTEBOOK_ROOT}/lessons.md.`), file_text: str("The whole content of the file.") }, ["path", "file_text"]) },
  { name: "str_replace", description: "Replace one exact piece of text in a notebook file. old_str must appear exactly once.", parameters: obj({ path: str("The file."), old_str: str("The exact text to replace."), new_str: str("The text to put in its place (may be empty).") }, ["path", "old_str", "new_str"]) },
  { name: "insert", description: "Insert lines into a notebook file after a given line (0 inserts at the top).", parameters: obj({ path: str("The file."), insert_line: int("Insert after this line number."), insert_text: str("The text to insert.") }, ["path", "insert_line", "insert_text"]) },
  { name: "delete", description: "Delete a notebook file. It is gone from your notebook; the history of your edits is kept.", parameters: obj({ path: str("The file.") }, ["path"]) },
  { name: "rename", description: "Rename or move a notebook file.", parameters: obj({ path: str("The file."), new_path: str(`Its new path, under ${NOTEBOOK_ROOT}.`) }, ["path", "new_path"]) },
  { name: "finish", description: "End this session. Use it when your notebook says what you want to remember.", parameters: obj({ note: str("Optional: one line on what you changed.") }, []) },
];
