/**
 * Fonctions destinées à devenir premium en V1.1 (freemium).
 * En V1, tout est accordé — mais chaque point d'usage passe par ce module
 * pour qu'aucune refonte ne soit nécessaire à l'activation du paywall.
 */
export type PremiumFeature =
  | "offline_unlimited"
  | "multi_day_planning"
  | "live_tracking"
  | "ign_maps"
  | "weather_windows";

export interface Entitlements {
  features: ReadonlySet<PremiumFeature>;
}

export const ALL_FEATURES: readonly PremiumFeature[] = [
  "offline_unlimited",
  "multi_day_planning",
  "live_tracking",
  "ign_maps",
  "weather_windows",
];

/** V1 : tout le monde a tout. La V1.1 lira les droits depuis l'API. */
export function defaultEntitlements(): Entitlements {
  return { features: new Set(ALL_FEATURES) };
}

export function hasFeature(e: Entitlements, f: PremiumFeature): boolean {
  return e.features.has(f);
}
