import { assets } from "./store.ts";

/**
 * Makes a painter a bake recipe (glossary; ADR 31): called with the same arguments, it gives what the asset store
 * kept, or makes it. `id` names the recipe in the store and must be unique; the build finds a recipe's file by it,
 * so it is written as a string literal here, in a file under a `recipes/` folder.
 */
export function defineRecipe<A, R>(id: string, make: (args?: A) => R): (args?: A) => R {
  assets.register(id, make as (args: never) => unknown);
  return (args?: A) => assets.take(id, args, make);
}
