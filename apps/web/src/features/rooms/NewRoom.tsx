import { Button } from "@role-manager/ui";
import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, inputClass } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import type { Room } from "./api";

export function NewRoom() {
  const { t } = useTranslation();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(undefined);
    const result = await api<Room>("POST", "/api/rooms", {
      name: String(data.get("name")),
      description: String(data.get("description") ?? ""),
      systemId: String(data.get("systemId")),
    });
    setBusy(false);
    if (!result.ok || !result.data) {
      setError(
        result.status === 400 ? t("rooms.createError") : errorText(t, result),
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["rooms"] });
    router.history.push(`/rooms/${result.data.id}`);
  }

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">{t("rooms.createTitle")}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <Field label={t("rooms.name")} name="name" required maxLength={80} />
        <Field
          label={t("rooms.description")}
          name="description"
          maxLength={500}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="systemId" className="text-sm font-medium">
            {t("rooms.system")}
          </label>
          <select id="systemId" name="systemId" className={inputClass}>
            <option value="dnd5e">{t("rooms.systemNames.dnd5e")}</option>
          </select>
        </div>
        <FormError message={error} />
        <Button type="submit" disabled={busy}>
          {t("common.create")}
        </Button>
      </form>
    </main>
  );
}
