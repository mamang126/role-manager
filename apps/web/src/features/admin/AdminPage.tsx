import { Button } from "@role-manager/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, inputClass } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { meQuery } from "../auth/session";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  active: boolean;
}

const usersQuery = {
  queryKey: ["admin", "users"],
  queryFn: async () =>
    (await api<AdminUser[]>("GET", "/api/admin/users")).data ?? [],
};
const settingsQuery = {
  queryKey: ["admin", "settings"],
  queryFn: async () =>
    (
      await api<{ registration: "open" | "invite" }>(
        "GET",
        "/api/admin/settings",
      )
    ).data,
};

export function AdminPage() {
  const { t } = useTranslation();
  const me = useQuery(meQuery).data;
  const users = useQuery(usersQuery);
  const settings = useQuery(settingsQuery);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [link, setLink] = useState<{ name: string; url: string }>();

  const changeMode = useMutation({
    mutationFn: (registration: "open" | "invite") =>
      api("PUT", "/api/admin/settings", { registration }),
    onSuccess: async (result) => {
      setError(result.ok ? undefined : errorText(t, result));
      setMessage(result.ok ? t("admin.saved") : undefined);
      await queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      await queryClient.invalidateQueries({ queryKey: ["instance"] });
    },
  });

  const setActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api(
        "POST",
        `/api/admin/users/${id}/${active ? "reactivate" : "deactivate"}`,
      ),
    onSuccess: async (result) => {
      setError(
        result.ok
          ? undefined
          : errorText(t, result, { last_admin: t("admin.lastAdmin") }),
      );
      setMessage(undefined);
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });

  async function makeLink(user: AdminUser) {
    const result = await api<{ url: string }>(
      "POST",
      `/api/admin/users/${user.id}/password-reset`,
    );
    if (!result.ok || !result.data) {
      setError(errorText(t, result));
      return;
    }
    setError(undefined);
    setLink({ name: user.name, url: result.data.url });
  }

  if (me && me.role !== "admin") {
    return (
      <main id="main" className="mx-auto max-w-xl p-4 sm:p-6">
        <p role="alert">{t("common.forbidden")}</p>
      </main>
    );
  }

  return (
    <main
      id="main"
      className="mx-auto flex max-w-2xl flex-col gap-6 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{t("admin.title")}</h1>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">
          <label htmlFor="registration-mode">{t("admin.registration")}</label>
        </h2>
        <select
          id="registration-mode"
          className={inputClass}
          value={settings.data?.registration ?? "invite"}
          onChange={(e) =>
            changeMode.mutate(e.target.value as "open" | "invite")
          }
        >
          <option value="invite">{t("admin.registrationInvite")}</option>
          <option value="open">{t("admin.registrationOpen")}</option>
        </select>
        <p role="status" className="min-h-5 text-sm">
          {message}
        </p>
      </section>

      <FormError message={error} />

      {link && (
        <section
          aria-labelledby="link-h"
          className="flex flex-col gap-2 rounded-md border border-border p-4"
        >
          <h2 id="link-h" className="text-lg font-semibold">
            {t("admin.resetLinkTitle", { name: link.name })}
          </h2>
          <Field
            label={t("admin.resetLink")}
            hint={t("admin.resetLinkHint")}
            value={link.url}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
        </section>
      )}

      <section aria-labelledby="users-h" className="flex flex-col gap-3">
        <h2 id="users-h" className="text-xl font-semibold">
          {t("admin.users")}
        </h2>
        <ul className="flex flex-col gap-2">
          {users.data?.map((u) => (
            <li
              key={u.id}
              className="flex flex-col gap-2 rounded-md border border-border px-3 py-2"
            >
              <span>
                <strong>{u.name}</strong>{" "}
                <span className="break-all text-sm text-muted-foreground">
                  {u.email}
                </span>
                <br />
                <span className="text-sm">
                  {u.role === "admin"
                    ? t("admin.roleAdmin")
                    : t("admin.roleUser")}
                  {" · "}
                  {u.active ? t("admin.active") : t("admin.inactive")}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (
                      !u.active ||
                      confirm(t("admin.deactivateConfirm", { name: u.name }))
                    ) {
                      setActive.mutate({ id: u.id, active: !u.active });
                    }
                  }}
                >
                  {u.active ? t("admin.deactivate") : t("admin.reactivate")}
                </Button>
                {u.active && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => makeLink(u)}
                  >
                    {t("admin.resetLink")}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
