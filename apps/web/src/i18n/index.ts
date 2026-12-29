import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { es } from "./es";

export const defaultNS = "translation";
export const resources = { es: { translation: es } } as const;

// Typed resources: `t("status.api")` is checked against es.ts.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)["es"];
  }
}

await i18next.use(initReactI18next).init({
  lng: "es",
  fallbackLng: "es",
  defaultNS,
  resources,
  interpolation: { escapeValue: false },
});

export default i18next;
