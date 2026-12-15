import { makeArmour, type ArmourOptions } from "./armour.ts";
import { makeArrow, makeBow, type ArrowOptions, type BowOptions } from "./bow.ts";
import { makeFood, type FoodOptions } from "./food.ts";
import { makeKnife, type KnifeOptions } from "./knife.ts";
import { ITEM_COLORS, itemMaterials, type ItemColors, type ItemMaterialName, type ItemMaterials } from "./materials.ts";
import { makeMedicine, type MedicineOptions } from "./medicine.ts";
import { makeSpear, type SpearOptions } from "./spear.ts";
import { makeSpyglass, type SpyglassOptions } from "./spyglass.ts";
import { makeTrap, type TrapOptions } from "./trap.ts";
import type { ItemProp } from "./work.ts";

/** Registry of Capitol-issue arena item builders keyed by engine item kind. */

export const ITEMS = {
  food: makeFood,
  medicine: makeMedicine,
  knife: makeKnife,
  spear: makeSpear,
  bow: makeBow,
  armour: makeArmour,
  trap: makeTrap,
  spyglass: makeSpyglass,
} as const;

export type ItemKind = keyof typeof ITEMS;

export type ItemOptionsMap = {
  readonly food: FoodOptions;
  readonly medicine: MedicineOptions;
  readonly knife: KnifeOptions;
  readonly spear: SpearOptions;
  readonly bow: BowOptions;
  readonly armour: ArmourOptions;
  readonly trap: TrapOptions;
  readonly spyglass: SpyglassOptions;
};

/** Builds an arena item by kind name (`food`, `medicine`, `knife`, `spear`, `bow`, `armour`, `trap`, `spyglass`). */
export function makeItem<K extends ItemKind>(kind: K, options?: ItemOptionsMap[K]): ItemProp {
  const make = ITEMS[kind] as ((o?: ItemOptionsMap[K]) => ItemProp) | undefined;
  if (!make) throw new Error(`items: no item called "${kind}"`);
  return make(options);
}

export {
  ITEM_COLORS,
  itemMaterials,
  makeArmour,
  makeArrow,
  makeBow,
  makeFood,
  makeKnife,
  makeMedicine,
  makeSpear,
  makeSpyglass,
  makeTrap,
  type ArmourOptions,
  type ArrowOptions,
  type BowOptions,
  type FoodOptions,
  type ItemColors,
  type ItemMaterialName,
  type ItemMaterials,
  type ItemProp,
  type KnifeOptions,
  type MedicineOptions,
  type SpearOptions,
  type SpyglassOptions,
  type TrapOptions,
};
