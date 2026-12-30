import type { AssistantView } from "@role-manager/system-dnd5e";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { allEntriesQuery, vocabularyQuery } from "../manual/api";

export type Field = AssistantView["fields"][number];
export type Option = Field["options"][number];
export type Step = AssistantView["steps"][number]["id"];

/** Spanish names for the ids that come without one. */
export function useNames() {
  const { t } = useTranslation();
  const vocabulary = useQuery(vocabularyQuery).data?.data;
  const skill = useCallback(
    (id: string) =>
      (vocabulary?.skills as Record<string, string> | undefined)?.[id] ?? id,
    [vocabulary],
  );
  const ability = useCallback(
    (id: string) =>
      (vocabulary?.abilities as Record<string, string> | undefined)?.[id] ?? id,
    [vocabulary],
  );
  const field = useCallback(
    (id: string) => t(`characters.fields.${id}` as "characters.fields.name"),
    [t],
  );
  const option = useCallback(
    (fieldId: string, o: Option) => {
      if (o.name) return o.name;
      if (fieldId === "order") {
        return t(`characters.orders.${o.id as "protector"}`);
      }
      if (fieldId === "species.size") {
        return t(`characters.sizes.${o.id as "small"}`);
      }
      return fieldId.endsWith("ability") ? ability(o.id) : skill(o.id);
    },
    [t, ability, skill],
  );
  const damage = useCallback(
    (id: string) =>
      (vocabulary?.damageTypes as Record<string, string> | undefined)?.[
        id
      ]?.toLowerCase() ?? id,
    [vocabulary],
  );
  const mastery = useCallback(
    (id: string) =>
      (vocabulary?.mastery as Record<string, string> | undefined)?.[id] ?? id,
    [vocabulary],
  );
  const entries = useQuery(allEntriesQuery).data?.data;
  const item = useCallback(
    (i: { id?: string; name?: string }) =>
      i.name ??
      entries?.find((e) => e.type === "equipment" && e.id === i.id)?.name ??
      i.id ??
      "",
    [entries],
  );
  return { skill, ability, field, option, damage, mastery, item };
}
