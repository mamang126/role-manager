import { useTranslation } from "react-i18next";
// The texts are the files saved from the PDF in F2-2, included as they are (MA-5).
import attribution from "../../../../../packages/system-dnd5e/source/attribution.es.txt?raw";
import legalNotice from "../../../../../packages/system-dnd5e/source/legal-notice.es.txt?raw";

/** «Licencias»: open without signing in. The attribution is the literal text of the PDF. */
export function LegalPage() {
  const { t } = useTranslation();
  return (
    <main
      id="main"
      className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{t("legal.title")}</h1>
      <section
        aria-labelledby="attribution-heading"
        className="flex flex-col gap-2"
      >
        <h2 id="attribution-heading" className="text-xl font-semibold">
          {t("legal.attribution")}
        </h2>
        <blockquote
          data-testid="attribution"
          className="border-l-4 border-border pl-4"
        >
          {attribution.trim()}
        </blockquote>
        <p>{t("legal.adapted")}</p>
      </section>
      <section aria-labelledby="notice-heading" className="flex flex-col gap-2">
        <h2 id="notice-heading" className="text-xl font-semibold">
          {t("legal.notice")}
        </h2>
        <div data-testid="legal-notice" className="flex flex-col gap-2">
          {legalNotice
            .trim()
            .split("\n")
            .map((line, i) => (
              <p key={i}>{line}</p>
            ))}
        </div>
      </section>
      <section aria-labelledby="code-heading" className="flex flex-col gap-2">
        <h2 id="code-heading" className="text-xl font-semibold">
          {t("legal.code")}
        </h2>
        <p>{t("legal.codeText")}</p>
        <p>{t("legal.thirdParty")}</p>
      </section>
    </main>
  );
}
