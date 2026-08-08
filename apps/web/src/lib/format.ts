/**
 * Formats d'affichage propres au web. La logique partageable avec le mobile
 * (distances, durées) vit dans @epa/core ; ici, seules les dates.
 */

/** Date courte française : « 8 août 2026 ». */
export function formatDateFr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Nombre avec séparateur de milliers français (espace insécable). */
export function formatNumberFr(value: number): string {
  return value.toLocaleString("fr-FR");
}
