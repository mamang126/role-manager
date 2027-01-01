import { Button } from "@role-manager/ui";
import { CircleCheck, Pencil, Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useViewText } from "../../i18n/charactersView";
import { FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import {
  myCharactersQuery,
  portraitIcons,
  readyMadeQuery,
  type CharacterItem,
} from "./api";
import { roomsQuery } from "../rooms/api";

export function CharactersList() {
  const { t } = useTranslation();
  const v = useViewText();
  const router = useRouter();
  const { data: characters, isPending } = useQuery(myCharactersQuery);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const readyMade = useQuery(readyMadeQuery).data;
  const rooms = useQuery(roomsQuery).data;

  async function run(method: string, path: string, body?: unknown) {
    setBusy(true);
    setError(undefined);
    const result = await api<{ id: string }>(method, path, body);
    setBusy(false);
    if (!result.ok) {
      setError(errorText(t, result));
      return undefined;
    }
    await queryClient.invalidateQueries({ queryKey: ["characters"] });
    return result;
  }

  async function create() {
    const result = await run("POST", "/api/characters", {});
    if (result?.data) {
      router.history.push(`/characters/${result.data.id}/edit`);
    }
  }

  async function copy(classId: string) {
    const result = await run(
      "POST",
      `/api/characters/pregenerated/${classId}`,
      {},
    );
    if (result?.data) router.history.push(`/characters/${result.data.id}`);
  }

  const remove = (c: CharacterItem) => {
    const name = c.name || t("characters.untitled");
    if (window.confirm(t("characters.confirmDelete", { name }))) {
      void run("DELETE", `/api/characters/${c.id}`);
    }
  };

  return (
    <main
      id="main"
      className="mx-auto flex max-w-5xl flex-col gap-5 p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("characters.title")}</h1>
        <Button
          className="min-h-11"
          disabled={busy}
          onClick={() => void create()}
        >
          <Plus aria-hidden="true" className="size-4" />
          {t("characters.new")}
        </Button>
      </div>
      <FormError message={error} />
      {isPending && <p role="status">{t("common.loading")}</p>}
      {characters?.length === 0 && <p>{t("characters.empty")}</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {characters?.map((c) => {
          const name = c.name || t("characters.untitled");
          const room = rooms?.find((r) => r.id === c.roomId)?.name;
          const draft = c.status === "draft";
          return (
            <li
              key={c.id}
              className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary text-3xl"
                >
                  {portraitIcons[c.portrait]}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold">{name}</h2>
                  <p className="truncate text-sm text-muted-foreground">
                    {[c.speciesName, c.className].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="flex items-center gap-1 font-medium">
                  {draft ? (
                    <Pencil aria-hidden="true" className="size-4" />
                  ) : (
                    <CircleCheck
                      aria-hidden="true"
                      className="size-4 text-success"
                    />
                  )}
                  {draft ? t("characters.draft") : v("finished")}
                </span>
                <span className="text-muted-foreground">
                  {room ? v("inRoom", { name: room }) : v("noRoom")}
                </span>
              </p>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button asChild className="min-h-11">
                  {draft ? (
                    <Link to="/characters/$id/edit" params={{ id: c.id }}>
                      {t("characters.continue")}
                    </Link>
                  ) : (
                    <Link to="/characters/$id" params={{ id: c.id }}>
                      {t("characters.open")}
                    </Link>
                  )}
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() =>
                    void run("POST", `/api/characters/${c.id}/duplicate`)
                  }
                >
                  {t("characters.duplicate")}
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => remove(c)}
                >
                  {t("characters.delete")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <details className="rounded-xl bg-card">
        <summary className="min-h-11 cursor-pointer px-4 py-2 text-lg font-semibold">
          <h2 className="inline">{t("characters.ready.title")}</h2>
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-sm">{t("characters.ready.help")}</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {readyMade?.map((r) => (
              <li
                key={r.classId}
                className="flex min-w-0 flex-col items-start gap-2 rounded-lg bg-secondary p-3"
              >
                <p className="font-semibold">
                  <span aria-hidden="true">{portraitIcons[r.portrait]} </span>
                  {r.name} · {r.speciesName} · {r.className}
                </p>
                <p className="text-sm">
                  {t(`characters.ready.how.${r.classId as "bard"}`)}
                </p>
                <Button
                  variant="default"
                  className="mt-auto min-h-11"
                  disabled={busy}
                  onClick={() => void copy(r.classId)}
                >
                  {t("characters.ready.choose", { name: r.name })}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </main>
  );
}
