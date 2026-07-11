import i18next, { type i18n } from "i18next";
import fr from "./locales/fr/common.json";

export const resources = {
  fr: { common: fr },
} as const;

/**
 * Crée une instance i18next prête à l'emploi (FR seul en V1).
 * Chaque app (mobile, web) crée la sienne et peut y brancher ses plugins.
 */
export function createI18n(): i18n {
  const instance = i18next.createInstance();
  void instance.init({
    lng: "fr",
    fallbackLng: "fr",
    defaultNS: "common",
    resources,
    interpolation: { escapeValue: false },
  });
  return instance;
}
