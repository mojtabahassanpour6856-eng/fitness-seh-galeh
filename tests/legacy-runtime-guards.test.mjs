import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync('index.html', 'utf8');

function scriptById(id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp('<script id="' + escaped + '">([\\s\\S]*?)<\\/script>'));
  assert.ok(match, 'Expected script block ' + id);
  return match[1];
}

// The optional profile enhancer must never be invoked as an unguarded global.
const guardedProfileCall = "if(typeof window.addProfileBasicFields==='function')window.addProfileBasicFields();";
assert.ok(html.includes(guardedProfileCall), 'profile enhancer call is guarded');
assert.ok(!/^\\s*addProfileBasicFields\\(\\);/m.test(html), 'no bare profile enhancer invocation remains');
assert.doesNotThrow(() => vm.runInNewContext(guardedProfileCall, { window: {} }),
  'missing optional profile enhancer must not throw');

// Exercise the actual workout-layout fixer with a minimal DOM model.
const layoutScript = scriptById('FITNESS_WORKOUT_SYSTEM_LAYOUT_FIX_V1');

function runLayoutCase(labelBelongsToCard) {
  let insertBeforeCalls = 0;
  let appendChildCalls = 0;
  const card = {
    insertBefore(node, reference) {
      insertBeforeCalls++;
      assert.equal(reference.parentElement, this, 'insertBefore reference must be a child of the target card');
      node.parentElement = this;
      node.nextElementSibling = reference;
    },
    appendChild(node) {
      appendChildCalls++;
      node.parentElement = this;
    }
  };
  const outside = {};
  const notesLabel = { tagName: 'LABEL', parentElement: labelBelongsToCard ? card : outside };
  const notes = { previousElementSibling: notesLabel };
  const hint = { textContent: '', className: '', appendChild() {} };
  const wrap = {
    parentElement: outside,
    nextElementSibling: null,
    appendChild() { },
  };
  const system = {
    options: [],
    dataset: {},
    value: 'normal',
    closest(selector) { assert.equal(selector, '.grid2'); return wrap; },
    add(option) { this.options.push(option); },
    addEventListener() {}
  };
  const document = {
    readyState: 'complete',
    querySelector(selector) { assert.equal(selector, '#workout .card:nth-of-type(3)'); return card; },
    getElementById(id) {
      if (id === 'workoutSystem') return system;
      if (id === 'workoutExerciseNotes') return notes;
      if (id === 'workoutSystemHint') return null;
      return null;
    },
    createElement(tag) { assert.equal(tag, 'small'); return hint; },
    addEventListener() {}
  };
  class MockOption { constructor(text, value) { this.text = text; this.value = value; } }

  assert.doesNotThrow(() => vm.runInNewContext(layoutScript, {
    document, Option: MockOption, Array, Set, Object
  }));
  return { insertBeforeCalls, appendChildCalls };
}

const invalidReference = runLayoutCase(false);
assert.equal(invalidReference.insertBeforeCalls, 0,
  'layout fixer must not call insertBefore when notes label belongs to another parent');
assert.equal(invalidReference.appendChildCalls, 1,
  'layout fixer safely falls back to appending the wrapper to the workout card');

const validReference = runLayoutCase(true);
assert.equal(validReference.insertBeforeCalls, 1,
  'layout fixer inserts before a label that is actually inside the workout card');

// Compile and exercise the actual click-handler body: valid selector, correct activity filtering.
const activityScript = scriptById('SEH_ACTIVITY_CARD_ISOLATION_FIX_V2');
const clickBody = activityScript.match(
  /document\\.addEventListener\\('click',function\\(e\\)\\{([\\s\\S]*?)\\n\\s*\\},true\\);/
);
assert.ok(clickBody, 'activity click listener exists');
const onClick = new Function('e', 'role', 'setTimeout', 'isolate', clickBody[1]);
const scheduled = [];
let selectorUsed = null;
const activityNode = {
  getAttribute(name) { assert.equal(name, 'onclick'); return "dashOpen('activity')"; }
};
onClick({
  target: {
    closest(selector) { selectorUsed = selector; return activityNode; }
  }
}, () => 'trainee', (fn, delay) => scheduled.push(delay), () => {});
assert.equal(selectorUsed, '[onclick]', 'activity click handler uses a valid CSS selector');
assert.deepEqual(scheduled, [0, 80, 250, 700], 'activity click schedules the expected isolation passes');

const irrelevantScheduled = [];
onClick({
  target: {
    closest() {
      return { getAttribute() { return "dashOpen('client')"; } };
    }
  }
}, () => 'trainee', (fn, delay) => irrelevantScheduled.push(delay), () => {});
assert.deepEqual(irrelevantScheduled, [], 'non-activity navigation does not trigger activity isolation');

console.log('PASS: optional profile hook, workout insertBefore parent safety, and activity click selector regressions.');
