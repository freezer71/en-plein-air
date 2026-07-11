import { createI18n } from '@epa/i18n';

/** Instance i18n unique de l'app (FR en V1). */
export const i18n = createI18n();

export function t(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, options);
}
