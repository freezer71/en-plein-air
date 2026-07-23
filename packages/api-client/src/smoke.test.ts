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
  it("register → vérification requise → login bloqué → resend", async () => {
    const api = createClient(url!);
    const email = `smoke-${Date.now()}@example.org`;
    const password = "un mot de passe solide";

    // Inscription : plus aucun token, un code de vérification est envoyé.
    const reg = await api.POST("/auth/register", {
      body: { email, password, displayName: "Smoke" },
    });
    expect(reg.response.status).toBe(202);
    expect(reg.data?.verificationRequired).toBe(true);

    // Un code erroné est rejeté (le vrai code arrive par email, hors de portée
    // d'un test HTTP : la couverture complète du flux vérifié est côté Go).
    const wrong = await api.POST("/auth/verify-email", {
      body: { email, code: "000000" },
    });
    expect(wrong.response.status).toBe(400);
    expect(wrong.error?.code).toBe("invalid_code");

    // Connexion refusée tant que l'email n'est pas vérifié.
    const login = await api.POST("/auth/login", { body: { email, password } });
    expect(login.response.status).toBe(403);
    expect(login.error?.code).toBe("email_not_verified");

    // Renvoi de code : réponse neutre 204.
    const resend = await api.POST("/auth/resend-verification", {
      body: { email },
    });
    expect(resend.response.status).toBe(204);

    // Identifiants inconnus → 401 sans fuite d'information.
    const bad = await api.POST("/auth/login", {
      body: { email: `absent-${Date.now()}@example.org`, password },
    });
    expect(bad.response.status).toBe(401);
    expect(bad.error?.code).toBe("invalid_credentials");
  });
});
