// Run: node aiot-guide/tests/labs-s1-31.test.js
const assert = require('assert');
const L = require('../static/assets/labs/s1-31.js');
const near = (a, b, e = 1e-9) => assert(Math.abs(a - b) <= e, a + ' != ' + b);

// Hand-checked statistics: mean 5, deviations -2 and +2, sample SD sqrt(8/1)
let s = L.stats([3, 7], 4);
near(s.mean, 5); near(s.error, 1); near(s.sd, Math.sqrt(8));
// Chapter's example of a stable but biased probe: 6.1, 6.2, 6.1, 6.2 against 4.0
s = L.stats([6.1, 6.2, 6.1, 6.2], 4);
near(s.mean, 6.15); near(s.error, 2.15); near(s.sd, Math.sqrt(0.01 / 3));

// Resolution: rounding, no leftover binary noise
assert.strictEqual(L.quantize(6.34, 0.1), 6.3);
assert.strictEqual(L.quantize(6.26, 0.5), 6.5);
assert.strictEqual(L.quantize(6.04, 0.01), 6.04);
assert.deepStrictEqual(L.readings(0.5), [6, 6.5, 6, 6, 6, 6, 6, 6.5, 6, 6, 6, 6]);
assert.deepStrictEqual(L.readings(0.1), [6, 6.3, 5.9, 6.1, 5.8, 6.2, 6, 6.3, 5.9, 6.1, 6.2, 6]);

// The lab's point: at every scale the shown mean error stays +2.1 and the shown SD stays 0.2.
// By hand at 0.5 degC: ten 6.0 and two 6.5, mean 73/12, error 2.0833, SD sqrt((10*(1/12)^2 + 2*(5/12)^2)/11).
s = L.stats(L.readings(0.5), L.TRUE_TEMP);
near(s.error, 73 / 12 - 4); near(s.sd, Math.sqrt((10 / 144 + 50 / 144) / 11));
near(L.stats(L.readings(0.01), L.TRUE_TEMP).mean, 72.75 / 12, 1e-6);
assert.strictEqual(L.TRUE_TEMP, 4);
assert.strictEqual(L.RAW.length, 12);
assert.deepStrictEqual([...L.STEPS].sort((a, b) => b - a), L.STEPS);
for (const step of L.STEPS) {
  s = L.stats(L.readings(step), L.TRUE_TEMP);
  assert.strictEqual(s.mean.toFixed(1), '6.1');
  assert.strictEqual(s.error.toFixed(1), '2.1');
  assert.strictEqual(s.sd.toFixed(1), '0.2');
}

// Pt100, values from the chapter: text (140 ohm), example 2 (115.6 ohm at 40 degC), question (130 ohm)
near(L.pt100R(0, 0.004), 100);
near(L.pt100R(100, 0.004), 140);
near(L.pt100R(100, 0.00385), 138.5);
near(L.pt100R(40, 0.0039), 115.6);
near(L.pt100R(75, 0.004), 130);
near(L.pt100R(-50, 0.00385), 80.75);

console.log('s1-31 labs ok');
