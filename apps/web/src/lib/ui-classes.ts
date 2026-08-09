/**
 * Classes de base partagées entre les pages : elles étaient recopiées à
 * l'identique dans plusieurs écrans (champ de saisie, encart, bouton primaire),
 * au risque de diverger. Ce sont de simples chaînes Tailwind, donc utilisables
 * depuis un Server Component comme depuis un Client Component.
 */

/**
 * Champ de saisie standard (input, textarea, select).
 * Le fond est « creusé » (paper-sunken) et non « surélevé » : posé sur une carte
 * en paper-raised, un champ en paper-raised se confondait avec elle, et en thème
 * sombre le trait de contour (translucide) ne le rattrapait pas. L'anneau de
 * focus double la bordure blaze, invisible à elle seule sur fond sombre.
 */
export const INPUT_CLASS =
  "w-full rounded-xl border border-contour bg-paper-sunken px-4 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-soft focus:border-blaze focus:ring-2 focus:ring-blaze/30 disabled:opacity-60";

/** Encart / carte. */
export const CARD_CLASS = "rounded-2xl border border-contour bg-paper-raised p-6";

/** Liste verticale à séparateurs. */
export const LIST_CLASS =
  "divide-y divide-contour rounded-2xl border border-contour bg-paper-raised";

/**
 * Action principale. Désactivée, elle passe sur la teinte sourde de la marque
 * plutôt que sur un aplat blaze à 50 % d'opacité, qui rendait le libellé
 * illisible (~2,3:1) — et sur blaze-soft plutôt que sur le fond des champs,
 * pour rester un bouton à l'œil.
 */
export const BUTTON_PRIMARY_CLASS =
  "rounded-full bg-blaze px-6 py-2.5 font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-blaze-soft disabled:text-ink-soft";

/** Action destructrice, en retrait tant qu'elle n'est pas survolée. */
export const BUTTON_DANGER_CLASS =
  "rounded-full border border-blaze px-6 py-2.5 font-semibold text-blaze transition-colors hover:bg-blaze hover:text-white disabled:opacity-50";

/** Action secondaire, sans bordure. */
export const BUTTON_GHOST_CLASS =
  "rounded-full px-5 py-2.5 font-semibold text-ink-soft transition-colors hover:text-ink disabled:opacity-50";

/** Petite action inline dans une liste. */
export const BUTTON_SMALL_CLASS =
  "rounded-full border border-contour px-3 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-ink-faint hover:text-ink disabled:opacity-50";
