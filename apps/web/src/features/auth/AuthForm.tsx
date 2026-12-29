import { Button } from "@role-manager/ui";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { signIn, signUp } from "./api";

/** Provisional form (phase 0). The final version belongs to phase 1. */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "busy" | "error" | "done">(
    "idle",
  );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    setState("busy");
    try {
      const result =
        mode === "register"
          ? await signUp(String(data.get("name")), email, password)
          : await signIn(email, password);
      setState(result.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }

  const field = "rounded-md border bg-background px-3 py-2";

  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">{t(`auth.${mode}.title`)}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {mode === "register" && (
          <label className="flex flex-col gap-1">
            {t("auth.name")}
            <input name="name" required autoComplete="name" className={field} />
          </label>
        )}
        <label className="flex flex-col gap-1">
          {t("auth.email")}
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          {t("auth.password")}
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            className={field}
          />
        </label>
        <Button type="submit" disabled={state === "busy"}>
          {t(`auth.${mode}.submit`)}
        </Button>
        <p role="status">
          {state === "error" && t(`auth.${mode}.error`)}
          {state === "done" && t(`auth.${mode}.done`)}
        </p>
      </form>
      <Link
        to={mode === "login" ? "/register" : "/login"}
        className="underline"
      >
        {t(`auth.${mode}.switch`)}
      </Link>
    </main>
  );
}
