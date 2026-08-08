import createOpenApiClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type ApiClient = ReturnType<typeof createClient>;
export type Checkpoint = components["schemas"]["Checkpoint"];
export type CheckpointKind = components["schemas"]["CheckpointKind"];
export type BivouacSpot = components["schemas"]["BivouacSpot"];
export type TrailPoi = components["schemas"]["TrailPoi"];
export type Trip = components["schemas"]["Trip"];
export type Place = components["schemas"]["Place"];
export type TrailSummary = components["schemas"]["TrailSummary"];
export type TrailDetail = components["schemas"]["TrailDetail"];
export type UserTrailDetail = components["schemas"]["UserTrailDetail"];
export type ZoneStatut = components["schemas"]["ZoneStatut"];
export type ZoneBivouac = components["schemas"]["ZoneBivouac"];
export type TrailReglementation = components["schemas"]["TrailReglementation"];
export type AdminStats = components["schemas"]["AdminStats"];
export type AdminUser = components["schemas"]["AdminUser"];
export type AdminUserDetail = components["schemas"]["AdminUserDetail"];
export type AdminTrailSummary = components["schemas"]["AdminTrailSummary"];
export type TrailReport = components["schemas"]["TrailReport"];

/**
 * Client HTTP typé, généré depuis services/api/openapi.yaml
 * (`pnpm --filter @epa/api-client generate` après tout changement d'API).
 * Un `fetch` personnalisé peut être injecté (ex. refresh transparent sur 401).
 */
export function createClient(
  baseUrl: string,
  options?: { fetch?: typeof globalThis.fetch },
) {
  return createOpenApiClient<paths>({
    baseUrl,
    ...(options?.fetch ? { fetch: options.fetch } : {}),
  });
}
