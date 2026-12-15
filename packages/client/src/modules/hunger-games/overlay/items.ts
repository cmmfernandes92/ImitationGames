import type { PodKind } from "@ig/hunger-games/contract";

/** Vite-resolved URLs for the Hunger Games inventory item cards copied into `assets/items/`. */
export const ITEM_CARDS: Readonly<Record<PodKind | "empty", string>> = {
  armour: new URL("../assets/items/armour.webp", import.meta.url).href,
  bow: new URL("../assets/items/bow.webp", import.meta.url).href,
  empty: new URL("../assets/items/empty.webp", import.meta.url).href,
  food: new URL("../assets/items/food.webp", import.meta.url).href,
  knife: new URL("../assets/items/knife.webp", import.meta.url).href,
  medicine: new URL("../assets/items/medicine.webp", import.meta.url).href,
  spear: new URL("../assets/items/spear.webp", import.meta.url).href,
  spyglass: new URL("../assets/items/spyglass.webp", import.meta.url).href,
  trap: new URL("../assets/items/trap.webp", import.meta.url).href,
};
