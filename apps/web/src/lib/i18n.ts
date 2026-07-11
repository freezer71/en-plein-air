import { createI18n } from "@epa/i18n";

/**
 * Traductions partagées avec le mobile (FR seul en V1) — évite de dupliquer
 * les libellés de la checklist (26 items, sections, zones) côté web.
 * Utilisable en Server et Client Components (init synchrone, ressources locales).
 */
const i18n = createI18n();

export const t = i18n.t.bind(i18n);
