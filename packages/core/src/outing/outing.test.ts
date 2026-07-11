import { describe, expect, it } from "vitest";
import {
  elapsedMs,
  isPaused,
  markerDistanceBearing,
  pauseTimer,
  resumeTimer,
  startTimer,
  type OutingMarker,
} from "./index";

const T0 = 1_000_000;

describe("chrono de sortie", () => {
  it("compte le temps écoulé quand il tourne", () => {
    const t = startTimer(T0);
    expect(isPaused(t)).toBe(false);
    expect(elapsedMs(t, T0 + 60_000)).toBe(60_000);
  });

  it("gèle le temps en pause et cumule à la reprise", () => {
    let t = startTimer(T0);
    t = pauseTimer(t, T0 + 60_000);
    expect(isPaused(t)).toBe(true);
    // Pendant la pause, le temps ne s'écoule plus.
    expect(elapsedMs(t, T0 + 999_000)).toBe(60_000);
    // Reprise : le cumul repart de 60 s.
    t = resumeTimer(t, T0 + 300_000);
    expect(elapsedMs(t, T0 + 360_000)).toBe(120_000);
  });

  it("pause et reprise sont des no-ops si déjà dans l'état", () => {
    const running = startTimer(T0);
    expect(resumeTimer(running, T0 + 10_000)).toEqual(running);
    const paused = pauseTimer(running, T0 + 5_000);
    expect(pauseTimer(paused, T0 + 99_000)).toEqual(paused);
  });

  it("survit à une fermeture de l'app : le temps actif court en absolu", () => {
    // App tuée pendant la marche : elapsed se calcule au réveil, des heures après.
    const t = startTimer(T0);
    expect(elapsedMs(t, T0 + 5 * 3_600_000)).toBe(5 * 3_600_000);
    // App tuée en pause : rien ne bouge.
    const p = pauseTimer(t, T0 + 60_000);
    expect(elapsedMs(p, T0 + 5 * 3_600_000)).toBe(60_000);
  });
});

describe("markerDistanceBearing", () => {
  const fix = { lat: 45.924, lng: 6.863 };
  const marker = (lat: number, lng: number): OutingMarker => ({
    id: "m1",
    kind: "tente",
    name: "Ma tente",
    lat,
    lng,
    createdAt: T0,
  });

  it("point plein nord : ~111 m par millième de degré, cap 0°", () => {
    const r = markerDistanceBearing(fix, marker(45.925, 6.863));
    expect(r.distanceM).toBeCloseTo(111.2, 0);
    expect(r.bearingDeg).toBeCloseTo(0, 1);
  });

  it("point plein est : distance réduite par la latitude, cap ≈ 90°", () => {
    const r = markerDistanceBearing(fix, marker(45.924, 6.864));
    expect(r.distanceM).toBeCloseTo(77.4, 0);
    expect(r.bearingDeg).toBeCloseTo(90, 0);
  });

  it("sur place : distance nulle", () => {
    expect(markerDistanceBearing(fix, marker(45.924, 6.863)).distanceM).toBe(0);
  });
});
