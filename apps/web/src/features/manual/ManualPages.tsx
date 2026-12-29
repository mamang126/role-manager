import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import {
  allEntriesQuery,
  categoriesQuery,
  entriesQuery,
  entryQuery,
  guideQuery,
  isManualType,
  searchQuery,
  TYPE_ORDER,
  type EntrySummary,
  type ManualType,
} from "./api";
import { EntryView } from "./EntryView";
import { EntryLink } from "./RichText";
import { parseGuideLinks } from "./guide";
import { SearchBox } from "./SearchBox";
import { TermPanelProvider } from "./TermPanel";

const cardClass =
  "flex min-h-14 flex-col justify-center rounded-md border border-border p-3 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Frame of every manual page: the search box at the top, always within reach. */
export function ManualLayout({ q }: { q?: string }) {
  return (
    <main
      id="main"
      className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6"
    >
      <TermPanelProvider>
        <SearchBox key={q ?? ""} initial={q} />
        <Outlet />
      </TermPanelProvider>
    </main>
  );
}

function Status({ pending, failed }: { pending: boolean; failed: boolean }) {
  const { t } = useTranslation();
  if (pending) return <p role="status">{t("manual.loading")}</p>;
  if (failed) return <p role="alert">{t("manual.error")}</p>;
  return null;
}

export function ManualHome() {
  const { t } = useTranslation();
  const { data, isPending } = useQuery(categoriesQuery);
  const categories = data?.data;
  return (
    <>
      <header>
        <h1 className="text-2xl font-bold">{t("manual.title")}</h1>
        <p className="text-muted-foreground">{t("manual.intro")}</p>
      </header>
      <Link to="/manual/guia" className={`${cardClass} border-primary`}>
        <span className="text-lg font-semibold">{t("manual.guide.title")}</span>
        <span className="text-sm text-muted-foreground">
          {t("manual.guide.summary")}
        </span>
      </Link>
      <Status pending={isPending} failed={!isPending && !categories} />
      {categories && (
        <section aria-labelledby="categories-heading">
          <h2 id="categories-heading" className="mb-2 text-xl font-semibold">
            {t("manual.categories")}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {TYPE_ORDER.map((type) => {
              const count = categories.types.find(
                (c) => c.type === type,
              )?.count;
              return (
                count !== undefined && (
                  <li key={type}>
                    <Link
                      to="/manual/$type"
                      params={{ type }}
                      search={NO_FILTERS}
                      className={cardClass}
                    >
                      <span className="text-lg font-semibold">
                        {t(`manual.types.${type}`)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {t("manual.count", { count })}
                      </span>
                    </Link>
                  </li>
                )
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

export interface ListSearch {
  level: number | undefined;
  class: string | undefined;
  category: string | undefined;
  kind: string | undefined;
}

/** A list with no filter applied: the router wants every search key spelled out. */
export const NO_FILTERS: ListSearch = {
  level: undefined,
  class: undefined,
  category: undefined,
  kind: undefined,
};

function Select({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  options: { value: string; label: string }[];
  allLabel: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <select
        className={inputClass}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ResultList({ items }: { items: EntrySummary[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return <p>{t("manual.noResults")}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={`${item.type}/${item.id}`}>
          <Link
            to="/manual/$type/$id"
            params={{ type: item.type, id: item.id }}
            className={cardClass}
          >
            <span className="font-semibold">{item.name}</span>
            <span className="text-sm text-muted-foreground">
              {meta(item, t)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function meta(
  item: EntrySummary,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  const parts = [t(`manual.typeSingular.${item.type}`)];
  if (item.type === "spell" && item.level !== undefined) {
    parts.push(
      item.level === 0
        ? t("manual.filterLevelCantrip")
        : `${t("manual.filterLevel")} ${item.level}`,
    );
  }
  if (item.type === "equipment" && item.kind) {
    parts.push(t(`manual.equipmentKinds.${item.kind as "weapon"}`));
  }
  return parts.join(" · ");
}

export function ManualList({
  type,
  search,
  onFilter,
}: {
  type: string;
  search: ListSearch;
  onFilter: (next: ListSearch) => void;
}) {
  const { t } = useTranslation();
  const known = isManualType(type);
  const list = useQuery({ ...entriesQuery({ type }), enabled: known });
  const classes = useQuery(allEntriesQuery).data?.data?.filter(
    (s) => s.type === "class",
  );
  if (!known) return <p role="alert">{t("manual.notFound")}</p>;

  const all = list.data?.data ?? [];
  let items = all.filter(
    (s) =>
      (search.level === undefined || s.level === search.level) &&
      (search.class === undefined || s.classes?.includes(search.class)) &&
      (search.category === undefined || s.category === search.category) &&
      (search.kind === undefined || s.kind === search.kind),
  );
  if (type === "spell") {
    items = [...items].sort(
      (a, b) =>
        (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name, "es"),
    );
  }

  const set = (patch: Partial<ListSearch>) => onFilter({ ...search, ...patch });
  const categories = [
    ...new Set(all.map((s) => s.category).filter(Boolean)),
  ] as string[];
  const kinds = [
    ...new Set(all.map((s) => s.kind).filter(Boolean)),
  ] as string[];

  return (
    <>
      <nav aria-label={t("manual.title")}>
        <Link to="/manual" className="text-sm underline">
          {t("manual.back")}
        </Link>
      </nav>
      <h1 className="text-2xl font-bold">
        {t(`manual.types.${type as ManualType}`)}
      </h1>
      <Status
        pending={list.isPending}
        failed={!list.isPending && !list.data?.data}
      />
      <form
        aria-label={t("manual.filters")}
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(event) => event.preventDefault()}
      >
        {type === "spell" && (
          <>
            <Select
              label={t("manual.filterLevel")}
              value={search.level?.toString()}
              onChange={(v) =>
                set({ level: v === undefined ? undefined : Number(v) })
              }
              allLabel={t("manual.all")}
              options={[0, 1].map((n) => ({
                value: String(n),
                label: n === 0 ? t("manual.filterLevelCantrip") : String(n),
              }))}
            />
            <Select
              label={t("manual.filterClass")}
              value={search.class}
              onChange={(v) => set({ class: v })}
              allLabel={t("manual.allFemale")}
              options={(classes ?? []).map((c) => ({
                value: c.id,
                label: c.name,
              }))}
            />
          </>
        )}
        {(type === "rule" || type === "feat") && categories.length > 1 && (
          <Select
            label={
              type === "rule"
                ? t("manual.filterChapter")
                : t("manual.filterCategory")
            }
            value={search.category}
            onChange={(v) => set({ category: v })}
            allLabel={t("manual.allFemale")}
            options={categories.map((c) => ({
              value: c,
              label:
                type === "rule"
                  ? t(`manual.ruleCategories.${c as "conjuros"}`)
                  : t(`manual.featCategories.${c as "origin"}`),
            }))}
          />
        )}
        {type === "equipment" && kinds.length > 1 && (
          <Select
            label={t("manual.filterKind")}
            value={search.kind}
            onChange={(v) => set({ kind: v })}
            allLabel={t("manual.all")}
            options={kinds.map((k) => ({
              value: k,
              label: t(`manual.equipmentKinds.${k as "weapon"}`),
            }))}
          />
        )}
      </form>
      {list.data?.data && <ResultList items={items} />}
    </>
  );
}

export function ManualEntryPage({ type, id }: { type: string; id: string }) {
  const { t } = useTranslation();
  const known = isManualType(type);
  const { data, isPending } = useQuery({
    ...entryQuery(type, id),
    enabled: known,
  });
  const entry = data?.data;
  return (
    <>
      <nav
        aria-label={t("manual.title")}
        className="flex flex-wrap gap-4 text-sm"
      >
        <Link to="/manual" className="underline">
          {t("manual.back")}
        </Link>
        {known && (
          <Link
            to="/manual/$type"
            params={{ type }}
            search={NO_FILTERS}
            className="underline"
          >
            {t("manual.backToList", { name: t(`manual.types.${type}`) })}
          </Link>
        )}
      </nav>
      {known && <Status pending={isPending} failed={false} />}
      {(!known || (!isPending && !entry)) && (
        <p role="alert">{t("manual.notFound")}</p>
      )}
      {entry && (
        <article className="flex flex-col gap-4">
          <header>
            <p className="text-sm text-muted-foreground">
              {t(`manual.typeSingular.${entry.type}`)}
            </p>
            <h1 className="text-2xl font-bold">{entry.name.es}</h1>
            <p className="text-sm text-muted-foreground">
              {t("manual.page", { page: entry.page })}
            </p>
          </header>
          <EntryView entry={entry} />
        </article>
      )}
    </>
  );
}

export function ManualSearchPage({ q }: { q: string }) {
  const { t } = useTranslation();
  const { data, isPending, isFetching } = useQuery(searchQuery(q));
  const results = data?.data;
  return (
    <>
      <h1 className="text-2xl font-bold">
        {q.trim() === "" ? t("manual.title") : t("manual.searchResults", { q })}
      </h1>
      {q.trim() === "" && <p>{t("manual.searchHint")}</p>}
      {q.trim() !== "" && (
        <Status
          pending={isPending && isFetching}
          failed={!isPending && !results}
        />
      )}
      {results && results.length === 0 && (
        <p role="status">{t("manual.searchEmpty", { q })}</p>
      )}
      {results && results.length > 0 && <ResultList items={results} />}
    </>
  );
}

export function ManualGuidePage() {
  const { t } = useTranslation();
  const { data, isPending } = useQuery(guideQuery);
  const guide = data?.data;
  return (
    <>
      <nav aria-label={t("manual.title")} className="text-sm">
        <Link to="/manual" className="underline">
          {t("manual.back")}
        </Link>
      </nav>
      <Status pending={isPending} failed={!isPending && !guide} />
      {guide && (
        <article className="flex flex-col gap-4">
          <header>
            <h1 className="text-2xl font-bold">{guide.title}</h1>
            <p className="text-muted-foreground">{guide.intro}</p>
          </header>
          {guide.sections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={`guide-${section.id}`}
              className="flex flex-col gap-2"
            >
              <h2 id={`guide-${section.id}`} className="text-xl font-semibold">
                {section.title}
              </h2>
              {section.paragraphs.map((paragraph, i) => (
                <p key={i}>
                  {parseGuideLinks(paragraph).map((part, j) =>
                    part.type && part.id ? (
                      <EntryLink key={j} type={part.type} id={part.id}>
                        {part.text}
                      </EntryLink>
                    ) : (
                      <span key={j}>{part.text}</span>
                    ),
                  )}
                </p>
              ))}
            </section>
          ))}
        </article>
      )}
    </>
  );
}
