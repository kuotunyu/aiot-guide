// Run: node aiot-guide/tests/labs-s2-13.test.js
const assert = require('assert');
const {SCENARIOS, at, fmt, newLock, receive, runScenario, compare, diffSteps, packetText, outcome} = require('../static/assets/labs/s2-13.js');

const msg = o => Object.assign({kind: 'msg', from: 'app', cmd: 'open', seq: 41, nonce: 'n1', ts: at(8, 0), arrive: at(8, 0)}, o);

assert.strictEqual(fmt(at(8, 0, 5)), '08:00:05');
assert.strictEqual(fmt(at(20, 0)), '20:00:00');

// Time window: the boundary value is accepted, one second more is not; works both ways.
assert(receive(newLock(), 'window', msg({arrive: at(8, 0, 30)}), 30).accepted);
assert.strictEqual(receive(newLock(), 'window', msg({arrive: at(8, 0, 31)}), 30).code, 'expired');
assert(receive(newLock(), 'window', msg({ts: at(8, 0, 30), arrive: at(8, 0)}), 30).accepted);
assert.strictEqual(receive(newLock(), 'window', msg({ts: at(8, 0, 31), arrive: at(8, 0)}), 30).code, 'expired');

// Sequence: lock starts at 40; equal is rejected, greater updates, gaps are fine.
assert.strictEqual(receive(newLock(), 'seq', msg({seq: 40})).code, 'seq');
assert.strictEqual(receive(newLock(), 'seq', msg({seq: 41})).after.last, 41);
assert.strictEqual(receive(newLock(), 'seq', msg({seq: 90})).after.last, 90);

// Rejection never changes the door or the memory; the input lock is never mutated.
{
  const l = newLock();
  const r = receive(l, 'seq', msg({seq: 40}));
  assert.strictEqual(r.after.door, 'locked');
  assert.strictEqual(r.after.last, 40);
  receive(l, 'nonce', msg());
  assert.deepStrictEqual(l.used, []);
}

// Nonce memory keeps the latest 3, oldest out first.
{
  let l = newLock();
  for (const n of ['a', 'b', 'c', 'd']) l = receive(l, 'nonce', msg({nonce: n})).after;
  assert.deepStrictEqual(l.used, ['b', 'c', 'd']);
  assert(receive(l, 'nonce', msg({nonce: 'a'})).accepted);
  assert.strictEqual(receive(l, 'nonce', msg({nonce: 'b'})).code, 'nonce');
}

// In the combined mode a rejected (expired) message does not consume nonce memory.
assert.deepStrictEqual(receive(newLock(), 'both', msg({arrive: at(9, 0)}), 30).after.used, []);

assert.strictEqual(outcome('attacker', true), 'breach');
assert.strictEqual(outcome('attacker', false), 'stopped');
assert.strictEqual(outcome('app', true), 'pass');
assert.strictEqual(outcome('app', false), 'false-reject');

// Hand-worked table with a 30 s window: outcome per step (null = event step) and final door.
const P = 'pass', F = 'false-reject', S = 'stopped', B = 'breach', E = null, O = 'open', L = 'locked';
const EXPECT = {
  // replay 1 is 25 s old (inside the window), replay 2 is 12 h old.
  replay: {sig: [[P, P, B, B], O], window: [[P, P, B, S], O], seq: [[P, P, S, S], L], nonce: [[P, P, S, S], L], both: [[P, P, S, S], L]},
  hold: {sig: [[E, B], O], window: [[E, S], L], seq: [[E, B], O], nonce: [[E, B], O], both: [[E, S], L]},
  reorder: {sig: [[P, P, P], O], window: [[P, P, P], O], seq: [[P, F, P], O], nonce: [[P, P, P], O], both: [[P, P, P], O]},
};
assert.deepStrictEqual(Object.keys(EXPECT).sort(), SCENARIOS.map(s => s.id).sort());
for (const id of Object.keys(EXPECT)) {
  for (const row of compare(id, 30)) {
    const [out, door] = EXPECT[id][row.mode];
    assert.deepStrictEqual(row.outcomes, out, id + '/' + row.mode);
    assert.strictEqual(runScenario(id, row.mode, 30).final.door, door, id + '/' + row.mode + ' door');
  }
}

// The closing table keeps only the steps where the protections differ (0-based, 30 s window).
for (const [id, want] of Object.entries({replay: [2, 3], hold: [1], reorder: [1]})) {
  assert.deepStrictEqual(diffSteps(compare(id, 30)), want, id + ' columns');
  // The table always has something to compare, wherever the window slider (10 to 120 s) stands.
  for (const win of [10, 120]) assert(diffSteps(compare(id, win)).length, id + ' at ' + win + ' s');
}

// Window slider: 10 s stops the 25 s replay; no setting lets the 12 h old message in.
assert.strictEqual(runScenario('replay', 'window', 10).rows[2].outcome, 'stopped');
assert.strictEqual(runScenario('hold', 'window', 120).rows[1].outcome, 'stopped');

// Opening state is meaningful and unfinished: door locked, memory at its start values.
for (const s of SCENARIOS) {
  const r = runScenario(s.id, 'sig');
  assert.strictEqual(r.initial.door, 'locked');
  assert(s.steps.length >= 2 && s.lesson && s.desc);
}

// The packet shows only the fields the mode checks.
const p = SCENARIOS[0].steps[0];
assert.strictEqual(packetText(p, 'sig'), '開門 · 簽章對');
assert.strictEqual(packetText(p, 'seq'), '開門 · seq=41 · 簽章對');
assert.strictEqual(packetText(p, 'both'), '開門 · ts=08:00:00 · nonce=a7f3 · 簽章對');

console.log('labs-s2-13: ok');
