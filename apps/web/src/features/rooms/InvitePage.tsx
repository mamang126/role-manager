import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { meQuery } from "../auth/session";

/** Landing page of an invitation link. It keeps the token through sign-up and sign-in. */
export function InvitePage({ token }: { token: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const me = useQuery(meQuery);
  const preview = useQuery({
    queryKey: ["invitation", token],
    queryFn: () =>
      api<{ roomName: string }>(
        "GET",
        `/api/invitations/${encodeURIComponent(token)}`,
      ),
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    const result = await api<{ roomId: string }>(
      "POST",
      `/api/invitations/${encodeURIComponent(token)}/accept`,
    );
    setBusy(false);
    if (!result.ok || !result.data) {
      setError(
        result.status === 404 ? t("invite.invalid") : errorText(t, result),
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["rooms"] });
    router.history.push(`/rooms/${result.data.roomId}`);
  }

  const loading = preview.isPending || me.isPending;
  const roomName = preview.data?.data?.roomName;

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-sm flex-col gap-4 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{t("invite.title")}</h1>
      {loading && <p role="status">{t("common.loading")}</p>}
      {!loading && !roomName && <p role="alert">{t("invite.invalid")}</p>}
      {roomName && (
        <>
          <p>{t("invite.intro", { room: roomName })}</p>
          {me.data ? (
            <>
              <FormError message={error} />
              <Button onClick={join} disabled={busy}>
                {t("invite.join")}
              </Button>
            </>
          ) : (
            <>
              <p>{t("invite.needAccount")}</p>
              <Button asChild>
                <Link to="/register" search={{ invitation: token }}>
                  {t("invite.register")}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/login" search={{ redirect: `/invite/${token}` }}>
                  {t("invite.login")}
                </Link>
              </Button>
            </>
          )}
        </>
      )}
    </main>
  );
}
