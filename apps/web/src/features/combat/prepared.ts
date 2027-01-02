import { DUNGEON_CELL, type GmDungeon } from "@role-manager/protocol";

/*
 * The enemies left ready on a scene, grouped so the game master can bring in one room at a
 * time. Pure: the server still decides what the table sees.
 */

/** A token of the scene that stands for a creature of the bestiary. */
export interface CreatureToken {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  hidden: boolean;
  monsterId: string;
}

export interface PreparedGroup {
  key: string;
  /** In a dungeon: the room, a corridor, or nowhere. On a plain map, one creature. */
  kind: "room" | "corridor" | "outside" | "creature";
  number?: number;
  title?: string;
  /** Whether the party has seen the place; always, on a map without rooms. */
  discovered: boolean;
  tokens: CreatureToken[];
}

/** «Goblin», from «Goblin (B)» or «Goblin 2». */
export const creatureName = (name: string) =>
  name.replace(/\s(\([A-Z]\)|\d+)$/, "");

/** «Goblin ×3, Lobo». */
export function groupSummary(tokens: readonly CreatureToken[]): string {
  const counts = new Map<string, number>();
  for (const t of tokens) {
    const name = creatureName(t.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, n]) => (n > 1 ? `${name} ×${n}` : name))
    .join(", ");
}

const ORDER = { room: 0, corridor: 1, outside: 2, creature: 3 };

export function groupPrepared(
  tokens: readonly CreatureToken[],
  dungeon?: GmDungeon,
): PreparedGroup[] {
  const groups = new Map<string, PreparedGroup>();

  function groupOf(t: CreatureToken): Omit<PreparedGroup, "tokens"> {
    if (!dungeon) {
      return { key: t.monsterId, kind: "creature", discovered: true };
    }
    // The cell under the middle of the token.
    const x = Math.floor((t.x + t.width / 2) / DUNGEON_CELL);
    const y = Math.floor((t.y + t.height / 2) / DUNGEON_CELL);
    const area = dungeon.data.areas.find((a) =>
      a.rects.some(
        ([left, top, w, h]) =>
          x >= left && y >= top && x < left + w && y < top + h,
      ),
    );
    if (!area) return { key: "outside", kind: "outside", discovered: false };
    return {
      key: `area-${area.id}`,
      kind: area.kind,
      ...(area.number === undefined ? {} : { number: area.number }),
      ...(area.title ? { title: area.title } : {}),
      discovered: dungeon.state.revealed.includes(area.id),
    };
  }

  for (const token of tokens) {
    const of = groupOf(token);
    const group = groups.get(of.key) ?? { ...of, tokens: [] };
    group.tokens.push(token);
    groups.set(of.key, group);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      tokens: g.tokens.sort((a, b) => a.name.localeCompare(b.name, "es")),
    }))
    .sort(
      (a, b) =>
        ORDER[a.kind] - ORDER[b.kind] ||
        (a.number ?? 0) - (b.number ?? 0) ||
        groupSummary(a.tokens).localeCompare(groupSummary(b.tokens), "es"),
    );
}
