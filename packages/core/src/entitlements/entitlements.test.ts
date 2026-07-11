import { describe, expect, it } from "vitest";
import { ALL_FEATURES, defaultEntitlements, hasFeature } from "./index";

describe("entitlements", () => {
  it("accorde toutes les fonctions premium en V1", () => {
    const e = defaultEntitlements();
    for (const f of ALL_FEATURES) {
      expect(hasFeature(e, f)).toBe(true);
    }
  });

  it("accorde ign_maps et weather_windows (flags vague 1)", () => {
    const e = defaultEntitlements();
    expect(hasFeature(e, "ign_maps")).toBe(true);
    expect(hasFeature(e, "weather_windows")).toBe(true);
  });
});
