/**
 * Classes de base partagées entre les pages : elles étaient recopiées à
 * l'identique dans plusieurs écrans (champ de saisie, encart, bouton primaire),
 * au risque de diverger. Ce sont de simples chaînes Tailwind, donc utilisables
 * depuis un Server Component comme depuis un Client Component.
 */

/** Champ de saisie standard (input, textarea, select). */
export const INPUT_CLASS =
  "w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze disabled:opacity-60";

/** Encart / carte. */
export const CARD_CLASS = "rounded-2xl border border-contour bg-paper-raised p-6";

/** Liste verticale à séparateurs. */
export const LIST_CLASS =
  "divide-y divide-contour rounded-2xl border border-contour bg-paper-raised";

/** Action principale. */
export const BUTTON_PRIMARY_CLASS =
  "rounded-full bg-blaze px-6 py-2.5 font-semibold text-white transition-opacity disabled:opacity-50";

/** Action destructrice, en retrait tant qu'elle n'est pas survolée. */
export const BUTTON_DANGER_CLASS =
  "rounded-full border border-blaze px-6 py-2.5 font-semibold text-blaze transition-colors hover:bg-blaze hover:text-white disabled:opacity-50";

/** Action secondaire, sans bordure. */
export const BUTTON_GHOST_CLASS =
  "rounded-full px-5 py-2.5 font-semibold text-ink-soft transition-colors hover:text-ink disabled:opacity-50";

/** Petite action inline dans une liste. */
export const BUTTON_SMALL_CLASS =
  "rounded-full border border-contour px-3 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-ink-faint hover:text-ink disabled:opacity-50";
