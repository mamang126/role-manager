import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { es } from "./es";
import type { labEs } from "./lab";

export const defaultNS = "translation";
export const resources = { es: { translation: es } } as const;

// Typed resources: `t("status.api")` is checked against es.ts; `lab.*` keys come from lab.ts.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: { translation: typeof es & { lab: typeof labEs } };
  }
}

await i18next.use(initReactI18next).init({
  lng: "es",
  fallbackLng: "es",
  defaultNS,
  resources,
  interpolation: { escapeValue: false },
});

// Lab texts (F0-8) exist only in development. In the production build this branch is
// constant-false, so Vite drops the import and the strings never reach the bundle.
if (import.meta.env.DEV) {
  const { labEs: lab } = await import("./lab");
  i18next.addResourceBundle("es", defaultNS, { lab }, true, true);
}

export default i18next;
