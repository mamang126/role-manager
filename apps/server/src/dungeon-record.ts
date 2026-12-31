import type { SceneRecord } from "@role-manager/db";
import {
  DungeonSchema,
  DungeonStateSchema,
  type GmDungeon,
} from "@role-manager/protocol";

/**
 * The dungeon of a stored scene. Stored JSON that does not validate throws: showing such a
 * scene without its fog would give away everything on it.
 */
export function readDungeon(
  record: Pick<SceneRecord, "dungeon" | "dungeonState">,
): GmDungeon | null {
  if (record.dungeon === null) return null;
  return {
    data: DungeonSchema.parse(JSON.parse(record.dungeon)),
    state: DungeonStateSchema.parse(JSON.parse(record.dungeonState ?? "null")),
  };
}
