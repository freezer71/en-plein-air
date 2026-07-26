import { describe, expect, it } from "vitest";
import { ICON_VIEWBOX } from "../icons/index";
import { CHECKLIST_ICONS } from "./icons";
import { PACK_DIAGRAM, ZONE_ORDER } from "./pack-diagram";

describe("CHECKLIST_ICONS", () => {
  it("viewBox commun 24×24", () => {
    expect(ICON_VIEWBOX).toBe("0 0 24 24");
  });

  it("chaque pictogramme a au moins un path non vide", () => {
    const names = Object.keys(CHECKLIST_ICONS);
    expect(names.length).toBeGreaterThanOrEqual(26);
    for (const [name, def] of Object.entries(CHECKLIST_ICONS)) {
      expect(def.paths.length, name).toBeGreaterThan(0);
      for (const p of def.paths) {
        expect(p.d.trim().length, name).toBeGreaterThan(0);
      }
    }
  });
});

describe("PACK_DIAGRAM", () => {
  it("couvre exactement les 7 zones de rangement, dans l'ordre pédagogique", () => {
    expect(new Set(PACK_DIAGRAM.zones.map((z) => z.zone))).toEqual(new Set(ZONE_ORDER));
    expect(ZONE_ORDER).toHaveLength(7);
  });

  it("contour et zones dessinés, étiquettes dans le cadre", () => {
    expect(PACK_DIAGRAM.outlinePath.trim().length).toBeGreaterThan(0);
    const [, , width, height] = PACK_DIAGRAM.viewBox.split(" ").map(Number);
    for (const zone of PACK_DIAGRAM.zones) {
      expect(zone.path.trim().length, zone.zone).toBeGreaterThan(0);
      expect(zone.label.x).toBeGreaterThan(0);
      expect(zone.label.x).toBeLessThan(width!);
      expect(zone.label.y).toBeGreaterThan(0);
      expect(zone.label.y).toBeLessThan(height!);
    }
  });
});
