import { describe, expect, it } from "vitest";
import { isThemePreference, nextThemePreference, resolveTheme } from "./index";

describe("resolveTheme", () => {
  it("applique directement une préférence explicite, quel que soit le système", () => {
    expect(resolveTheme("light", "dark")).toBe("light");
    expect(resolveTheme("light", "light")).toBe("light");
    expect(resolveTheme("light", null)).toBe("light");
    expect(resolveTheme("light", undefined)).toBe("light");
    expect(resolveTheme("dark", "light")).toBe("dark");
    expect(resolveTheme("dark", "dark")).toBe("dark");
    expect(resolveTheme("dark", null)).toBe("dark");
    expect(resolveTheme("dark", undefined)).toBe("dark");
  });

  it("en mode système, suit le thème de l'OS", () => {
    expect(resolveTheme("system", "light")).toBe("light");
    expect(resolveTheme("system", "dark")).toBe("dark");
  });

  it("en mode système, replie sur « light » quand l'OS est indéterminé", () => {
    expect(resolveTheme("system", null)).toBe("light");
    expect(resolveTheme("system", undefined)).toBe("light");
  });
});

describe("isThemePreference", () => {
  it("accepte les trois préférences valides", () => {
    expect(isThemePreference("light")).toBe(true);
    expect(isThemePreference("dark")).toBe(true);
    expect(isThemePreference("system")).toBe(true);
  });

  it("rejette toute autre valeur", () => {
    expect(isThemePreference("auto")).toBe(false);
    expect(isThemePreference("")).toBe(false);
    expect(isThemePreference(null)).toBe(false);
    expect(isThemePreference(42)).toBe(false);
  });
});

describe("nextThemePreference", () => {
  it("cycle clair → sombre → système → clair", () => {
    expect(nextThemePreference("light")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("system");
    expect(nextThemePreference("system")).toBe("light");
  });
});
