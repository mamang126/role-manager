import { Button } from "@role-manager/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { membersQuery } from "./api";

export function MembersPanel({
  roomId,
  myId,
  isGm,
}: {
  roomId: string;
  myId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const members = useQuery(membersQuery(roomId));
  const [error, setError] = useState<string>();

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["room", roomId] });
    await queryClient.invalidateQueries({ queryKey: ["rooms"] });
  }

  const act = useMutation({
    mutationFn: ({
      method,
      path,
      body,
    }: {
      method: string;
      path: string;
      body?: unknown;
    }) => api(method, `/api/rooms/${roomId}/${path}`, body),
    onSuccess: async (result) => {
      setError(
        result.ok
          ? undefined
          : errorText(t, result, { last_gm: t("rooms.lastGm") }),
      );
      await refresh();
    },
  });

  return (
    <section aria-labelledby="members-h" className="flex flex-col gap-3">
      <h2 id="members-h" className="text-xl font-semibold">
        {t("rooms.members")}
      </h2>
      <FormError message={error} />
      <ul className="flex flex-col gap-2">
        {members.data?.map((m) => (
          <li
            key={m.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
          >
            <span>
              {m.name}
              {m.userId === myId && ` ${t("rooms.memberYou")}`}
              <span className="text-sm text-muted-foreground">
                {" · "}
                {m.role === "gm" ? t("rooms.roleGm") : t("rooms.rolePlayer")}
              </span>
            </span>
            {isGm && m.userId !== myId && (
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (confirm(t("rooms.transferConfirm", { name: m.name }))) {
                      act.mutate({
                        method: "POST",
                        path: "transfer-gm",
                        body: { userId: m.userId },
                      });
                    }
                  }}
                >
                  {t("rooms.transfer")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (confirm(t("rooms.expelConfirm", { name: m.name }))) {
                      act.mutate({
                        method: "DELETE",
                        path: `members/${m.userId}`,
                      });
                    }
                  }}
                >
                  {t("rooms.expel")}
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
