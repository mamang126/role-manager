import { Button } from "@role-manager/ui";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import type { Room } from "./api";

export function SettingsPanel({ room }: { room: Room }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["room", room.id] });
    await queryClient.invalidateQueries({ queryKey: ["rooms"] });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const result = await api("PATCH", `/api/rooms/${room.id}`, {
      name: String(data.get("name")),
      description: String(data.get("description")),
    });
    setMessage(result.ok ? t("rooms.settingsSaved") : undefined);
    setError(result.ok ? undefined : errorText(t, result));
    if (result.ok) await refresh();
  }

  async function archive() {
    if (!confirm(t("rooms.archiveConfirm"))) return;
    const result = await api("POST", `/api/rooms/${room.id}/archive`);
    setError(result.ok ? undefined : errorText(t, result));
    if (result.ok) await refresh();
  }

  return (
    <section aria-labelledby="settings-h" className="flex flex-col gap-3">
      <h2 id="settings-h" className="text-xl font-semibold">
        {t("rooms.settings")}
      </h2>
      {!room.archived && (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Field
            label={t("rooms.name")}
            name="name"
            defaultValue={room.name}
            required
            maxLength={80}
          />
          <Field
            label={t("rooms.description")}
            name="description"
            defaultValue={room.description}
            maxLength={500}
          />
          <FormError message={error} />
          <p role="status" className="min-h-5 text-sm">
            {message}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{t("common.save")}</Button>
            <Button type="button" variant="outline" onClick={archive}>
              {t("rooms.archive")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
