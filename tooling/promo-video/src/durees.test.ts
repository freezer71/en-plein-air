import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FPS,
  MICRO_COUPES,
  PLANS,
  PLANS_15,
  TOTAL_FRAMES,
  TOTAL_FRAMES_15,
  plan,
  reperes,
} from "./durees.ts";

test("montage principal : 900 frames = 30 s pile, plans contigus", () => {
  assert.equal(TOTAL_FRAMES, 900);
  assert.equal(TOTAL_FRAMES / FPS, 30);
  let curseur = 0;
  for (const p of PLANS) {
    assert.equal(p.debut, curseur);
    curseur += p.duree;
  }
});

test("cut 15 s : 450 frames pile, foret → duo → signature → meteo → cta", () => {
  assert.equal(TOTAL_FRAMES_15, 450);
  assert.deepEqual(
    PLANS_15.map((p) => p.id),
    ["foret", "duo", "signature", "meteo", "cta"],
  );
});

test("micro-coupes : locales à preparer, dans ses 90 frames", () => {
  const prep = plan(PLANS, "preparer");
  assert.ok(prep);
  assert.equal(prep.duree, 90);
  for (const c of MICRO_COUPES) assert.ok(c >= 0 && c < prep.duree);
});

test("repères : dans les bornes de leur plan, montage principal", () => {
  const r = reperes(PLANS);
  const meteo = plan(PLANS, "meteo");
  const cta = plan(PLANS, "cta");
  assert.ok(meteo && cta);
  assert.equal(r.microCoupes.length, MICRO_COUPES.length);
  assert.ok(r.tonnerre > meteo.debut && r.tonnerre < meteo.debut + meteo.duree);
  assert.ok(r.pluie > r.tonnerre);
  assert.ok(r.ctaBadge > cta.debut && r.ctaAction > r.ctaBadge);
  assert.ok(r.ctaAction < cta.debut + cta.duree);
});

test("repères du cut 15 s : ni micro-coupes, ni quatreMille, ni souffle", () => {
  const r = reperes(PLANS_15);
  assert.deepEqual(r.microCoupes, []);
  assert.equal(r.quatreMille, null);
  assert.equal(r.souffle, null);
  assert.ok(r.tonnerre < TOTAL_FRAMES_15);
});
