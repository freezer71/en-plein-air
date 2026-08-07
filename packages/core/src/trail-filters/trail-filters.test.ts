import { describe, expect, it } from "vitest";
import { ASCENT_RANGES, DURATION_RANGES, LENGTH_RANGES, type FilterRange } from "./index";

function checkShape(ranges: readonly FilterRange[]) {
  expect(ranges).toHaveLength(4);

  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  expect(first?.min).toBeUndefined();
  expect(last?.max).toBeUndefined();

  for (let i = 0; i < ranges.length - 1; i++) {
    expect(ranges[i]?.max).toBe(ranges[i + 1]?.min);
  }

  const keys = ranges.map((r) => r.key);
  expect(new Set(keys).size).toBe(keys.length);
}

describe("LENGTH_RANGES", () => {
  it("expose 4 options aux bornes contiguës, ouvertes aux extrêmes", () => {
    checkShape(LENGTH_RANGES);
  });

  it("reprend les bornes de design en mètres : <5000 / 5000-10000 / 10000-20000 / >20000", () => {
    expect(LENGTH_RANGES).toEqual([
      { key: "lt-5000", max: 5000 },
      { key: "5000-10000", min: 5000, max: 10000 },
      { key: "10000-20000", min: 10000, max: 20000 },
      { key: "gt-20000", min: 20000 },
    ]);
  });
});

describe("DURATION_RANGES", () => {
  it("expose 4 options aux bornes contiguës, ouvertes aux extrêmes", () => {
    checkShape(DURATION_RANGES);
  });

  it("reprend les bornes de design en minutes : <120 / 120-240 / 240-480 / >480", () => {
    expect(DURATION_RANGES).toEqual([
      { key: "lt-120", max: 120 },
      { key: "120-240", min: 120, max: 240 },
      { key: "240-480", min: 240, max: 480 },
      { key: "gt-480", min: 480 },
    ]);
  });
});

describe("ASCENT_RANGES", () => {
  it("expose 4 options aux bornes contiguës, ouvertes aux extrêmes", () => {
    checkShape(ASCENT_RANGES);
  });

  it("reprend les bornes de design en mètres de D+ : <300 / 300-800 / 800-1500 / >1500", () => {
    expect(ASCENT_RANGES).toEqual([
      { key: "lt-300", max: 300 },
      { key: "300-800", min: 300, max: 800 },
      { key: "800-1500", min: 800, max: 1500 },
      { key: "gt-1500", min: 1500 },
    ]);
  });
});
