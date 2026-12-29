/** Game systems a room can use, with the version of the content bundled in this release. */
export const SYSTEMS = { dnd5e: "5.2.1" } as const;

export type SystemId = keyof typeof SYSTEMS;

export const systemIds = Object.keys(SYSTEMS) as [SystemId, ...SystemId[]];
