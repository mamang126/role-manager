import { Button } from "@role-manager/ui";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";

export function ResetPassword({ token }: { token: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string>();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setState("busy");
    setError(undefined);
    const result = await api(
      "POST",
      `/api/password-reset/${encodeURIComponent(token)}`,
      { password },
    );
    if (result.ok) {
      setState("done");
      return;
    }
    setState("idle");
    setError(
      result.status === 404 ? t("auth.reset.error") : errorText(t, result),
    );
  }

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-sm flex-col gap-4 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{t("auth.reset.title")}</h1>
      {state === "done" ? (
        <>
          <p role="status">{t("auth.reset.done")}</p>
          <Link
            to="/login"
            search={{ redirect: undefined }}
            className="underline"
          >
            {t("auth.reset.goLogin")}
          </Link>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Field
            label={t("auth.newPassword")}
            hint={t("auth.passwordHint")}
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
          <FormError message={error} />
          <Button type="submit" disabled={state === "busy"}>
            {t("auth.reset.submit")}
          </Button>
        </form>
      )}
    </main>
  );
}
