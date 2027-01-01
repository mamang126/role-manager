type Complexity = "low" | "medium" | "high";

const RANK: Record<Complexity, number> = { low: 0, medium: 1, high: 2 };

interface Sortable {
  name: string;
  complexity?: Complexity;
  recommended?: boolean;
}

/**
 * Options from the easiest to the hardest to play. Inside each difficulty the recommended one
 * comes first and then the rest by name in Spanish. Options without a difficulty keep their
 * order and go last; the input is not changed.
 */
export function sortByDifficulty<T extends Sortable>(
  options: readonly T[],
): T[] {
  if (!options.some((o) => o.complexity)) return [...options];
  const rank = (o: Sortable) =>
    o.complexity ? RANK[o.complexity] : Object.keys(RANK).length;
  return options
    .map((option, position) => ({ option, position }))
    .sort(
      (a, b) =>
        rank(a.option) - rank(b.option) ||
        Number(!!b.option.recommended) - Number(!!a.option.recommended) ||
        a.option.name.localeCompare(b.option.name, "es") ||
        a.position - b.position,
    )
    .map(({ option }) => option);
}
