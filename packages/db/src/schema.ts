import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Instance-wide settings. `value` holds a JSON document as text; it is
 * validated with Zod on write and on read (see `settings-repository.ts`).
 * `updated_at` is epoch milliseconds in UTC.
 */
export const instanceSetting = sqliteTable("instance_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
