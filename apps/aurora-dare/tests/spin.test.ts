import assert from "node:assert/strict";
import test from "node:test";
import { easeSpin, pickWinner, planSpin, planWheel, seatAt, slackFor, sliceAt, spinAngle, wheelAngle } from "../lib/spin";

const seeded = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

test("the neck ends on the chosen player, for every table size, over thousands of spins", () => {
  const random = seeded(5);
  for (let count = 2; count <= 14; count++) {
    const ids = Array.from({ length: count }, (_, i) => `p${i}`);
    let from = 0;
    for (let n = 0; n < 300; n++) {
      const winner = ids[Math.floor(random() * count)];
      const spin = planSpin(n, ids, winner, from, random, n % 7 === 0);
      const slack = slackFor(spin.to, count);
      assert.equal(ids[seatAt(spinAngle(spin, spin.duration, slack), count)], winner);
      // The final wobble never crosses into a neighbour's space.
      for (let ms = spin.duration - 700; ms <= spin.duration; ms += 20) {
        assert.equal(ids[seatAt(spinAngle(spin, ms, slack), count)], winner, `wobble at ${ms}ms with ${count}`);
      }
      from = spin.to % 360;
    }
  }
});

test("the spin moves without jumps and slows down", () => {
  const spin = planSpin(1, ["a", "b", "c"], "c", 12, seeded(9));
  let last = spinAngle(spin, 0);
  assert.equal(last, 12);
  for (let ms = 16; ms <= spin.duration; ms += 16) {
    const now = spinAngle(spin, ms);
    assert.ok(Math.abs(now - last) < 40, `jump of ${now - last} at ${ms}`);
    last = now;
  }
  let previous = 0;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    assert.ok(easeSpin(p) >= previous - 1e-9);
    previous = easeSpin(p);
  }
  assert.ok(spin.duration >= 4000 && spin.duration <= 6000);
});

test("nobody is picked twice running when three or more play", () => {
  const random = seeded(3);
  for (let i = 0; i < 500; i++) assert.notEqual(pickWinner(["a", "b", "c"], "b", random), "b");
  const two = new Set(Array.from({ length: 100 }, () => pickWinner(["a", "b"], "b", random)));
  assert.equal(two.size, 2);
});

test("the wheel stops on the slice it chose", () => {
  const random = seeded(21);
  let from = 0;
  for (let n = 0; n < 2000; n++) {
    const wheel = planWheel(n, 14, 10, from, random, n % 5 === 0);
    assert.equal(new Set(wheel.slices).size, 10);
    assert.equal(sliceAt(wheelAngle(wheel, wheel.duration), 10), wheel.winner);
    assert.ok(wheel.to > wheel.from + 300);
    from = wheel.to % 360;
  }
});
