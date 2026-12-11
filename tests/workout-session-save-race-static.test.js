const fs = require('node:fs');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
const serviceWorker = fs.readFileSync('sw.js', 'utf8');
const plannerStart = html.indexOf('<script id="seh-six-session-workout-planner">');
assert.notEqual(plannerStart, -1, 'six-session planner script must exist');
const plannerEnd = html.indexOf('</script>', plannerStart);
const planner = html.slice(plannerStart, plannerEnd);

const saveStart = planner.indexOf('async function validateAndSaveSession(){');
const saveEnd = planner.indexOf(' function install(){', saveStart);
assert.ok(saveStart >= 0 && saveEnd > saveStart, 'session save function must be present');
const save = planner.slice(saveStart, saveEnd);

assert.match(planner, /saveInFlight=false/, 'a shared in-flight lock must exist');
assert.match(planner, /if\(saveInFlight\)return;/, 'session switching must be blocked during a save');
assert.match(planner, /if\(saveInFlight\)\{alert\(/, 'a second save tap must be rejected while the first save is running');
assert.match(planner, /saveInFlight=true;[\s\S]*?button\.disabled=true/, 'the save lock and disabled button must be set synchronously');
assert.match(planner, /finally\{[\s\S]*?saveInFlight=false;[\s\S]*?button\.disabled=false/, 'the lock and button must be restored after success or failure');
assert.match(save, /const sessionIndex=active;\s*const sessionName=names\[sessionIndex\]/, 'save must snapshot the chosen session before awaiting');
assert.doesNotMatch(save, /names\[active\]/, 'save must not read a mutable active-session index after awaiting');
assert.match(save, /workout_plan_id:planIdValue/, 'new rows must target the snapshotted plan id');
assert.match(save, /active!==sessionIndex/, 'save must abort if the active session changes');
assert.match(save, /verified\.length!==expectedCount/, 'save must verify the stored movement count');
assert.match(save, /const insertedSnapshots=\[\]/, 'newly inserted rows must be tracked for compensating cleanup');
assert.match(save, /const deletedSnapshots=\[\]/, 'stale rows must be snapshotted before delete attempts');
assert.match(save, /restore-deleted/, 'a partially completed stale-row deletion must attempt to restore removed rows');
assert.match(save, /if\(!rollbackFailures\.length\)\{[\s\S]*?remove-inserted/, 'confirmed inserts must be preserved if restoring deleted or patched rows fails');
assert.match(save, /remove-inserted/, 'a failed save must attempt to remove confirmed inserts');
assert.match(save, /const finalMismatch=verified\.length!==expectedCount/, 'final read-back must verify content as well as row count');
assert.match(save, /const reconciled=await sbGet/, 'uncertain or incomplete POST responses must be reconciled by reading committed rows');
assert.match(save, /const reconciledAfterError=await sbGet/, 'a POST that throws after committing must be reconciled before aborting');
assert.match(save, /reconcile-incomplete-post-response/, 'an incomplete POST response whose reconciliation read fails must trigger a critical recovery warning');
assert.match(save, /reconcile-post-after-error/, 'a thrown POST whose reconciliation read fails must trigger a critical recovery warning');
assert.match(save, /const unmatchedBeforeCleanup=verifiedBeforeCleanup\.slice\(\)/, 'pre-cleanup verification must match expected rows one-to-one');
assert.match(save, /const unmatchedFinalRows=verified\.slice\(\)/, 'final content verification must consume matches one-to-one and reject duplicates');
assert.match(save, /بخشی از عملیات جبرانی هم ناموفق بود/, 'rollback failure must be surfaced as a critical warning');
assert.ok(save.indexOf('const verifiedBeforeCleanup=await sbGet') >= 0, 'desired rows must be read back before cleanup');
assert.ok(save.indexOf('if(missingExpected)throw new Error') < save.indexOf('for(const old of stale)'), 'stale rows must not be deleted unless every desired row is verified');
assert.match(save, /const expectedRows=wanted\.flatMap/, 'verification must cover every selected exercise, including grouped movements');
assert.match(planner, /function persistedGroupRowIndexes\(groups\)/, 'load and save must share one persisted-row index resolver');
assert.match(planner, /const rowIndexes=persistedGroupRowIndexes\(groups\)\|\|\[\]/, 'hydration must use the shared legacy-aware row resolver');
assert.match(save, /const existingRowIndexes=persistedGroupRowIndexes\(existingGroups\)/, 'save must use the same legacy-aware row resolver as hydration');
assert.match(planner, /function legacyCompactRowIndexes\(groups\)/, 'legacy compact mapping must remain narrowly limited to verifiable single-movement sequences');


assert.match(save, /if\(ambiguousSessionLayouts\.has\(sessionIndex\)\)throw new Error/, 'ambiguous layouts must be rejected before any plan creation or database write');
assert.match(save, /if\(legacyPreviewOnly\)throw new Error/, 'an all-unassigned legacy plan must remain read-only until explicitly resolved');
assert.match(save, /legacyUnassignedRows&&sessionRows\.length===0/, 'mixed legacy plans must block only sessions whose old rows cannot be identified');
assert.match(planner, /b\.disabled=!!saveInFlight\|\|blocked/, 'the save button must be truly disabled for ambiguous or unassigned layouts');
assert.match(planner, /const blocked=ambiguousSessionLayouts\.has\(active\)\|\|legacyPreviewOnly/, 'the UI must disable save for ambiguous sessions and all-unassigned legacy plans');
assert.match(html, /hasUnassigned&&!dayRows\.length/, 'movement add paths must protect empty sessions when unassigned legacy rows exist');


assert.equal((html.match(/if\(system==='giant'&&chosen\.length!==4\)/g) || []).length, 2, 'both legacy and current add paths must require four movements for giant sets');
assert.match(html, /sort_order:\(index\+1\)\*10\+j/, 'copied plans must use row-based ten-step numbering per session');
assert.match(html, /const validDays=Array\.from\(document\.getElementById\('workoutDay'\)/, 'copy must reject source rows without an explicit session');
assert.match(html, /members=grouped\?\(workoutExercisesCache\|\|\[\]\)\.filter/, 'deleting a grouped movement must resolve the whole group');
assert.match(html, /const reordered=groups\.slice\(\);\[reordered\[from\],reordered\[to\]\]/, 'moving a grouped movement must move the logical group, not a single member');
assert.match(serviceWorker, /const SHELL_CACHE_NAME = 'seh-shell-v\d+'/, 'service worker must declare a versioned shell cache; the dedicated cache-version test verifies it was bumped');
assert.equal((html.match(/انتخاب چهار حرکت برای جاینت‌ست/g) || []).length, 2, 'both group-picker UIs must label giant sets as four exercises');
assert.equal((html.match(/انتخاب سه حرکت برای تری‌ست/g) || []).length, 2, 'both group-picker UIs must preserve the three-exercise triset label');
assert.match(html, /hint\.textContent='دقیقاً چهار حرکت را تیک بزنید\.'/,'legacy group picker must explain the four-exercise giant-set rule');
assert.match(html, /hint\.textContent='دقیقاً چهار حرکت تیک بزنید؛ هر چهار حرکت با یک شناسه گروه ذخیره می‌شوند\.'/,'current group picker must explain four movements share one giant-set group');
assert.match(html, /hint\.textContent='دقیقاً سه حرکت را تیک بزنید\.'/,'legacy group picker must preserve three-exercise triset guidance');
assert.match(html, /hint\.textContent='دقیقاً سه حرکت تیک بزنید؛ هر سه در یک گروه ذخیره می‌شوند\.'/,'current group picker must preserve three-exercise triset guidance');
assert.equal((html.match(/r\.system==='giant'\?4/g) || []).length, 2, 'both session editor validation paths must require four giant-set exercises');
assert.equal((html.match(/sys==='giant'\?4/g) || []).length, 2, 'both copy validation paths must require four giant-set exercises');


assert.match(html, /const day=String\(\$id\('workoutDay'\)\?\.value\|\|''\)/, 'legacy add path must choose the session before assigning order');
assert.match(html, /const day=String\(byId\('workoutDay'\)\?\.value\|\|''\)/, 'current add path must choose the session before assigning order');
assert.match(html, /maxPlanOrder\+1000\+index/, 'group reordering must stage rows at temporary unique sort orders before swapping');
assert.match(html, /changes\.slice\(\)\.reverse\(\)/, 'group reorder failure must attempt to restore every row, including a request with an uncertain response');
assert.match(html, /شاگرد یا برنامه هنگام جابه‌جایی تغییر کرد/, 'group reorder must stop if the selected trainee or plan changes mid-operation');

assert.match(html, /if\(!day\)\{alert\('ابتدا جلسه تمرینی را مشخص کنید\.'\);return;\}/, 'the current add path must never create an unassigned row');

console.log('PASS: workout session safety, grouped operations, copy numbering, and giant-set consistency checks.');

assert.match(html, /let nextRowIndex=dayRows\.length\?Math\.max\(\.\.\.dayRows\.map\(x=>Math\.floor\(Number\(x\.sort_order\)\/10\)\)\):0/, 'table editor must allocate logical row anchors per training day');
assert.match(html, /sort_order:rowBaseOrder\+memberIndex/, 'members in a table-created group must share one ten-step row anchor');
assert.match(html, /group_key:r\.groupKey\|\|null/, 'save verification must include persisted group membership');
assert.match(html, /String\(row\.group_key\|\|''\)===String\(expected\.group_key\|\|''\)/, 'read-back verification must reject wrong group membership');
assert.match(html, /const perDay=new Map\(\),payloads=\[\]/, 'legacy copy must number logical groups independently for each session');
assert.match(html, /sort_order:\(rowIndex\+1\)\*10\+j/, 'legacy copy must use ten-step anchors for every group member');
assert.match(html, /sourceRows\.some\(row=>!String\(row\.training_day\|\|''\)\)/, 'legacy copy must refuse unassigned source rows');


assert.match(html, /Session assignment is required for safe hydration; never retry by dropping training_day/, 'the add path must not silently fall back to unassigned workout rows');
assert.match(html, /delete copy\.is_completed;return copy;/, 'an optional completion field fallback must preserve training_day');
assert.match(html, /String\(row\.training_system\|\|'normal'\)\+':'\+row\.group_key/, 'session hydration must not merge equal group keys belonging to different training systems');
assert.match(html, /if\(!payloads\.length\)throw new Error\('برنامه مبدأ حرکت قابل کپی ندارد؛ برنامه خالی ساخته نشد\.'\)/, 'copy must not create an empty plan when the source has no exercises');
assert.match(html, /await sbWrite\('\/trainee_workout_exercises\?workout_plan_id=eq\.'\+encodeURIComponent\(newPlanId\),'DELETE',\{\}\)/, 'copy must remove partially inserted exercises before deleting an orphan plan');
assert.match(html, /await sbWrite\('\/trainee_workout_plans\?id=eq\.'\+encodeURIComponent\(newPlanId\),'DELETE',\{\}\)/, 'copy must attempt to remove the newly created plan if exercise insertion fails');

console.log('PASS: add-path session integrity, group identity, and copy rollback checks.');
