import { Button } from "@role-manager/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { invitationsQuery, type Invitation } from "./api";
import { pointsToLocalhost } from "./localhost";
import { QrCode } from "./QrCode";

/** Shown once, right after creating: the server never returns the token again. */
function NewLink({ url }: { url: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Without clipboard permission (plain HTTP), the field below can still be selected.
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <Field
        label={t("rooms.inviteLink")}
        hint={t("rooms.inviteLinkHint")}
        value={url}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
      />
      {pointsToLocalhost(url) && (
        <p role="alert" className="text-sm text-danger">
          {t("rooms.inviteLocalhost", { host: new URL(url).host })}
        </p>
      )}
      <div>
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
        <span role="status" className="sr-only">
          {copied ? t("common.copied") : ""}
        </span>
      </div>
      <QrCode text={url} label={t("rooms.inviteQr")} />
    </div>
  );
}

export function InvitationsPanel({
  roomId,
  archived,
}: {
  roomId: string;
  archived: boolean;
}) {
  const { t, i18n } = useTranslation();
  const list = useQuery(invitationsQuery(roomId));
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();

  const create = useMutation({
    mutationFn: (body: { expiresInHours: number; maxUses: number }) =>
      api<{ url: string }>("POST", `/api/rooms/${roomId}/invitations`, body),
    onSuccess: async (result) => {
      if (!result.ok || !result.data) {
        setError(errorText(t, result));
        return;
      }
      setError(undefined);
      setUrl(result.data.url);
      await queryClient.invalidateQueries({
        queryKey: ["room", roomId, "invitations"],
      });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) =>
      api("DELETE", `/api/rooms/${roomId}/invitations/${id}`),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["room", roomId, "invitations"],
      }),
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    create.mutate({
      expiresInHours: Number(data.get("hours")),
      maxUses: Number(data.get("uses")),
    });
  }

  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section aria-labelledby="inv-h" className="flex flex-col gap-3">
      <h2 id="inv-h" className="text-xl font-semibold">
        {t("rooms.invitations")}
      </h2>
      {!archived && (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={t("rooms.inviteHours")}
              name="hours"
              type="number"
              min={1}
              max={720}
              defaultValue={168}
              required
            />
            <Field
              label={t("rooms.inviteUses")}
              name="uses"
              type="number"
              min={1}
              max={100}
              defaultValue={10}
              required
            />
          </div>
          <FormError message={error} />
          <Button type="submit" disabled={create.isPending}>
            {t("rooms.inviteCreate")}
          </Button>
        </form>
      )}
      {url && <NewLink url={url} />}
      {list.data?.length === 0 && <p>{t("rooms.inviteNone")}</p>}
      <ul className="flex flex-col gap-2">
        {list.data?.map((inv: Invitation) => (
          <li
            key={inv.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
          >
            <span className="text-sm">
              <strong>{t(`rooms.inviteStatus.${inv.status}`)}</strong>
              {" · "}
              {t("rooms.inviteUsage", { uses: inv.uses, max: inv.maxUses })}
              {" · "}
              {t("rooms.inviteExpires", { date: date.format(inv.expiresAt) })}
            </span>
            {inv.status === "active" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => revoke.mutate(inv.id)}
              >
                {t("rooms.inviteRevoke")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
