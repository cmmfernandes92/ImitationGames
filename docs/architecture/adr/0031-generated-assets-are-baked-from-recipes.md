# 31. Generated assets are baked from recipes

Date: 2026-12-08

## Status

Accepted (2026-12-11)

## Context

The client makes its 3D assets in code at load: textures painted on canvases, ground grids, plants and rocks scattered and merged. Nothing is drawn by hand or loaded from a model file. Making them takes time:
- In the Hunger Games prototype (`references/`, outside the repository), the show took 34 s to load.
- Keeping its seeded textures as files took that to 15 s.
- Of what is left, building what stands on the ground takes 5.5 s and the land 2.8 s.

The same code paths serve Werewolf and any later [module](../../glossary.md#module). ADR 24 lists "baking each stone to textures" as still to do. A stone is one shader with no texture, so this ADR does not cover it.

The prototype's bake had four weak points:
- each recipe's source files were listed by hand;
- it checked them by fetching sources at runtime, which a Vite build cannot do;
- recipes took functions and random streams that its keys could not tell apart;
- every decoded image stayed in memory beside its GPU copy.

## Decision

### Bake recipes

- **A [bake recipe](../../glossary.md#bake-recipe) is a pure function** from plain arguments (numbers, strings, booleans, arrays and objects of them) to plain data:
  - JSON values;
  - typed arrays (vertex attributes, indices, instance matrices);
  - RGBA images with their sampler settings.
- **A recipe takes a seed, never a random stream.** It reads no clock, no window and no global state.
- **It returns no functions.** Whatever a place needs to ask later, such as the ground's height at a point, is rebuilt at load from the data the recipe returned.
- **Recipes live in `recipes/` folders.** Their files may import only other recipe files, the seeded random generator, the recipe definer and three.js; the dependency rules check this.
- **Exact:** a result read back from the [asset store](../../glossary.md#asset-store) gives the same pixels and vertices as the recipe made. A canvas recipe is exact on the browser that painted it; a byte-for-byte check finds any drift. A canvas with clear pixels can't be read back exactly (the browser keeps its colour multiplied by its alpha), so it isn't a recipe.
- **What changes:** a recipe ends where a builder's data is made. Materials, the scene graph and anything that moves are assembled at load from the recipe's data. Composite builders are baked at their merge (a whole [sector](../../games/hunger-games/glossary.md#sector), a whole [village](../../games/werewolf/glossary.md#village)), not piece by piece.

### The asset store

- **One store of files** (`packages/client/.baked/`), named by a hash of the recipe's id and its arguments. It is generated, kept out of git, and kept apart from the client bundle.
- **Served at `/baked/`:** by the Game Server with the bundle, and by the client's dev server in development.
- **Each module has a manifest:** the entries its [places](../../glossary.md#place) asked for, so a client loads only its own [episode](../../glossary.md#episode)'s.
- **Fallback:** an entry that is missing, or whose recipe has changed since it was made, is made at load. The client works from a fresh clone, only slower.
- **Freshness:** each recipe's hash covers its file and everything it imports. Development and production builds compute it the same way. A stale entry is skipped with a warning; it never fails a check.
- **Filling:** in development, a recipe whose result the store lacks makes it and hands it to the dev server, which writes the entry. Baking a module (`npm run bake -- <module>`) opens its look page headless with every place prepared. `--check` makes every entry again and compares bytes through the GPU.
- **Memory:** each entry is uploaded to the GPU once, and its decoded image is released after the upload.

### Formats

The look must not change, so the formats are lossless:
- **Images** are PNG files, decoded off the main thread.
- **Geometry and other arrays** are raw typed-array files, read into memory as they are.

A file format changes only the load time. Once the GPU holds the data, a frame renders the same either way.

### What is baked

- **First:** the shared kit's textures, starting with Werewolf. The kit's textures that are random today are given seeds, which fixes one variant of each.
- **Then** a module's textures and its composite geometry.
- **Geometry only where measured:** for each composite, the time to read its files is weighed against the time to build it at load and against building it in a worker.

## Consequences

- Loading costs mostly reading files and uploading them. Werewolf, with its kit textures baked (33 entries, 17 MB), reaches its start button in 4.3 s instead of 9.1 s (8 December 2026). How much geometry saves is still to be measured.
- Builders are split into a recipe and an assembly, which is one more file per composite. Recipes then run in Node, so their geometry and data can be tested without a renderer.
- A recipe that hides a dependency (time, `Math.random`, window size) is caught by the byte-for-byte check, not by the compiler.
- The store can grow to hundreds of megabytes, outside git. A fresh clone starts slow until it is baked.
- The Game Server serves one more folder of static files.
