// People as cast members; moves into @ig/casting with the cast record (ADR 32; not built yet).
import type { Pronoun } from "./seat-models.ts";

/** A person who may play a human seat or guide a guided seat as its puppetmaster (glossary: person, puppetmaster; ADR 33). */
export interface Person {
  readonly id: string;
  readonly displayName: string;
  readonly shortNames: readonly string[];
  readonly pronoun: Pronoun;
  /** Test people may be canon only on scratch databases, never on the real databases under `data/`. */
  readonly test?: true;
}

export const PEOPLE: Readonly<Record<string, Person>> = {
  egodeathseason: { id: "egodeathseason", displayName: "EgoDeathSeason", shortNames: ["Ego", "Ego Death"], pronoun: "they" },
  "test-human": { id: "test-human", displayName: "Test Human", shortNames: [], pronoun: "they", test: true },
  "test-puppetmaster": { id: "test-puppetmaster", displayName: "Test Puppetmaster", shortNames: [], pronoun: "they", test: true },
};

/** Resolves a person id from a CLI flag (`--human` or `--guide`), or throws listing known people. */
export function personFor(id: string, flag: string): Person {
  const person = PEOPLE[id];
  if (!person) throw new Error(`${flag}: unknown person ${id} (known: ${Object.keys(PEOPLE).join(", ")})`);
  return person;
}
