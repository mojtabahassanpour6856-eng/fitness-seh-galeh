import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf(' function legacyCompactRowIndexes(groups){');
const end = html.indexOf(' async function hydrateDrafts(){', start);
assert.ok(start >= 0 && end > start, 'legacy layout resolver block must exist');
const helpers = html.slice(start, end);
const context = {};
vm.runInNewContext(helpers + '\nglobalThis.resolve = persistedGroupRowIndexes; globalThis.grouped = legacyGroupedRowIndexes;', context);
const resolve = context.resolve;

const row = (sort_order, training_system = 'normal', group_key = null) => ({
  sort_order, training_system, group_key
});
const groups = (...items) => items;

assert.deepEqual(Array.from(resolve(groups(
  [row(10)], [row(20)], [row(30)]
))), [0, 1, 2], 'modern ten-step row anchors remain supported');

assert.deepEqual(Array.from(resolve(groups(
  [row(1)], [row(2)], [row(3)]
))), [0, 1, 2], 'legacy single-movement compact rows remain supported');

assert.deepEqual(Array.from(resolve(groups(
  [row(1, 'normal')],
  [row(2, 'superset', 's-1'), row(3, 'superset', 's-1')],
  [row(4, 'normal')],
  [row(5, 'triset', 't-1'), row(6, 'triset', 't-1'), row(7, 'triset', 't-1')],
  [row(8, 'giant', 'g-1'), row(9, 'giant', 'g-1'), row(10, 'giant', 'g-1'), row(11, 'giant', 'g-1')]
))), [0, 1, 2, 3, 4], 'legacy sequential movement numbering supports mixed normal, superset, triset, and giant-set rows');

assert.equal(resolve(groups(
  [row(1, 'superset', 's-1')]
)), null, 'incomplete supersets must remain ambiguous');

assert.equal(resolve(groups(
  [row(1, 'triset', 't-1'), row(2, 'triset', 't-1')]
)), null, 'incomplete trisets must remain ambiguous');

assert.equal(resolve(groups(
  [row(1, 'giant', 'g-1'), row(2, 'giant', 'g-1'), row(3, 'giant', 'g-1')]
)), null, 'incomplete giant sets must remain ambiguous');

assert.equal(resolve(groups(
  [row(1, 'superset', 's-1'), row(3, 'superset', 's-1')],
  [row(2)]
)), null, 'interleaved/non-contiguous group members must remain ambiguous');

assert.equal(resolve(groups(
  [row(1, 'normal', 'unexpected-key'), row(2, 'normal', 'unexpected-key')]
)), null, 'unknown grouped training systems must remain ambiguous');

assert.equal(resolve(groups(
  [row(1)], [row(3)]
)), null, 'gaps in persisted movement numbering must remain ambiguous');

assert.equal(resolve(groups(
  [row(0)], [row(1)]
)), null, 'zero-based or invalid legacy numbering must remain ambiguous');

console.log('PASS: modern, compact legacy, and strictly validated legacy grouped session layouts.');
