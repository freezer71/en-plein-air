import { describe, expect, it } from "vitest";
import { createClient } from "./index";

/**
 * Test de fumée du contrat client ↔ API : il utilise le client typé généré
 * (le même code que l'app mobile) contre une API réelle.
 * Lancé uniquement si API_SMOKE_URL est définie :
 *   API_SMOKE_URL=http://localhost:8781/v1 pnpm --filter @epa/api-client test
 */
const url = process.env.API_SMOKE_URL;

describe.skipIf(!url)("contrat client ↔ API (auth)", () => {
  it("register → me → refresh → détection de réutilisation → login", async () => {
    const api = createClient(url!);
    const email = `smoke-${Date.now()}@example.org`;
    const password = "un mot de passe solide";

    // Inscription.
    const reg = await api.POST("/auth/register", {
      body: { email, password, displayName: "Smoke" },
    });
    expect(reg.response.status).toBe(201);
    expect(reg.data?.accessToken).toBeTruthy();

    // Profil avec le Bearer.
    const me = await api.GET("/me", {
      headers: { Authorization: `Bearer ${reg.data!.accessToken}` },
    });
    expect(me.data?.email).toBe(email);
    expect(me.data?.displayName).toBe("Smoke");

    // Rotation du refresh token.
    const refreshed = await api.POST("/auth/refresh", {
      body: { refreshToken: reg.data!.refreshToken },
    });
    expect(refreshed.response.status).toBe(200);
    expect(refreshed.data?.refreshToken).not.toBe(reg.data!.refreshToken);

    // Réutilisation de l'ancien token → rejeté.
    const reuse = await api.POST("/auth/refresh", {
      body: { refreshToken: reg.data!.refreshToken },
    });
    expect(reuse.response.status).toBe(401);

    // Login classique.
    const login = await api.POST("/auth/login", { body: { email, password } });
    expect(login.response.status).toBe(200);

    // Mauvais mot de passe → 401 sans fuite d'information.
    const bad = await api.POST("/auth/login", {
      body: { email, password: "mauvais mot de passe" },
    });
    expect(bad.response.status).toBe(401);
    expect(bad.error?.code).toBe("invalid_credentials");
  });
});
