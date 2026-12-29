import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { invitationFromRedirect, safeRedirect } from "./redirect";
import { instanceQuery, register, sessionChanged, signIn } from "./session";

interface Props {
  mode: "login" | "register";
  /** Login: page to return to afterwards. */
  redirect?: string | undefined;
  /** Register: token of the invitation link the person arrived with. */
  invitation?: string | undefined;
}

export function AuthForm({ mode, redirect, invitation }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const instance = useQuery(instanceQuery);
  const preview = useQuery({
    queryKey: ["invitation", invitation],
    enabled: mode === "register" && invitation !== undefined,
    queryFn: () =>
      api<{ roomName: string }>("GET", `/api/invitations/${invitation}`),
  });

  const closed =
    mode === "register" &&
    instance.data?.registration === "invite" &&
    instance.data.hasUsers;
  const invitedRoom = preview.data?.data?.roomName;
  const invalidInvitation =
    invitation !== undefined && preview.data && !preview.data.ok;
  const blocked = closed && !invitedRoom;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    setBusy(true);
    setError(undefined);
    const result =
      mode === "register"
        ? await register({
            name: String(data.get("name")),
            email,
            password,
            invitation,
          })
        : await signIn(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(
        mode === "login" && result.status === 401
          ? t("auth.login.error")
          : mode === "register" && result.status === 400
            ? t("auth.register.error")
            : errorText(t, result, {
                registration_closed: t("auth.register.closed"),
              }),
      );
      return;
    }
    await sessionChanged();
    const roomId =
      mode === "register"
        ? (result.data as { roomId?: string } | undefined)?.roomId
        : undefined;
    router.history.push(
      roomId ? `/rooms/${roomId}` : safeRedirect(redirect, "/rooms"),
    );
  }

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-sm flex-col gap-4 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{t(`auth.${mode}.title`)}</h1>
      {invitedRoom && (
        <p>{t("auth.register.invitedTo", { room: invitedRoom })}</p>
      )}
      {invalidInvitation && (
        <p role="alert">{t("auth.register.invalidInvitation")}</p>
      )}
      {blocked && !invalidInvitation && (
        <p role="status">{t("auth.register.closed")}</p>
      )}
      {!blocked && (
        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-3"
          noValidate={false}
        >
          {mode === "register" && (
            <Field
              label={t("auth.name")}
              name="name"
              required
              maxLength={80}
              autoComplete="name"
            />
          )}
          <Field
            label={t("auth.email")}
            name="email"
            type="email"
            required
            autoComplete="email"
          />
          <Field
            label={t("auth.password")}
            hint={mode === "register" ? t("auth.passwordHint") : undefined}
            name="password"
            type="password"
            required
            minLength={mode === "register" ? 8 : undefined}
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
          />
          <FormError message={error} />
          <Button type="submit" disabled={busy}>
            {t(`auth.${mode}.submit`)}
          </Button>
        </form>
      )}
      {mode === "login" ? (
        <Link
          to="/register"
          search={{
            invitation: invitation ?? invitationFromRedirect(redirect),
          }}
          className="underline"
        >
          {t("auth.login.switch")}
        </Link>
      ) : (
        <Link
          to="/login"
          search={{
            redirect: invitation ? `/invite/${invitation}` : undefined,
          }}
          className="underline"
        >
          {t("auth.register.switch")}
        </Link>
      )}
    </main>
  );
}
