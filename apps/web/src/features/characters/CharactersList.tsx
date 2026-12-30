import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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

export function CharactersList() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: characters, isPending } = useQuery(myCharactersQuery);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const readyMade = useQuery(readyMadeQuery).data;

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
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("characters.title")}</h1>
        <Button disabled={busy} onClick={() => void create()}>
          {t("characters.new")}
        </Button>
      </div>
      <FormError message={error} />
      {isPending && <p role="status">{t("common.loading")}</p>}
      {characters?.length === 0 && <p>{t("characters.empty")}</p>}
      <ul className="flex flex-col gap-3">
        {characters?.map((c) => {
          const name = c.name || t("characters.untitled");
          return (
            <li
              key={c.id}
              className="flex flex-col gap-2 rounded-md border border-border p-4"
            >
              <p className="flex items-center gap-2">
                <span aria-hidden="true" className="text-2xl">
                  {portraitIcons[c.portrait]}
                </span>
                <span className="text-lg font-semibold">{name}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {[c.speciesName, c.className].filter(Boolean).join(" · ")}
                {c.status === "draft" && ` · ${t("characters.draft")}`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  {c.status === "draft" ? (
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
                  disabled={busy}
                  onClick={() =>
                    void run("POST", `/api/characters/${c.id}/duplicate`)
                  }
                >
                  {t("characters.duplicate")}
                </Button>
                <Button
                  variant="ghost"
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
      <details className="rounded-md border border-border">
        <summary className="min-h-11 cursor-pointer px-3 py-2 text-lg font-semibold">
          <h2 className="inline">{t("characters.ready.title")}</h2>
        </summary>
        <div className="flex flex-col gap-3 px-3 pb-3">
          <p className="text-sm">{t("characters.ready.help")}</p>
          <ul className="flex flex-col gap-3">
            {readyMade?.map((r) => (
              <li
                key={r.classId}
                className="flex flex-col items-start gap-2 border-t border-border pt-3"
              >
                <p className="font-semibold">
                  <span aria-hidden="true">{portraitIcons[r.portrait]} </span>
                  {r.name} · {r.speciesName} · {r.className}
                </p>
                <p className="text-sm">
                  {t(`characters.ready.how.${r.classId as "bard"}`)}
                </p>
                <Button
                  variant="outline"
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
