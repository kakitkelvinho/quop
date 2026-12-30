import assert from "node:assert/strict";
import { it } from "node:test";

import type { Field } from "./polarization.ts";
import { polarizationEllipse } from "./polarization-ellipse.ts";

const c = (re: number, im = 0) => ({ re, im });
const close = (actual: number[], expected: number[]) =>
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${actual} vs ${expected}`));

it("reads horizontal linear light as linear, along the table", () => {
  const field: Field = [c(0), c(0), c(1)];
  const ellipse = polarizationEllipse(field)!;
  assert.equal(ellipse.shape, "linear");
  close(ellipse.major.map(Math.abs), [0, 0, 1]);
});

it("reads vertical linear light as linear, standing up from the table", () => {
  const ellipse = polarizationEllipse([c(0), c(Math.SQRT1_2, Math.SQRT1_2), c(0)])!;
  assert.equal(ellipse.shape, "linear");
  close(ellipse.major.map(Math.abs), [0, 1, 0]);
});

it("reads circular light as a circle that follows the field's turn", () => {
  // E = (z + i y)/√2 travelling along +x: Re(E e^{-iωt}) turns from +z toward +y
  const field: Field = [c(0), c(0, Math.SQRT1_2), c(Math.SQRT1_2)];
  const ellipse = polarizationEllipse(field)!;
  assert.equal(ellipse.shape, "elliptical");
  const turn = [
    ellipse.major[1] * ellipse.minor[2] - ellipse.major[2] * ellipse.minor[1],
  ];
  // major × minor points along -x for a z → y turn
  assert.ok(turn[0] < 0);
  close([Math.hypot(...ellipse.minor)], [1]);
});
