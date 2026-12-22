// Run: node aiot-guide/tests/labs-s1-12.test.js
const assert = require('assert');
const {HEALTHY, FAILING, T_MIN, T_MAX, confusion, tradeoffSay} = require('../static/assets/labs/s1-12.js');

assert.strictEqual(HEALTHY.length, 18);
assert.strictEqual(FAILING.length, 6);

// Hand-counted confusion values, including the "at or above" boundary
assert.deepStrictEqual(confusion(5.0), {falseAlarms: 1, caught: 3, missed: 3});
assert.deepStrictEqual(confusion(3.7), {falseAlarms: 5, caught: 6, missed: 0});
assert.deepStrictEqual(confusion(3.8), {falseAlarms: 5, caught: 5, missed: 1});
assert.deepStrictEqual(confusion(5.2), {falseAlarms: 1, caught: 3, missed: 3});
assert.deepStrictEqual(confusion(5.3), {falseAlarms: 0, caught: 3, missed: 3});
assert.deepStrictEqual(confusion(T_MIN), {falseAlarms: 18, caught: 6, missed: 0});
assert.deepStrictEqual(confusion(T_MAX), {falseAlarms: 0, caught: 0, missed: 6});

// No threshold on the slider is perfect, and lowering it never increases misses
let previous = null;
for (let i = T_MIN * 10; i <= T_MAX * 10; i++) {
  const c = confusion(i / 10);
  assert(c.falseAlarms + c.missed > 0, 'threshold ' + i / 10);
  assert.strictEqual(c.caught + c.missed, 6);
  if (previous) assert(c.falseAlarms <= previous.falseAlarms && c.missed >= previous.missed);
  previous = c;
}

// Messages cover the extremes
assert(tradeoffSay(confusion(T_MAX)).includes('完全不告警'));
assert(tradeoffSay(confusion(T_MIN)).includes('等於沒有判斷'));
assert(tradeoffSay(confusion(3.7)).includes('5 台'));
assert(tradeoffSay(confusion(5.3)).includes('3 台'));

// Both errors appear together exactly where the two groups overlap: thresholds 3.8 to 5.2
for (let i = T_MIN * 10; i <= T_MAX * 10; i++) {
  assert.strictEqual(tradeoffSay(confusion(i / 10)).includes('重疊'), i >= 38 && i <= 52, 'threshold ' + i / 10);
}

console.log('s1-12 labs: all tests passed');
