import type { SettingsRepository } from "@role-manager/db";
import { z } from "zod";

export const registrationModeSchema = z.enum(["open", "invite"]);
export type RegistrationMode = z.infer<typeof registrationModeSchema>;

const KEY = "registration.mode";

/** Without a stored value, registration is by invitation: the safe default for a self-hosted instance. */
export async function getRegistrationMode(
  settings: SettingsRepository,
): Promise<RegistrationMode> {
  const parsed = registrationModeSchema.safeParse(await settings.get(KEY));
  return parsed.success ? parsed.data : "invite";
}

export async function setRegistrationMode(
  settings: SettingsRepository,
  mode: RegistrationMode,
): Promise<void> {
  await settings.set(KEY, mode);
}
