import { Database } from "bun:sqlite";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { fileURLToPath } from "node:url";
import {
  createAssetsRepository,
  type AssetsRepository,
} from "./assets-repository";
import {
  createDisplaysRepository,
  type DisplaysRepository,
} from "./displays-repository";
import {
  createPairingsRepository,
  type PairingsRepository,
} from "./pairings-repository";
import {
  createScenesRepository,
  type ScenesRepository,
} from "./scenes-repository";
import {
  createCharactersRepository,
  type CharactersRepository,
} from "./characters-repository";
import {
  createCombatRepository,
  type CombatRepository,
} from "./combat-repository";
import {
  createInvitationsRepository,
  type InvitationsRepository,
} from "./invitations-repository";
import {
  createRollsRepository,
  type RollsRepository,
} from "./rolls-repository";
import {
  createRoomsRepository,
  type RoomsRepository,
} from "./rooms-repository";
import {
  createManualSearchRepository,
  type ManualSearchRepository,
} from "./manual-search";
import * as schema from "./schema";
import {
  createUsersRepository,
  type UsersRepository,
} from "./users-repository";
import {
  createSettingsRepository,
  type SettingsRepository,
} from "./settings-repository";

export type {
  AssetRecord,
  AssetsRepository,
  NewAsset,
} from "./assets-repository";
export { ASSET_MIME_TYPES } from "./assets-repository";
export type {
  DisplayRecord,
  DisplaysRepository,
  NewDisplay,
} from "./displays-repository";
export type {
  NewPairing,
  PairingAttempt,
  PairingClaim,
  PairingRecord,
  PairingsRepository,
  PairingStatus,
} from "./pairings-repository";
export {
  drawingDataSchema,
  MAX_DRAWINGS_PER_SCENE,
  MAX_SCENES_PER_ROOM,
  MAX_STROKE_POINTS,
  MAX_TOKENS_PER_SCENE,
  MIN_VIEW_SIZE,
  sceneViewRect,
  viewRectSchema,
  type DrawingChanges,
  type DrawingData,
  type DrawingKind,
  type DrawingRecord,
  type NewDrawing,
  type NewScene,
  type NewToken,
  type SceneChangeResult,
  type SceneChanges,
  type SceneFailure,
  type SceneRecord,
  type ScenesRepository,
  type TokenChanges,
  type TokenRecord,
  type ViewRect,
} from "./scenes-repository";
export type { JsonValue } from "./json";
/** For credentials kept only as a hash (invitations, displays). */
export { hashToken, randomToken } from "./tokens";
export type {
  ChangeRecord,
  CharacterChanges,
  CharacterRecord,
  CharactersRepository,
  CharacterStatus,
  NewCharacter,
  UpdateResult,
} from "./characters-repository";
export type { NewRoll, RollRecord, RollsRepository } from "./rolls-repository";
export type { CombatRepository } from "./combat-repository";
export type { SettingsRepository } from "./settings-repository";
export type {
  InstanceRole,
  UserRecord,
  UsersRepository,
} from "./users-repository";
export {
  toMatchQuery,
  type ManualDocument,
  type ManualHit,
  type ManualSearchFilters,
  type ManualSearchRepository,
} from "./manual-search";
export {
  LastAdminError,
  LastGmError,
  MemberExistsError,
  SceneAssetError,
  SceneLimitError,
  SceneParentError,
} from "./errors";
export type {
  AcceptResult,
  InvitationPreview,
  InvitationRecord,
  InvitationRejection,
  InvitationsRepository,
  NewInvitation,
} from "./invitations-repository";
export type {
  MemberRecord,
  NewRoom,
  RoomRecord,
  RoomRole,
  RoomsRepository,
  RoomWithRole,
} from "./rooms-repository";

/** Migrations folder, resolved relative to this module so it works on Windows and Linux. */
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * What Better Auth needs, and nothing else. Better Auth's Drizzle adapter requires a
 * Drizzle instance plus the table definitions, so this is the one deliberate exception
 * to "Drizzle only behind repositories". It reuses the connection that `openDatabase`
 * opened (no second connection). Used only by `apps/server`'s auth setup.
 */
export interface AuthDatabase {
  db: BunSQLiteDatabase<typeof schema>;
  schema: {
    user: typeof schema.user;
    session: typeof schema.session;
    account: typeof schema.account;
    verification: typeof schema.verification;
  };
}

export interface DatabaseHandle {
  settings: SettingsRepository;
  users: UsersRepository;
  rooms: RoomsRepository;
  invitations: InvitationsRepository;
  characters: CharactersRepository;
  rolls: RollsRepository;
  combat: CombatRepository;
  scenes: ScenesRepository;
  displays: DisplaysRepository;
  pairings: PairingsRepository;
  assets: AssetsRepository;
  manualSearch: ManualSearchRepository;
  auth: AuthDatabase;
}

/**
 * Opens (or creates) the SQLite database at `path`, applies pending migrations
 * and returns the repositories plus the handle Better Auth needs.
 * Use `":memory:"` for an in-memory database.
 */
export function openDatabaseHandle(path: string): DatabaseHandle {
  const client = new Database(path, { create: true });
  client.exec("PRAGMA journal_mode = WAL;");
  client.exec("PRAGMA foreign_keys = ON;");

  const db = drizzle({ client, schema });
  migrate(db, { migrationsFolder });

  return {
    settings: createSettingsRepository(client, db),
    users: createUsersRepository(db),
    rooms: createRoomsRepository(db),
    invitations: createInvitationsRepository(db),
    characters: createCharactersRepository(db),
    rolls: createRollsRepository(db),
    combat: createCombatRepository(db),
    scenes: createScenesRepository(db),
    displays: createDisplaysRepository(db),
    pairings: createPairingsRepository(db),
    assets: createAssetsRepository(db),
    manualSearch: createManualSearchRepository(client),
    auth: {
      db,
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    },
  };
}

/** Same as `openDatabaseHandle` but returns only the settings repository. */
export function openDatabase(path: string): SettingsRepository {
  return openDatabaseHandle(path).settings;
}
