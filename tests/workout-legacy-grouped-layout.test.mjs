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


assert.deepEqual(Array.from(resolve(groups(
  [row(16)], [row(17, 'superset', 's-offset'), row(18, 'superset', 's-offset')],
  [row(19)], [row(20, 'triset', 't-offset'), row(21, 'triset', 't-offset'), row(22, 'triset', 't-offset')]
))), [0, 1, 2, 3], 'legacy grouped sessions with a continuous global offset remain supported');

assert.deepEqual(Array.from(resolve(groups(
  [row(23, 'superset', 's-fourth'), row(24, 'superset', 's-fourth')],
  [row(25)], [row(26)]
))), [0, 1, 2], 'legacy fourth-session offsets remain supported');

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


const restoreStart = html.indexOf(' function restore(){');
const restoreEnd = html.indexOf(' function updateButton(){', restoreStart);
assert.ok(restoreStart >= 0 && restoreEnd > restoreStart, 'session restore function must exist');
const restoreSource = html.slice(restoreStart, restoreEnd);
assert.ok(restoreSource.includes("box.hidden=!['superset','triset','giant'].includes(r.system);"),
  'group movement checklist must be visible for grouped systems');
assert.ok(!restoreSource.includes('if(box)box.hidden=true;'),
  'restore must not unconditionally hide grouped movement checklists');

console.log('PASS: modern, compact legacy, and strictly validated legacy grouped session layouts.');
