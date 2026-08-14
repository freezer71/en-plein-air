import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FPS,
  MICRO_COUPES,
  STATIONS,
  STATIONS_15,
  TOTAL_FRAMES,
  TOTAL_FRAMES_15,
  reperes,
  station,
} from "./durees.ts";

test("montage principal : 900 frames = 30 s pile, stations contiguës", () => {
  assert.equal(TOTAL_FRAMES, 900);
  assert.equal(TOTAL_FRAMES / FPS, 30);
  let curseur = 0;
  for (const s of STATIONS) {
    assert.equal(s.debut, curseur);
    curseur += s.duree;
  }
});

test("cut 15 s : 450 frames pile, appel → orage → cta", () => {
  assert.equal(TOTAL_FRAMES_15, 450);
  assert.deepEqual(
    STATIONS_15.map((s) => s.id),
    ["appel", "orage", "cta"],
  );
});

test("repères : dans les bornes de leur station, montage principal", () => {
  const r = reperes(STATIONS);
  const orage = station(STATIONS, "orage");
  const cta = station(STATIONS, "cta");
  assert.ok(orage && cta);
  assert.equal(r.microCoupes.length, MICRO_COUPES.length);
  assert.ok(r.tonnerre > orage.debut && r.tonnerre < orage.debut + orage.duree);
  assert.ok(r.pleinCadre > r.tonnerre);
  assert.ok(r.ctaBadge > cta.debut && r.ctaAction > r.ctaBadge);
  assert.ok(r.ctaAction < cta.debut + cta.duree);
});

test("repères : le cut 15 s n'a ni micro-coupes ni quatreMille", () => {
  const r = reperes(STATIONS_15);
  assert.deepEqual(r.microCoupes, []);
  assert.equal(r.quatreMille, null);
  assert.ok(r.tonnerre < TOTAL_FRAMES_15);
});
