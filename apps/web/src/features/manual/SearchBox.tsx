import { Button } from "@role-manager/ui";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";

/** Search form of the manual. It sits on every manual page, so a search is one step away. */
export function SearchBox({ initial = "" }: { initial?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const id = useId();
  const [value, setValue] = useState(initial);

  return (
    <form
      role="search"
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const q = value.trim();
        if (q !== "") void navigate({ to: "/manual/buscar", search: { q } });
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        {t("manual.searchLabel")}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("manual.searchPlaceholder")}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={200}
          className={inputClass}
        />
        <Button type="submit">{t("manual.searchButton")}</Button>
      </div>
    </form>
  );
}
