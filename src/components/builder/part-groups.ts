import {
  BLOCK_SYMBOLS, BLOCK_SYMBOL_LABELS, COMPONENT_SPECS, PART_CATEGORIES, type BlockSymbol, type ComponentType,
} from "./types.ts";

export type PartEntry = { type: ComponentType; label: string; symbol?: BlockSymbol };
export type PartGroup = { name: string; entries: PartEntry[] };

/** Every part that can be added, by category, with the block symbols as Electronics before the last one. */
export const PART_GROUPS: PartGroup[] = (() => {
  const standard = PART_CATEGORIES.map(({ name, types }) => ({
    name,
    entries: types.map((type): PartEntry => ({ type, label: COMPONENT_SPECS[type].label })),
  }));
  const electronics = {
    name: "Electronics",
    entries: BLOCK_SYMBOLS.map((symbol): PartEntry => ({ type: "block", label: BLOCK_SYMBOL_LABELS[symbol], symbol })),
  };
  return [...standard.slice(0, -1), electronics, ...standard.slice(-1)];
})();

/** Whether a part's name, tag, aliases or symbol hold the query, which is lower case. */
export function partMatches({ type, label, symbol }: PartEntry, query: string): boolean {
  const spec = COMPONENT_SPECS[type];
  const texts = symbol ? [label, symbol] : [spec.label, spec.tag, ...(spec.aliases ?? [])];
  return texts.some((text) => text.toLowerCase().includes(query));
}
