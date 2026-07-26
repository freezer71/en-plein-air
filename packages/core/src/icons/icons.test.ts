import { describe, expect, it } from "vitest";
import { ICON_VIEWBOX, UI_ICONS, iconSvgMarkup, type UiIconName } from "./index";

describe("UI_ICONS", () => {
  it("viewBox commun 24×24", () => {
    expect(ICON_VIEWBOX).toBe("0 0 24 24");
  });

  it("chaque icône a au moins un path, ouvert par un moveto", () => {
    const names = Object.keys(UI_ICONS) as UiIconName[];
    expect(names.length).toBeGreaterThanOrEqual(50);
    for (const name of names) {
      const def = UI_ICONS[name];
      expect(def.paths.length, name).toBeGreaterThan(0);
      for (const p of def.paths) {
        expect(p.d.trim().length, name).toBeGreaterThan(0);
        expect(p.d.trim().startsWith("M"), name).toBe(true);
      }
    }
  });

  it("aucune coordonnée hors du cadre 0–24", () => {
    for (const [name, def] of Object.entries(UI_ICONS)) {
      for (const p of def.paths) {
        // Les nombres d'un path incluent aussi les rayons d'arcs et les flags,
        // tous compris dans 0–24 pour ce registre : un dépassement signale un
        // tracé qui déborde du viewBox.
        for (const n of p.d.match(/-?\d+(\.\d+)?/g) ?? []) {
          expect(Math.abs(Number(n)), `${name} · ${p.d}`).toBeLessThanOrEqual(24);
        }
      }
    }
  });
});

describe("iconSvgMarkup", () => {
  it("sérialise un SVG autonome pour les marqueurs de carte", () => {
    const svg = iconSvgMarkup("tente", { size: 16, color: "#fff" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="16"');
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="#fff"');
    expect(svg.endsWith("</svg>")).toBe(true);
    // Autant de <path> que de tracés dans le registre.
    expect(svg.match(/<path /g)).toHaveLength(UI_ICONS.tente.paths.length);
  });

  it("rend les tracés pleins en fill et non en stroke", () => {
    const svg = iconSvgMarkup("navigation", { color: "#123456" });
    expect(svg).toContain('fill="#123456"');
    expect(svg).toContain('stroke="none"');
  });
});
