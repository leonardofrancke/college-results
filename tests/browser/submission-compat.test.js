// The submission form was restyled and labelled on 2026-11-25; what it sends was not changed.
// On 2026-12-04 the decision lost its Accepted default and score ranges are checked before sending.
// On 2026-12-05 the form gained an optional applied count (apps_total) and errors moved onto the page. These tests drive it
// the way a student would and capture the requests it makes (mocked, so no
// record is written anywhere), proving the save/load/delete contract is the
// same as the audited version: same endpoints, methods, payload shape and
// values, same storage keys.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { start } = require('./harness');

const SID = 'synthetic-compat-0001';
let h, browser;
before(async () => { h = await start(); browser = await chromium.launch({ channel: 'chrome', headless: true }); });
after(async () => { await browser?.close(); await h?.stop(); });

// Captured from the audited version (commit 919242b) with the same steps,
// plus the extracurriculars field restored on 2026-10-17 (same position as before Sep 28).
const EXPECTED_ROW = {
  gpa: 3.6, grad_year: 2026, gpa_weighted: 4.1, sat: 1250, act: null, class_rank: 40,
  major: 'Biology', extracurriculars: 'Synthetic robotics club\nChoir', sport: null, first_gen: 'yes', essay_rating: '3',
  apps_total: 3,
};
const EXPECTED_COLLEGES = [
  { decision_type: 'RD', school_type: 'University', enrolling: 'yes', scholarship: null, college_name: 'UC Davis', decision: 'Accepted' },
  { decision_type: 'EA', school_type: 'Community', enrolling: null, scholarship: 'yes', college_name: 'Gavilan', decision: 'Rejected' },
];

// Since 2026-12-06 colleges are added with a one-line composer, and each
// finished row folds to a one-line summary whose fields open with Edit. The
// rows themselves (addCollege, submitForm) are unchanged, so these tests still
// fill them directly: openRows opens every row the way Edit does, and addRow
// adds a blank one the way "+ Add another college" did. The composer's own
// test below checks it sends exactly the same payload.
const openRows = p => p.evaluate(() => document.querySelectorAll('#college-inputs .college-row').forEach(r => openRowEdit(r, false)));
const addRow = p => p.evaluate(() => { addCollege(); openRowEdit(document.querySelector('#college-inputs .college-row:last-child'), false); });
const rowsReady = async p => { await p.waitForSelector('#cn-0', { state: 'attached' }); await openRows(p); };

async function driveForm(p) {
  await p.fill('#f-gpa', '3.6');
  await p.fill('#f-gpa-w', '4.1');
  await p.fill('#f-sat', '1250');
  await p.fill('#f-rank', '40');
  await p.selectOption('#f-essay', '3');
  await p.fill('#f-major', 'Biology');
  // The suggestion list stays over the next field until 350ms after blur
  // (existing behaviour, listed as deferred), so leave the field like a user would.
  await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  await p.fill('#f-ecs', 'Synthetic robotics club\nChoir');
  await p.check('#f-first-gen');
  // Since 2026-12-05: how many colleges they applied to, and per-college
  // extras live under "Optional details".
  await p.fill('#f-apps', '3');
  await rowsReady(p);
  await p.fill('#cn-0', 'UC Davis');
  await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  // Since 2026-12-04 a new row starts with no decision, so it has to be picked.
  await p.selectOption('#cd-0', 'Accepted');
  // Since 2026-12-05 the round starts as "Not sure" (sent as null); pick it.
  await p.selectOption('#cat-0', 'RD');
  await p.click('#cr-0 .college-more summary');
  await p.check('#en-0');
  await addRow(p);
  await p.fill('#cn-1', 'Gavilan');
  await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  await p.selectOption('#cd-1', 'Rejected');
  await p.selectOption('#cat-1', 'EA');
  await p.click('#cr-1 .college-more summary');
  await p.selectOption('#st-1', 'Community');
  await p.check('#sc-1');
  await p.check('#f-consent');
  await p.click('#submit-btn');
}

test('submit payload, endpoints and storage keys are unchanged', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  await ctx.addInitScript(sid => { if (!localStorage.getItem('cr_sid')) localStorage.setItem('cr_sid', sid); }, SID);
  const p = await ctx.newPage();
  const seen = [];
  let posted = null, stored = [];
  await p.route(`**/api/submissions/${SID}`, r => {
    seen.push(r.request().method() + ' /api/submissions/:sid');
    if (r.request().method() === 'DELETE') { stored = []; return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"deleted":2}' }); }
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stored) });
  });
  await p.route('**/api/submissions', r => {
    if (r.request().method() !== 'POST') return r.continue();
    seen.push('POST /api/submissions');
    posted = r.request().postDataJSON();
    stored = posted.colleges.map((c, i) => ({ id: i + 1, ...c }));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, inserted: posted.colleges.length }) });
  });

  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  assert.equal(await p.textContent('#submit-btn'), 'Submit');
  await driveForm(p);
  await p.waitForFunction(() => localStorage.getItem('cr_submitted') === '1');

  assert.equal(posted.session_id, SID);
  assert.deepEqual(Object.keys(posted), ['session_id', 'colleges']);
  assert.equal(posted.colleges.length, 2);
  posted.colleges.forEach((row, i) => {
    assert.deepEqual(Object.keys(row), ['gpa', 'grad_year', 'gpa_weighted', 'sat', 'act', 'class_rank', 'major', 'extracurriculars', 'sport',
      'first_gen', 'essay_rating', 'decision_type', 'school_type', 'enrolling', 'scholarship', 'apps_total', 'college_name', 'decision', 'session_id']);
    assert.deepEqual(row, { ...EXPECTED_ROW, ...EXPECTED_COLLEGES[i], session_id: SID });
  });

  // Back on Edit: the stored record is loaded into the form, then deleted.
  await p.waitForSelector('#page-results.active');
  assert.equal(await p.textContent('#nav-submit'), 'Edit Submission');
  // Since 2026-12-05 the results page says what was saved and how to finish.
  assert.ok(await p.isVisible('#saved-note'));
  assert.equal(await p.textContent('#saved-note-text'), 'Saved: 2 of 3 colleges. Add the rest when decisions arrive.');
  await p.click('#nav-submit');
  await p.waitForFunction(() => document.getElementById('submit-btn').textContent === 'Update Submission');
  assert.equal(await p.inputValue('#cn-1'), 'Gavilan');
  assert.equal(await p.inputValue('#f-apps'), '3', 'applied count loads back');
  assert.equal(await p.textContent('#apps-progress'), '2 of 3 entered. You can submit now and add the rest when decisions arrive.');
  assert.equal(await p.inputValue('#f-ecs'), 'Synthetic robotics club\nChoir', 'saved ECs load back into the form');
  p.once('dialog', d => d.accept());
  await p.click('.delete-btn');
  await p.waitForFunction(() => localStorage.getItem('cr_submitted') === null);
  assert.ok(seen.includes('GET /api/submissions/:sid'));
  assert.ok(seen.includes('DELETE /api/submissions/:sid'));
  // Only the existing keys: the browser ID stays, the submitted flag is cleared.
  assert.deepEqual((await p.evaluate(() => Object.keys(localStorage))).filter(k => k.startsWith('cr_')).sort(), ['cr_sid']);
  assert.equal(await p.evaluate(() => localStorage.getItem('cr_sid')), SID, 'browser ID untouched');
  await ctx.close();
});

test('empty-form validation path is unchanged (no request is sent)', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  let posts = 0;
  await p.route('**/api/submissions', r => { if (r.request().method() === 'POST') posts++; r.continue(); });
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  p.on('dialog', d => { throw new Error('unexpected dialog: ' + d.message()); });
  await p.click('#submit-btn');
  // Since 2026-12-05 errors are on the page: a focused summary linking to each field.
  await p.waitForSelector('#form-errors:not([hidden])');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'form-errors');
  const items = await p.$$eval('#form-errors li', l => l.map(x => x.textContent));
  // Weighted GPA is optional since 2026-12-06 (operator decision), so it has no message.
  assert.deepEqual(items, ['Enter your unweighted GPA.', 'Add at least one college.',
    'Check the box to confirm your results will be shown publicly without your name.']);
  assert.equal(await p.getAttribute('#f-gpa', 'aria-invalid'), 'true');
  assert.equal(await p.textContent('#f-gpa-err'), 'Enter your unweighted GPA.');
  assert.match(await p.getAttribute('#f-gpa', 'aria-describedby'), /f-gpa-err/);
  await p.click('#form-errors a[data-field="f-consent"]');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'f-consent');
  await p.fill('#f-gpa', '3.5');
  assert.equal(await p.$('#f-gpa-err'), null, 'fixing a field clears its message');
  assert.equal(posts, 0);
  await ctx.close();
});

test('a college row starts with no decision and cannot be sent without one', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  let posts = 0;
  await p.route('**/api/submissions', r => { if (r.request().method() === 'POST') posts++; r.continue(); });
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  assert.equal(await p.inputValue('#cd-0'), '', 'no decision preselected');
  await p.fill('#f-gpa', '3.6');
  await p.fill('#f-gpa-w', '4.1');
  await p.fill('#cn-0', 'UC Davis');
  await p.check('#f-consent');
  const errors = () => p.$$eval('#form-errors li', l => l.map(x => x.textContent));
  await p.click('#submit-btn');
  assert.deepEqual(await errors(), ['Choose a decision for UC Davis.']);
  assert.equal(await p.textContent('#cd-0-err'), 'Choose a decision for UC Davis.');
  await p.fill('#f-sat', '9999');
  await p.selectOption('#cd-0', 'Accepted');
  await p.click('#submit-btn');
  assert.deepEqual(await errors(), ['SAT score must be between 400 and 1600.']);
  await p.fill('#f-sat', '');
  await addRow(p);
  await p.fill('#cn-1', 'uc davis');
  await p.selectOption('#cd-1', 'Rejected');
  await p.fill('#f-apps', '1');
  await p.click('#submit-btn');
  assert.deepEqual(await errors(), ["You've entered 2 colleges, more than the 1 you applied to.", 'uc davis is already on your list. Remove one of them.']);
  assert.equal(posts, 0);
  await ctx.close();
});

test('the same college under another name is caught on the second card', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  await p.fill('#f-gpa', '3.6');
  await p.fill('#f-gpa-w', '4.1');
  await p.fill('#cn-0', 'SJSU');
  await p.selectOption('#cd-0', 'Accepted');
  await addRow(p);
  await p.fill('#cn-1', 'San Jose State');
  await p.selectOption('#cd-1', 'Rejected');
  await p.check('#f-consent');
  await p.click('#submit-btn');
  const msg = 'San Jose State is the same college as SJSU, already on your list. Remove one of them.';
  assert.deepEqual(await p.$$eval('#form-errors li', l => l.map(x => x.textContent)), [msg]);
  assert.equal(await p.textContent('#cn-1-err'), msg);
  await ctx.close();
});

test('the form leads with every college; the round starts as Not sure and is sent as null', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  let posted = null;
  await p.route('**/api/submissions', r => {
    if (r.request().method() !== 'POST') return r.continue();
    posted = r.request().postDataJSON();
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"inserted":1}' });
  });
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  assert.equal(await p.textContent('.form-lead'), 'Add every college you applied to *');
  const top = sel => p.$eval(sel, e => e.getBoundingClientRect().top);
  assert.ok(await top('#cr-0') < 844, 'first college card on the first screen');
  assert.ok(await top('#cr-0') < await top('#f-gpa'), 'colleges before profile questions');
  assert.ok(await top('#f-gpa') < await top('#f-sat'), 'GPA before the optional details');
  assert.match(await p.textContent('label[for="f-apps"]'), /Optional/);
  assert.equal(await p.inputValue('#cat-0'), '', 'no round preselected');
  await p.fill('#cn-0', 'UC Davis');
  await p.selectOption('#cd-0', 'Accepted');
  await p.fill('#f-gpa', '3.6');
  await p.fill('#f-gpa-w', '4.1');
  await p.check('#f-consent');
  await p.click('#submit-btn');
  await p.waitForFunction(() => localStorage.getItem('cr_submitted') === '1');
  assert.equal(posted.colleges[0].decision_type, null);
  await ctx.close();
});

test('progress counts different colleges, not rows', async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  await p.fill('#f-apps', '2');
  await p.fill('#cn-0', 'SJSU');
  await addRow(p);
  await p.fill('#cn-1', 'San Jose State');
  assert.equal(await p.textContent('#apps-progress'), '1 of 2 entered. One college is listed twice.');
  await p.fill('#cn-1', 'UC Davis');
  assert.equal(await p.textContent('#apps-progress'), 'All 2 entered.');
  await ctx.close();
});

test('an unsaved draft survives leaving the form and coming back', async () => {
  const ctx = await browser.newContext();
  await ctx.addInitScript(sid => { localStorage.setItem('cr_sid', sid); localStorage.setItem('cr_submitted', '1'); }, SID);
  const p = await ctx.newPage();
  let gets = 0;
  await p.route(`**/api/submissions/${SID}`, r => { gets++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 1, gpa: 3.2, grad_year: 2026, college_name: 'Gavilan', decision: 'Accepted' }]) }); });
  await p.goto(h.baseUrl + '/?page=submit');
  await p.waitForFunction(() => document.getElementById('cn-0').value === 'Gavilan');
  assert.equal(gets, 1);
  assert.equal(await p.isVisible('#draft-note'), false);
  await p.fill('#f-gpa', '3.9');
  await openRows(p);
  await addRow(p);
  await p.fill('#cn-1', 'UC Davis');
  await p.click('#nav-results');
  await p.waitForSelector('#page-results.active');
  await p.click('#nav-submit');
  await p.waitForSelector('#page-submit.active');
  assert.equal(gets, 1, 'the saved copy is not reloaded over the draft');
  assert.equal(await p.inputValue('#f-gpa'), '3.9');
  assert.equal(await p.inputValue('#cn-1'), 'UC Davis');
  assert.ok(await p.isVisible('#draft-note'));
  await ctx.close();
});

test('an older entry saved without a decision loads as "Choose a decision", not Accepted', async () => {
  const ctx = await browser.newContext();
  await ctx.addInitScript(sid => { localStorage.setItem('cr_sid', sid); }, SID);
  const p = await ctx.newPage();
  await p.route(`**/api/submissions/${SID}`, r => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: 1, ...EXPECTED_ROW, college_name: 'UC Davis', decision: null, decision_type: 'RD', school_type: 'University', session_id: SID }]) }));
  await p.goto(h.baseUrl + '/?page=submit');
  await p.waitForFunction(() => document.getElementById('submit-btn').textContent === 'Update Submission');
  assert.equal(await p.inputValue('#cn-0'), 'UC Davis');
  assert.equal(await p.inputValue('#cd-0'), '');
  await ctx.close();
});

test('college cards: numbered, keyboard suggestions, details summary and progress', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  await addRow(p);
  assert.deepEqual(await p.$$eval('.college-num', n => n.map(x => x.textContent)), ['College 1', 'College 2']);
  assert.equal(await p.$eval('#cd-1', e => e.labels[0].textContent), 'Decision');
  assert.equal(await p.$eval('#cat-1', e => e.labels[0].textContent), 'Application round');
  assert.equal(await p.isVisible('#en-0'), false, 'extras start under Optional details');
  // Arrow Down highlights a suggestion, Enter picks it; the field never loses focus.
  await p.click('#cn-0');
  await p.keyboard.type('SJSU');
  await p.waitForSelector('#sug-0 [role="option"]');
  assert.equal(await p.getAttribute('#cn-0', 'aria-expanded'), 'true');
  await p.keyboard.press('ArrowDown');
  const active = await p.getAttribute('#cn-0', 'aria-activedescendant');
  assert.equal(await p.getAttribute('#' + active, 'aria-selected'), 'true');
  await p.keyboard.press('Enter');
  assert.equal(await p.inputValue('#cn-0'), 'San Jose State');
  assert.equal(await p.getAttribute('#cn-0', 'aria-expanded'), 'false');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'cn-0');
  // A community college typed by name is marked as one, and the closed section says so.
  await p.fill('#cn-1', 'Gavilan');
  await p.keyboard.press('Tab');
  assert.equal(await p.inputValue('#st-1'), 'Community');
  assert.equal(await p.textContent('#cr-1 .college-more summary'), 'Optional details: Community college');
  await p.fill('#f-apps', '9');
  assert.equal(await p.textContent('#apps-progress'), '2 of 9 entered. You can submit now and add the rest when decisions arrive.');
  await p.click('#cr-0 .college-row-remove');
  await p.waitForFunction(() => document.querySelectorAll('.college-row').length === 1);
  assert.deepEqual(await p.$$eval('.college-num', n => n.map(x => x.textContent)), ['College 1']);
  assert.equal(await p.textContent('#apps-progress'), '1 of 9 entered. You can submit now and add the rest when decisions arrive.');
  await ctx.close();
});

test('the composer sends exactly what the rows send', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  await ctx.addInitScript(sid => { localStorage.setItem('cr_sid', sid); }, SID);
  const p = await ctx.newPage();
  let posted = null;
  await p.route(`**/api/submissions/${SID}`, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await p.route('**/api/submissions', r => {
    if (r.request().method() !== 'POST') return r.continue();
    posted = r.request().postDataJSON();
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, inserted: posted.colleges.length }) });
  });
  await p.goto(h.baseUrl + '/?page=submit');
  await p.waitForSelector('#cmp-name');
  await p.fill('#f-gpa', '3.6'); await p.fill('#f-gpa-w', '4.1'); await p.fill('#f-sat', '1250'); await p.fill('#f-rank', '40');
  await p.selectOption('#f-essay', '3'); await p.fill('#f-major', 'Biology'); await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  await p.fill('#f-ecs', 'Synthetic robotics club\nChoir'); await p.check('#f-first-gen'); await p.fill('#f-apps', '3');
  // Keyboard: type, Enter takes the sure match, a number picks the decision.
  await p.click('#cmp-name'); await p.keyboard.type('UC Davis'); await p.keyboard.press('Enter');
  await p.keyboard.press('1'); await p.selectOption('#cmp-round', 'RD'); await p.click('#cmp-add');
  // Escape keeps the name as typed rather than the suggested "Gavilan College".
  await p.click('#cmp-name'); await p.keyboard.type('Gavilan'); await p.keyboard.press('Escape'); await p.keyboard.press('Enter');
  await p.keyboard.press('3'); await p.selectOption('#cmp-round', 'EA'); await p.click('#cmp-add');
  assert.equal(await p.textContent('#cmp-tally'), '2 colleges: 1 accepted, 1 rejected');
  assert.equal(await p.isVisible('#cn-0'), false, 'added colleges fold to one line');
  // The same college under another name is refused, with a way to edit it.
  await p.click('#cmp-name'); await p.keyboard.type('UC Davis'); await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.keyboard.press('2'); await p.keyboard.press('Enter');
  assert.match(await p.textContent('#cmp-msg'), /^UC Davis is already on your list/);
  await p.fill('#cmp-name', '');
  // Extras live behind Edit.
  await p.click('#cr-0 [data-cr="edit"]'); await p.$eval('#cr-0 .college-more', d => { d.open = true; }); await p.check('#en-0'); await p.click('#cr-0 .cr-done');
  await p.click('#cr-1 [data-cr="edit"]'); assert.equal(await p.inputValue('#st-1'), 'Community');
  await p.$eval('#cr-1 .college-more', d => { d.open = true; }); await p.check('#sc-1'); await p.click('#cr-1 .cr-done');
  assert.equal(await p.textContent('#cr-0 .cr-name small'), 'Regular Decision · Enrolling');
  await p.check('#f-consent'); await p.click('#submit-btn');
  await p.waitForFunction(() => localStorage.getItem('cr_submitted') === '1');
  posted.colleges.forEach((row, i) => assert.deepEqual(row, { ...EXPECTED_ROW, ...EXPECTED_COLLEGES[i], session_id: SID }));
  assert.equal(await p.evaluate(() => localStorage.getItem('cr_form_draft')), null, 'saving clears the draft');
  await ctx.close();
});

test('the composer can mark a college enrolling, scholarship or recruited, and they land on its own row', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  await ctx.addInitScript(sid => { localStorage.setItem('cr_sid', sid); }, SID);
  const p = await ctx.newPage();
  await p.route(`**/api/submissions/${SID}`, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await p.goto(h.baseUrl + '/?page=submit');
  await p.waitForSelector('#cmp-name');
  assert.equal(await p.$eval('#cmp-more', d => d.open), false, 'optional, and closed to start');
  await p.click('#cmp-name'); await p.keyboard.type('UC Davis'); await p.keyboard.press('Enter'); await p.keyboard.press('1');
  await p.click('#cmp-more summary'); await p.check('#cmp-more [data-flag="sp"]'); await p.check('#cmp-more [data-flag="sc"]');
  await p.click('#cmp-add');
  assert.deepEqual([await p.isChecked('#en-0'), await p.isChecked('#sc-0'), await p.isChecked('#sp-0')], [false, true, true]);
  assert.equal(await p.textContent('#cr-0 .cr-name small'), 'Scholarship · Recruited');
  assert.equal(await p.$eval('#cmp-more', d => d.open), false, 'closes again for the next college');
  assert.deepEqual(await p.$$eval('#cmp-more input', i => i.map(x => x.checked)), [false, false, false], 'and starts clear');
  // The next college doesn't inherit them.
  await p.click('#cmp-name'); await p.keyboard.type('UCLA'); await p.keyboard.press('Enter'); await p.keyboard.press('3'); await p.click('#cmp-add');
  assert.deepEqual([await p.isChecked('#sc-1'), await p.isChecked('#sp-1')], [false, false]);
  await ctx.close();
});

test('a pending college can be updated in one tap, and an interrupted list comes back', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.goto(h.baseUrl + '/?page=submit');
  await p.waitForSelector('#cmp-name');
  for (const [name, key] of [['UC Davis', '4'], ['UC Irvine', '1']]) { await p.click('#cmp-name'); await p.keyboard.type(name); await p.keyboard.press('Enter'); await p.keyboard.press(key); await p.keyboard.press('Enter'); }
  await p.click('#cr-0 .cr-quick [data-cr="Waitlisted"]');
  assert.equal(await p.inputValue('#cd-0'), 'Waitlisted');
  assert.equal(await p.$('#cr-0 .cr-quick'), null, 'no longer pending');
  await p.waitForTimeout(700);
  await p.reload();
  await p.waitForSelector('#draft-note:not([hidden])');
  assert.match(await p.textContent('#draft-note'), /unsaved changes .* \(2 colleges\)/);
  await p.click('[data-draft="restore"]');
  assert.deepEqual(await p.$$eval('#college-inputs .college-row', rs => rs.map(r => r.querySelector('[id^=cn-]').value + ':' + r.querySelector('[id^=cd-]').value)), ['UC Davis:Waitlisted', 'UC Irvine:Accepted']);
  await ctx.close();
});

module.exports = { driveForm, EXPECTED_ROW, EXPECTED_COLLEGES };

// Operator decision 2026-12-06: weighted GPA is optional. A blank one is sent
// as null, loads back blank, and every view leaves it out instead of reading
// it as zero. Runs against the harness's own temporary database.
test('weighted GPA is optional, and a blank one is never treated as zero anywhere', async () => {
  const NAME = 'Synthetic Blankweight College';
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { if (!localStorage.getItem('cr_sid')) localStorage.setItem('cr_sid', 'synthetic-noweighted-0001'); localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
  const p = await ctx.newPage();
  const posts = [];
  p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/submissions')) posts.push(r.postDataJSON()); });
  await p.goto(h.baseUrl + '/?page=submit');
  await rowsReady(p);
  assert.match(await p.textContent('label[for="f-gpa-w"]'), /Optional/);
  assert.equal(await p.$('label[for="f-gpa-w"] .req'), null, 'no required mark');
  await p.fill('#f-gpa', '3.40');
  await p.fill('#cn-0', NAME);
  await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  await p.selectOption('#cd-0', 'Accepted');
  await p.check('#f-consent');
  await p.click('#submit-btn');
  await p.waitForFunction(() => localStorage.getItem('cr_submitted') === '1');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].colleges[0].gpa_weighted, null, 'blank is sent as null, not 0');

  // Editing: the blank loads back blank, and saving again keeps it null.
  await p.waitForSelector('#page-results.active');
  await p.click('#nav-submit');
  await p.waitForFunction(() => document.getElementById('submit-btn').textContent === 'Update Submission');
  assert.equal(await p.inputValue('#f-gpa-w'), '');
  await p.click('#submit-btn');
  await p.waitForFunction(n => n === 2, posts.length, { polling: 100 }).catch(() => {});
  await p.waitForSelector('#page-results.active');
  assert.equal(posts.length, 2);
  assert.equal(posts[1].colleges[0].gpa_weighted, null);

  // Student profile: a dash, not 0.00.
  await p.goto(h.baseUrl + '/?view=students&find=' + encodeURIComponent('Blankweight'));
  await p.waitForSelector('.e-num');
  const nums = await p.$$eval('.e-nums', l => l.map(x => x.textContent));
  assert.equal(nums.length, 1);
  assert.match(nums[0], /–\s*Weighted/);
  assert.doesNotMatch(nums[0], /0\.00/);
  // Sorting by weighted GPA, lowest first: blanks go last, not first as zeros would.
  await p.goto(h.baseUrl + '/?view=students&by=weighted&dir=asc');
  await p.waitForSelector('.e-nums');
  assert.doesNotMatch(await p.textContent('.e-nums'), /–\s*Weighted/, "first profile has a weighted GPA");

  // Weighted chart: the college has no weighted value, so it isn't plotted.
  await p.goto(h.baseUrl + '/?chart=gpa&q=' + encodeURIComponent('Blankweight'));
  await p.waitForSelector('#chart-main .chart-empty');
  assert.equal(await p.$$eval('#chart-main .c-row:not(.c-axis)', l => l.length), 0);
  assert.match(await p.textContent('#chart-main .chart-empty'), /don't include a weighted GPA/);
  await p.click('#chart-main [data-action="chart-uw"]');
  await p.waitForSelector('#chart-main .c-row:not(.c-axis)');
  assert.match(await p.textContent('#chart-main'), /Blankweight/, 'on the unweighted axis it is plotted');

  // College details: the unweighted GPA is listed, the weighted row isn't.
  await p.goto(h.baseUrl + '/?college=' + encodeURIComponent(NAME));
  await p.waitForSelector('.modal-rate');
  const facts = await p.textContent('#college-modal-content');
  assert.match(facts, /Unweighted GPA/);
  assert.doesNotMatch(facts, /Weighted GPA\s*0/);

  // Compare: beside a college with weighted GPAs, this one shows a dash.
  await p.click('[data-compare-with]');
  await p.waitForSelector('.cmp-table');
  await p.selectOption('#cmp-b', { label: 'San Jose State' }).catch(async () => {
    const opt = await p.$$eval('#cmp-b option', o => o.map(x => x.textContent).find(t => /San Jose/.test(t)));
    await p.selectOption('#cmp-b', { label: opt });
  });
  await p.waitForFunction(() => document.querySelectorAll('.cmp-table thead th').length >= 2);
  const row = await p.$$eval('.cmp-table tbody tr', l => l.map(r => [...r.children].map(c => c.textContent.trim())).find(c => /^Weighted GPA/.test(c[0])));
  assert.ok(row, 'Compare has a weighted GPA row');
  const col = (await p.$$eval('.cmp-table thead th', l => l.map(x => x.textContent))).findIndex(t => t.includes('Blankweight')) + 1;
  assert.equal(row[col], '–');
  await ctx.close();
});
