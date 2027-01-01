import type { CharacterData, Issue } from "@role-manager/system-dnd5e";
import {
  changeRoot,
  setChoice,
  type Root,
} from "@role-manager/system-dnd5e/changes";
import { Button } from "@role-manager/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Check, Circle } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useViewText } from "../../i18n/charactersView";
import { Field, inputClass } from "../../components/Field";
import { queryClient } from "../../lib/queryClient";
import { AbilitiesStep } from "./AbilitiesStep";
import {
  assistantQuery,
  characterQuery,
  portraitIcons,
  type FullCharacter,
  type Portrait,
} from "./api";
import { ChoiceField } from "./ChoiceField";
import { useNames, type Step } from "./labels";
import { useDraft } from "./useDraft";

const ROOTS = new Set(["classId", "backgroundId", "speciesId"]);

export function WizardPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const result = useQuery({
    ...characterQuery(id),
    // Coming back, or from another device, starts from what the server has.
    staleTime: 0,
    refetchOnMount: "always",
  });
  const character = result.data?.data;

  if (result.isPending || !result.isFetchedAfterMount) {
    return (
      <main id="main" className="mx-auto max-w-xl p-4 sm:p-6">
        <p role="status">{t("common.loading")}</p>
      </main>
    );
  }
  if (character?.access !== "full" || character.status !== "draft") {
    return (
      <main
        id="main"
        className="mx-auto flex max-w-xl flex-col gap-3 p-4 sm:p-6"
      >
        <p role="alert">{t("common.notFound")}</p>
        <Link to="/characters" className="underline">
          {t("common.back")}
        </Link>
      </main>
    );
  }
  return <Wizard key={id} initial={character} />;
}

/** Value of a choice by its path, always as a list. */
function valueOf(data: CharacterData, path: string): string[] {
  let node: unknown = data.choices;
  for (const key of path.split(".")) {
    node = (node as Record<string, unknown> | undefined)?.[key];
  }
  if (Array.isArray(node)) return node as string[];
  return typeof node === "string" ? [node] : [];
}

function Wizard({ initial }: { initial: FullCharacter }) {
  const { t } = useTranslation();
  const v = useViewText();
  const router = useRouter();
  const names = useNames();
  const { data, revision, status, reloaded, update, action, retry } =
    useDraft(initial);
  const view = useQuery({
    ...assistantQuery(initial.id, revision),
    placeholderData: keepPreviousData,
  }).data;
  const heading = useRef<HTMLHeadingElement>(null);

  const steps = view?.steps.filter((s) => s.visible) ?? [];
  const index = Math.max(
    0,
    steps.findIndex((s) => s.id === data.step),
  );
  const step = steps[index];
  const stepId = step?.id;

  // Moving to another step puts the reader at its heading.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }, [stepId]);

  if (!view || !step) {
    return (
      <main id="main" className="mx-auto max-w-xl p-4 sm:p-6">
        <p role="status">{t("common.loading")}</p>
      </main>
    );
  }

  const go = (next: Step) => {
    moved.current = true;
    update((d) => ({ ...d, step: next }));
  };

  const choose = (path: string, multiple: boolean, chosen: string[]) => {
    const value = multiple ? chosen : (chosen[0] ?? "");
    if (ROOTS.has(path) && typeof value === "string") {
      const { choices, lost } = changeRoot(data.choices, path as Root, value);
      const list = lost.map(names.field).join(", ");
      if (
        lost.length > 0 &&
        !window.confirm(t("characters.wizard.lost", { list }))
      ) {
        return;
      }
      update((d) => ({ ...d, choices }));
      return;
    }
    update((d) => ({ ...d, choices: setChoice(d.choices, path, value) }));
  };

  const finish = async () => {
    if (!(await action("finish"))) return;
    await queryClient.invalidateQueries({ queryKey: ["characters"] });
    router.history.push(`/characters/${initial.id}`);
  };

  const issues = view.steps.flatMap((s) => (s.visible ? s.issues : []));
  const message = (issue: Issue) =>
    t(`characters.issues.${issue.code as "missing"}`, {
      field: names.field(issue.field),
      expected: issue.expected,
      actual: issue.actual,
    });

  const quick = index === 0 && (
    <div className="flex flex-col gap-2 rounded-lg bg-secondary p-3">
      <h3 className="font-semibold">{t("characters.wizard.quickTitle")}</h3>
      <p className="text-sm text-muted-foreground">
        {t("characters.wizard.quickText")}
      </p>
      <Button
        variant="default"
        className="min-h-11"
        onClick={async () => {
          if (await action("recommend")) go("details");
        }}
      >
        {t("characters.wizard.quick")}
      </Button>
    </div>
  );

  return (
    <main
      id="main"
      className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6"
    >
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold sm:text-2xl">
            {t("characters.wizard.title")}
          </h1>
          <p role="status" className="text-sm text-muted-foreground">
            {status === "saving" && t("characters.wizard.saving")}
            {status === "saved" && t("characters.wizard.saved")}
          </p>
        </div>
        {status === "error" && (
          <div role="alert" className="flex items-center gap-2 text-danger">
            {t("characters.wizard.saveError")}
            <Button variant="outline" size="sm" onClick={() => void retry()}>
              {t("characters.wizard.retry")}
            </Button>
          </div>
        )}
        {reloaded && <p role="alert">{t("characters.wizard.reloaded")}</p>}
        <p className="text-sm font-medium sm:hidden">
          {v("progressNamed", {
            n: index + 1,
            total: steps.length,
            name: t(`characters.steps.${step.id}`),
          })}
        </p>
        <nav aria-label={t("characters.wizard.steps")}>
          <ol className="flex gap-1 sm:gap-3">
            {steps.map((s) => {
              const current = s.id === step.id;
              const complete = s.issues.length === 0;
              return (
                <li key={s.id} className="min-w-0 flex-1">
                  <button
                    type="button"
                    aria-current={current ? "step" : undefined}
                    onClick={() => go(s.id)}
                    className="group flex min-h-11 w-full flex-col justify-center gap-1.5 rounded-md text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-start sm:py-1"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-full rounded-full ${current ? "bg-primary" : complete ? "bg-success" : "bg-border"}`}
                    />
                    <span
                      className={`sr-only items-center gap-1 sm:not-sr-only sm:flex ${current ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                    >
                      <span className="truncate">
                        {t(`characters.steps.${s.id}`)}
                      </span>
                      {complete ? (
                        <Check
                          aria-hidden="true"
                          className="size-4 shrink-0 text-success"
                        />
                      ) : (
                        <Circle
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                      )}
                    </span>
                    <span className="sr-only">
                      ,{" "}
                      {complete
                        ? t("characters.wizard.done")
                        : t("characters.wizard.pending")}
                      {current && `, ${v("current")}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-4 text-xl font-bold"
          >
            {t(`characters.steps.${step.id}`)}
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t(`characters.stepHelp.${step.id}`)}
          </p>
        </div>

        {step.id === "abilities" && (
          <AbilitiesStep
            abilities={data.choices.abilities}
            creation={view.creation}
            onChange={(abilities) =>
              update((d) => ({
                ...d,
                choices: { ...d.choices, abilities },
              }))
            }
            onRoll={() => void action("roll-abilities")}
          />
        )}

        {step.id === "details" && (
          <>
            <Field
              label={t("characters.details.name")}
              value={data.name}
              maxLength={60}
              autoComplete="off"
              onChange={(e) =>
                update((d) => ({ ...d, name: e.target.value }), true)
              }
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="font-medium">
                {t("characters.details.portrait")}
              </legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(portraitIcons) as Portrait[]).map((p) => (
                  <label
                    key={p}
                    className={`flex size-14 cursor-pointer items-center justify-center rounded-md border text-2xl has-focus-visible:ring-2 has-focus-visible:ring-ring ${data.portrait === p ? "border-primary bg-secondary" : "border-border"}`}
                  >
                    <input
                      type="radio"
                      name="portrait"
                      className="sr-only"
                      checked={data.portrait === p}
                      onChange={() => update((d) => ({ ...d, portrait: p }))}
                    />
                    <span aria-hidden="true">{portraitIcons[p]}</span>
                    <span className="sr-only">
                      {t(`characters.portraits.${p}`)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {view.fields
          .filter((f) => f.step === step.id)
          .map((f) => (
            <ChoiceField
              key={f.id}
              field={f}
              value={valueOf(data, f.id)}
              onChange={(next) => choose(f.id, f.multiple, next)}
              aside={f.id === "classId" ? quick : undefined}
            />
          ))}

        {step.id === "details" && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="notes" className="text-sm font-medium">
                {t("characters.details.notes")}
              </label>
              <textarea
                id="notes"
                className={`${inputClass} h-28 py-2`}
                maxLength={2000}
                value={data.notes}
                onChange={(e) =>
                  update((d) => ({ ...d, notes: e.target.value }), true)
                }
              />
              <p className="text-sm text-muted-foreground">
                {t("characters.details.notesHelp")}
              </p>
            </div>
            {issues.length > 0 && (
              <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                <h3 className="font-semibold">
                  {t("characters.wizard.missingTitle")}
                </h3>
                <ul className="flex flex-col gap-2">
                  {issues.map((issue, i) => (
                    <li key={i} className="flex flex-col items-start gap-1">
                      <span>{message(issue)}</span>
                      {issue.step !== "details" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => go(issue.step)}
                        >
                          {t("characters.wizard.goTo", {
                            step: t(`characters.steps.${issue.step}`),
                          })}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              {t("characters.wizard.finishHelp")}
            </p>
            <Button
              className="min-h-11"
              disabled={issues.length > 0 || status !== "saved"}
              onClick={() => void finish()}
            >
              {t("characters.wizard.finish")}
            </Button>
          </>
        )}
      </section>

      <div className="flex justify-between gap-3">
        <Button
          variant="outline"
          className="min-h-11"
          disabled={index === 0}
          onClick={() => go(steps[index - 1]!.id)}
        >
          {t("characters.wizard.previous")}
        </Button>
        {index < steps.length - 1 && (
          <Button className="min-h-11" onClick={() => go(steps[index + 1]!.id)}>
            {t("characters.wizard.next")}
          </Button>
        )}
      </div>
    </main>
  );
}
