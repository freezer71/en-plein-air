import assert from "node:assert/strict";
import { test } from "node:test";
import { POSE_NEUTRE, ajoute, derive, melange } from "./poses.ts";

test("melange : bornes exactes et clamp", () => {
  const b = { x: 10, y: -6, echelle: 2, rotX: 8, rotY: -12, rotZ: 3 };
  assert.deepEqual(melange(POSE_NEUTRE, b, 0), POSE_NEUTRE);
  assert.deepEqual(melange(POSE_NEUTRE, b, 1), b);
  assert.deepEqual(melange(POSE_NEUTRE, b, 1.7), b);
  assert.equal(melange(POSE_NEUTRE, b, 0.5).x, 5);
});

test("derive : bornée par l'amplitude, déterministe, jamais figée", () => {
  for (const f of [0, 17, 230, 899]) {
    const p = derive(f, 2);
    assert.ok(Math.abs(p.rotX) <= 2 && Math.abs(p.rotY) <= 2.8);
    assert.ok(Math.abs(p.x) <= 8 && Math.abs(p.y) <= 6);
    assert.deepEqual(derive(f, 2), p);
  }
  assert.notDeepEqual(derive(10, 2), derive(50, 2));
});

test("ajoute : additive sur les angles, multiplicative sur l'échelle", () => {
  const a = { ...POSE_NEUTRE, rotY: 10, echelle: 2 };
  const b = { ...POSE_NEUTRE, rotY: -4, echelle: 1.5 };
  const s = ajoute(a, b);
  assert.equal(s.rotY, 6);
  assert.equal(s.echelle, 3);
});
