// Browser tests for the read-only results surfaces, run against the local
// harness (real nginx + real API + synthetic data). Uses the system Chrome.
//   cd tests/browser && npm install && npm test
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { start } = require('./harness');
// Text size and theme live in the header's "Aa" menu (since Dec 6): open it, then press.
const display = async (p, sel) => { if (!(await p.isVisible(sel))) await p.click('#display-btn'); await p.click(sel); };
const { LONG_NAME } = require('../fixtures/synthetic-results');

let h, browser;
before(async () => {
  h = await start();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
});
after(async () => { await browser?.close(); await h?.stop(); });

// A fresh context per test: empty localStorage, so no saved theme or
// acknowledgement leaks between tests. The stats notice is pre-acknowledged
// unless a test is about the notice itself.
async function page(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 }, reducedMotion: opts.reducedMotion || 'reduce' });
  if (!opts.showNotice) await ctx.addInitScript(() => { try { localStorage.setItem('cr_stats_disclaimer_ack', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(h.baseUrl + (opts.path || '/'));
  if (opts.wait !== false) await p.waitForSelector('#chart-main svg, #chart-main .chart-empty', { state: 'attached' });
  return p;
}
const statsText = p => p.$eval('#stats-inline', el => el.textContent);
// Kinds of school sit behind "Get more precise" (Dec 2026); open it first.
async function pickSchools(p, key) {
  if (!(await p.isVisible('#college-filter-bar'))) await p.click('#slm-toggle');
  await p.click(`[data-schools="${key}"]`);
}
const active = p => p.evaluate(() => {
  const a = document.activeElement;
  return a ? (a.id || a.dataset.focusKey || a.dataset.schools || a.dataset.decision || a.textContent.trim().slice(0, 40)) : null;
});

describe('theme and text size keep the current view (audit F19)', () => {
  test('toggling theme with UCs selected keeps UC statistics', async () => {
    const p = await page();
    const allStats = await statsText(p);
    await pickSchools(p, 'UCs');
    const ucStats = await statsText(p);
    assert.notEqual(ucStats, allStats, 'fixture should make UC stats differ from all-school stats');
    await display(p, '#theme-toggle');
    assert.equal(await p.getAttribute('html', 'data-theme'), 'dark');
    assert.equal(await statsText(p), ucStats, 'statistics changed when only the theme changed');
    assert.equal(await p.textContent('#stats-heading'), 'At a glance: UCs');
    await display(p, '#theme-toggle');
    assert.equal(await statsText(p), ucStats);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('every filter survives theme and text-size changes, including the URL', async () => {
    const p = await page({ path: '/?schools=CSUs&chart=sat&q=state&sort=going&decision=Accepted' });
    await p.fill('#slm-gpa', '3.4');
    await p.waitForSelector('.slm-chip[data-slm-remove="gpa"]');
    const snap = async () => ({
      url: new URL(p.url()).search,
      pressed: await p.$eval('[data-schools][aria-pressed="true"]', b => b.dataset.schools),
      metric: await p.$eval('[data-metric][aria-pressed="true"]', b => b.dataset.metric),
      search: await p.inputValue('#college-search'),
      sort: await p.inputValue('#chart-sort'),
      legend: await p.$$eval('#legend [aria-pressed="true"]', b => b.map(x => x.dataset.decision)),
      chips: await p.$$eval('.slm-chip', c => c.map(x => x.textContent)),
      cols: await p.$$eval('#chart-main .c-name[data-col]', t => t.map(x => x.textContent)),
      stats: await statsText(p),
      entries: await p.$eval('#entries', e => e.textContent),
    });
    const before = await snap();
    assert.equal(before.pressed, 'CSUs');
    assert.equal(before.metric, 'sat');
    assert.equal(before.sort, 'going');
    assert.ok(!/3\.4/.test(before.url), 'a student\'s own GPA never goes in the URL');
    assert.deepEqual(before.legend, ['Accepted']);
    assert.deepEqual(before.chips, ['CSUs', 'GPA 3.10 to 3.70'], 'the kind of school is a chip too');
    await display(p, '#theme-toggle');
    assert.deepEqual(await snap(), before);
    await display(p, '#text-bigger');
    assert.deepEqual(await snap(), before);
    await display(p, '#text-smaller');
    await display(p, '#text-smaller');
    assert.deepEqual(await snap(), before);
    await p.context().close();
  });

  test('theme and text size keep the existing preference keys', async () => {
    const p = await page();
    await display(p, '#theme-toggle');
    await display(p, '#text-bigger');
    const ls = await p.evaluate(() => ({ ...localStorage }));
    assert.equal(ls.cr_theme, 'dark');
    assert.equal(ls.cr_textsize, '1.3');
    assert.ok(ls.cr_sid, 'browser ID still created under the same key');
    await p.context().close();
  });
});

describe('keyboard, names and states', () => {
  test('skip link is first, works, and nav is real links with current state', async () => {
    const p = await page();
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.className), 'skip-link');
    await p.keyboard.press('Enter');
    assert.equal(await active(p), 'main-content');
    const nav = await p.$$eval('nav a.nav-link', a => a.map(x => [x.getAttribute('href'), x.getAttribute('aria-current')]));
    assert.deepEqual(nav, [['/', 'page'], ['/?view=students', null], ['/?view=numbers', null], ['/?page=submit', null]]);
    assert.deepEqual(await p.$$eval('h1', h => h.filter(x => x.offsetParent).map(x => x.textContent)), ['Live Oak Class of 2026 college results']);
    await p.focus('#nav-submit');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#page-submit.active');
    assert.equal(await p.getAttribute('#nav-submit', 'aria-current'), 'page');
    assert.equal(new URL(p.url()).search, '?page=submit');
    assert.equal(await active(p), 'main-content');
    assert.ok(await p.$eval('#page-results', el => getComputedStyle(el).display === 'none'), 'inactive view hidden');
    assert.equal(await p.$$eval('h1', h => h.filter(x => x.offsetParent).length), 1, 'one visible h1 on the form too');
    await p.context().close();
  });

  test('category buttons expose pressed state and keep focus', async () => {
    const p = await page();
    await p.click('#slm-toggle');
    await p.focus('[data-schools="UCs"]');
    await p.keyboard.press('Enter');
    assert.equal(await p.getAttribute('[data-schools="UCs"]', 'aria-pressed'), 'true');
    assert.equal(await p.getAttribute('[data-schools="All"]', 'aria-pressed'), 'false');
    assert.equal(await active(p), 'UCs');
    await p.context().close();
  });

  test('chart: one Tab stop, arrows move, Enter opens a named dialog, focus returns', async () => {
    const p = await page();
    const stops = await p.$$eval('#chart-main [tabindex="0"]', n => n.length);
    assert.equal(stops, 1, 'exactly one chart element in the Tab order');
    await p.focus('#chart-main .c-name[tabindex="0"]');
    const first = await active(p);
    await p.keyboard.press('ArrowDown');
    const second = await active(p);
    assert.notEqual(first, second);
    assert.equal(await p.$$eval('#chart-main [tabindex="0"]', n => n.length), 1);
    const label = await p.evaluate(() => document.activeElement.getAttribute('aria-label'));
    assert.match(label, /\d+ applications?: .*Open details$/);
    await p.keyboard.press('Enter');
    await p.waitForSelector('#college-modal.open');
    const dlg = await p.$eval('#college-modal .modal', m => ({ role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), name: document.getElementById(m.getAttribute('aria-labelledby')).textContent }));
    assert.equal(dlg.role, 'dialog');
    assert.equal(dlg.modal, 'true');
    assert.ok(dlg.name.length > 0);
    assert.equal(await active(p), 'college-modal-title');
    assert.ok(new URL(p.url()).searchParams.get('college'));
    assert.equal(await p.evaluate(() => document.querySelector('main').hasAttribute('inert')), true);
    assert.equal(await p.evaluate(() => document.body.style.overflow), 'hidden');
    // Focus stays inside while tabbing
    for (let i = 0; i < 6; i++) {
      await p.keyboard.press('Tab');
      assert.ok(await p.evaluate(() => !!document.activeElement.closest('#college-modal')));
    }
    await p.keyboard.press('Escape');
    await p.waitForSelector('#college-modal:not(.open)', { state: 'attached' });
    assert.equal(await active(p), second, 'focus back on the college that opened it');
    assert.equal(await p.evaluate(() => document.body.style.overflow), '');
    assert.equal(await p.evaluate(() => document.querySelector('main').hasAttribute('inert')), false);
    assert.equal(new URL(p.url()).searchParams.get('college'), null);
    await p.context().close();
  });

  test('chart marks: Right arrow reaches a mark, its details show, Escape hides them', async () => {
    const p = await page();
    await p.focus('#chart-main .c-name[tabindex="0"]');
    const name = await active(p);
    await p.keyboard.press('ArrowRight');
    assert.match(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), /unweighted GPA \d/);
    assert.equal(await p.$eval('#dot-tooltip', t => getComputedStyle(t).display), 'block');
    assert.match(await p.textContent('#dot-tooltip'), /GPA \d\.\d\d/);
    await p.keyboard.press('Escape');
    assert.equal(await p.$eval('#dot-tooltip', t => getComputedStyle(t).display), 'none');
    assert.equal(await active(p), name);
    await p.context().close();
  });

  test('decision buttons toggle, keep focus, and list only colleges with that decision', async () => {
    const p = await page();
    const total = await p.textContent('#chart-col-count');
    await p.click('#legend [data-decision="Rejected"]');
    assert.equal(await p.getAttribute('#legend [data-decision="Rejected"]', 'aria-pressed'), 'true');
    assert.equal(await active(p), 'Rejected');
    assert.notEqual(await p.textContent('#chart-col-count'), total);
    const every = await p.$$eval('#chart-main .c-row[data-key]', rows => rows.every(r => r.querySelector('.d-Rejected')));
    assert.ok(every, 'every listed college has a rejection');
    await p.click('#legend [data-decision="Rejected"]');
    assert.equal(await p.textContent('#chart-col-count'), total);
    await p.context().close();
  });

  test('Colleges, Numbers and Students are links with one visible view, and Back works', async () => {
    const p = await page();
    // Statistics has two sections (At a glance, then the figures); one view at a time.
    const visible = () => p.$$eval('[data-in]', n => [...new Set(n.filter(x => x.offsetParent).map(x => x.dataset.in))]);
    assert.deepEqual(await visible(), ['colleges']);
    await p.click('.nav-link[data-view="numbers"]');
    assert.deepEqual(await visible(), ['numbers']);
    assert.equal(await p.getAttribute('.nav-link[data-view="numbers"]', 'aria-current'), 'page');
    assert.equal(await p.getAttribute('#nav-results', 'aria-current'), null);
    assert.equal(await active(p), 'results-title');
    await p.click('.nav-link[data-view="students"]');
    assert.equal(new URL(p.url()).search, '?view=students');
    assert.ok(await p.isVisible('#slm-toggle'), 'school category (in Filters) stays available in every view');
    await p.goBack();
    assert.deepEqual(await visible(), ['numbers']);
    await p.click('#nav-submit');
    await p.waitForSelector('#page-submit.active');
    assert.equal(await p.$$eval('.nav-link[aria-current]', n => n.map(x => x.id).join()), 'nav-submit');
    await p.click('.nav-link[data-view="students"]');
    await p.waitForSelector('#page-results.active');
    assert.deepEqual(await visible(), ['students']);
    assert.equal(new URL(p.url()).search, '?view=students');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('"You" on the axis is a slider: arrow keys and dragging set the same filter', async () => {
    const p = await page();
    assert.equal(await p.getAttribute('.c-you', 'aria-valuetext'), 'Not set');
    await p.focus('.c-you');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.inputValue('#slm-gpa'), '3.20');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.inputValue('#slm-gpa'), '3.25');
    assert.equal(await active(p), 'you', 'focus stays on the slider');
    const b = await p.locator('.c-you').boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2 - 120, b.y + b.height / 2, { steps: 5 });
    await p.mouse.up();
    const v = +(await p.inputValue('#slm-gpa'));
    assert.ok(v < 3.25 && v > 1, 'dragged to ' + v);
    assert.equal(await p.$$eval('.slm-chip', c => c.length), 1);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });
});

describe('slider, sorting and question box (Dec 6 feedback)', () => {
  const drag = async (p, dx) => {
    const b = await p.locator('.c-you').boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 4 });
    await p.mouse.up();
  };

  test('one click on a set "You" turns it off', async () => {
    const p = await page();
    await drag(p, -60);
    assert.equal(await p.$$eval('.slm-chip', c => c.length), 1);
    await p.click('.c-you');
    assert.equal(await p.inputValue('#slm-gpa'), '');
    assert.equal(await p.$$eval('.slm-chip', c => c.length), 0);
    assert.equal(await p.getAttribute('.c-you', 'aria-valuetext'), 'Not set');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('a dragged value stays on Colleges; a typed one follows to other tabs', async () => {
    const p = await page();
    await drag(p, -60);
    await p.click('.nav-link[data-view="students"]');
    assert.equal(await p.inputValue('#slm-gpa'), '');
    assert.equal(await p.textContent('#entries-heading'), 'Every student');
    await p.click('.nav-link[data-view="colleges"]');
    await p.fill('#slm-gpa', '3.5');
    await p.press('#slm-gpa', 'Enter');
    await drag(p, -20);
    await p.click('.nav-link[data-view="students"]');
    assert.notEqual(await p.inputValue('#slm-gpa'), '');
    assert.match(await p.textContent('#entries-heading'), /in your range/);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('equal GPAs are ordered by weighted GPA, in the same direction', async () => {
    const p = await page({ path: '/?view=students&by=gpa' });
    const check = async sign => {
      const rows = await p.evaluate(() => studentsInView(viewRows()).map(g => [numOf(g, 'gpa'), numOf(g, 'gpa_weighted')]));
      let ties = 0;
      rows.slice(1).forEach(([gpa, w], i) => {
        const [pg, pw] = rows[i];
        if (gpa === null || gpa !== pg) return;
        ties++;
        if (w !== null) assert.ok(pw !== null && (w - pw) * sign >= 0, `${pg}: ${pw} before ${w}`);
      });
      assert.ok(ties > 0, 'fixture has tied GPAs');
    };
    await check(-1);
    await p.click('#stu-dir');
    await check(1);
    await p.context().close();
  });

  test('the question box closes on an outside click or Escape, keeping the draft', async () => {
    const p = await page();
    const open = () => p.$eval('#chat-panel', el => el.classList.contains('open'));
    await p.click('#chat-fab');
    await p.fill('#chat-input', 'draft');
    await p.click('#chat-panel');
    assert.equal(await open(), true);
    await p.click('#results-title');
    assert.equal(await open(), false);
    await p.click('#chat-fab');
    assert.equal(await p.inputValue('#chat-input'), 'draft');
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('Escape');
    assert.equal(await open(), false);
    await p.context().close();
  });
});

describe('one view, with every tool (detail levels removed, Dec 2026)', () => {
  test('no Simple / Detailed / Everything: old links and saved levels still open the full view', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { localStorage.setItem('cr_detail', '1'); localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
    await p.goto(h.baseUrl + '/?detail=1');
    await p.waitForSelector('#chart-main .chart-dot');
    assert.equal(await p.$('#detail, .level, #detail-tip, #view-toggle'), null, 'no level switch, tip or View button');
    assert.equal(await p.getAttribute('html', 'data-detail'), null);
    assert.ok(await p.$$eval('#chart-main .c-row[data-kind="college"]', r => r.length) > 3, 'colleges, not kinds of school');
    for (const sel of ['#compare-open', '#chart-sort', '#legend', '[data-chart-view="table"]', '#slm-toggle']) assert.ok(await p.isVisible(sel), sel);
    assert.equal(await p.isVisible('#college-filter-bar'), false, 'filters start closed');
    await p.click('#slm-toggle');
    assert.equal(await p.getAttribute('#slm-toggle', 'aria-expanded'), 'true');
    for (const sel of ['#college-filter-bar', '#slm-weighted', '#slm-sat', '#slm-major']) assert.ok(await p.isVisible(sel), sel);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.schools), 'All', 'focus moves into the panel');
    assert.deepEqual(p.errors, []);
    await ctx.close();
    const q = await page({ path: '/?schools=UCs' });
    assert.equal(await q.getAttribute('[data-schools="UCs"]', 'aria-pressed'), 'true', 'a shared filter applies without a level');
    assert.match(await q.textContent('#chart-scope'), /UC/);
    await q.context().close();
  });

  test('grouping by kind of school splits into colleges without losing a mark', async () => {
    const p = await page();
    const dots = () => p.$$eval('#chart-main .chart-dot', d => d.map(x => x.dataset.key).sort());
    const more = p.locator('#chart-more');
    if (await more.isVisible() && /more/.test(await more.textContent())) await more.click();
    const before = await dots();
    await p.selectOption('#chart-sort', 'kind');
    assert.equal(new URL(p.url()).searchParams.get('sort'), 'kind');
    const types = await p.$$eval('#chart-main .c-row[data-kind="type"]', r => r.length);
    assert.ok(types >= 3 && types <= 6, 'types: ' + types);
    assert.deepEqual(await dots(), before, 'same marks, grouped');
    const first = p.locator('.is-type .c-name').first();
    assert.equal(await first.getAttribute('aria-expanded'), 'false');
    const n = await p.locator('.is-type').first().locator('.chart-dot').count();
    await first.click();
    assert.equal(await p.locator('.is-type .c-name').first().getAttribute('aria-expanded'), 'true');
    assert.equal(await p.$$eval('.is-kid .chart-dot', d => d.length), n, "the open type's marks are now in its colleges");
    assert.deepEqual(await dots(), before, 'same marks as before');
    assert.equal(await p.evaluate(() => document.activeElement.closest('.c-row').dataset.kind), 'type', 'focus stays on the row');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#college-modal.open');
    await p.keyboard.press('Escape');
    await p.selectOption('#chart-sort', 'apps');
    if (await more.isVisible() && /more/.test(await more.textContent())) await more.click();
    assert.deepEqual(await dots(), before, 'back to colleges');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('Statistics answers each question in plain words, once, above its figures', async () => {
    const p = await page();
    await p.click('.nav-link[data-view="numbers"]');
    assert.ok(await p.isVisible('#summary'));
    assert.ok(await p.isVisible('#stats-inline'));
    assert.match(await p.textContent('#s2'), /^\d+ of \d+$/);
    const leads = await p.$$eval('.stat-lead', n => n.map(x => x.textContent));
    assert.ok(leads.some(t => /going to .* staying in California\./.test(t)), leads.join(' | '));
    assert.equal(new Set(leads).size, leads.length, 'no lead repeats');
    assert.equal(await p.$('#facts'), null, 'the separate "In short" block is gone');
    assert.match(await p.textContent('.stats-close'), /Don't let one data point talk you out of applying somewhere you're excited about\./);
    await p.context().close();
  });

  test('"You" can be dragged on GPA, weighted GPA and SAT; the two GPAs replace each other', async () => {
    const p = await page();
    for (const [metric, id] of [['uw', 'slm-gpa'], ['gpa', 'slm-weighted'], ['sat', 'slm-sat']]) {
      await p.click(`[data-metric="${metric}"]`);
      const b = await p.locator('.c-you').boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2 - 40, b.y + b.height / 2, { steps: 4 });
      await p.mouse.up();
      assert.ok(+(await p.inputValue('#' + id)) > 1, metric);
      const plotted = await p.$$eval('#chart-main .chart-dot', d => d.length);
      assert.ok(plotted > 0);
    }
    assert.equal(await p.inputValue('#slm-gpa'), '', 'unweighted was replaced by weighted');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('counts are of decisions, and say so', async () => {
    const p = await page();
    const legend = await p.textContent('#legend');
    assert.match(legend, /\d+ acceptances/);
    assert.doesNotMatch(legend, /\d+ accepted/i);
    assert.match(await p.textContent('#field-key'), /\d+ acceptances/);
    assert.ok((await p.$$eval('#stu-sort option', o => o.map(x => x.textContent))).includes('Acceptances'));
    await p.context().close();
  });
});

describe('sorting and finding', () => {
  test('every row shows the value it is sorted by', async () => {
    for (const level of ['3']) {
      const p = await page({ path: '/?view=students' });
      for (const [k, label] of [['weighted', 'Weighted'], ['sat', 'SAT'], ['act', 'ACT'], ['applied', 'Applied to'], ['yes', 'Acceptances']]) {
        await p.selectOption('#stu-sort', k);
        const vals = await p.$$eval('.entry-card', (cards, k) => cards.map(c => {
          // The value sits after its label ("Weighted 4.46"), in a sorted cell or a line above the decisions.
          const t = c.querySelector('.e-sortval') || c.querySelector('.e-num.is-sorted');
          if (!t) return null;
          const v = t.querySelector('b') ? t.querySelector('b').textContent : t.textContent.replace(/^\D+/, '');
          const m = k === 'yes' ? t.textContent.match(/(\d+) yes/) : k === 'applied' ? (t.textContent.match(/from (\d+)/) || v.match(/^(\d+)/)) : v.match(/^[\d.]+/);
          return m ? parseFloat(m[1] || m[2] || m[0]) : NaN;
        }), k);
        assert.ok(vals.every(v => v !== null), `${label} shown in every row at level ${level}`);
        const known = vals.filter(v => !isNaN(v));
        assert.deepEqual(known, [...known].sort((a, b) => b - a), `${label} sorted at level ${level}: ${vals}`);
      }
      await p.context().close();
    }
  });


  // Each profile's numbers, by column: GPA, Weighted, SAT (blank shows "–").
  const col = (p, n) => p.$$eval('.entry-card', (c, n) => c.map(x => { const b = x.querySelectorAll('.e-nums .e-num b')[n - 1]; return b ? parseFloat(b.textContent.replace(/[^\d.]/g, '')) : NaN; }), n);
  test('students sort by each column, both ways, with blanks last; the URL keeps it', async () => {
    const p = await page({ path: '/?view=students' });
    await p.click('#entries-more'); await p.click('#entries-more');
    await p.selectOption('#stu-sort', 'gpa');
    let v = await col(p, 1);
    assert.deepEqual(v, [...v].sort((a, b) => b - a));
    assert.equal(await p.textContent('#stu-dir'), 'Highest first');
    await p.click('#stu-dir');
    v = await col(p, 1);
    assert.deepEqual(v, [...v].sort((a, b) => a - b));
    assert.equal(new URL(p.url()).search, '?view=students&by=gpa&dir=asc');
    await p.reload();
    await p.waitForSelector('.entry-card');
    assert.deepEqual(await col(p, 1), v.slice(0, 10));
    for (const dir of ['desc', 'asc']) {
      await p.selectOption('#stu-sort', 'shared');
      await p.selectOption('#stu-sort', 'sat');
      if (dir === 'asc') await p.click('#stu-dir');
      for (let i = 0; i < 5 && await p.isVisible('#entries-more'); i++) await p.click('#entries-more');
      const all = await col(p, 3), known = all.filter(x => !isNaN(x));
      assert.ok(known.length && known.length < all.length, 'fixture has students with and without an SAT');
      assert.ok(all.slice(known.length).every(isNaN), 'students without an SAT come last, ' + dir);
      assert.deepEqual(known, [...known].sort((a, b) => dir === 'desc' ? b - a : a - b));
    }
    assert.equal(await p.$$eval('#stu-sort option', o => o.filter(x => /rank/i.test(x.textContent)).length), 0, 'class rank is not sortable');
    await p.context().close();
  });

  test('students filter by college, outcome and text, together, and clear', async () => {
    const p = await page({ path: '/?view=students' });
    const total = await p.textContent('#entries-sub');
    await p.selectOption('#stu-college', { label: (await p.$$eval('#stu-college option', o => o.map(x => x.textContent))).find(t => /^UC Davis/.test(t)) });
    for (let i = 0; i < 5 && await p.isVisible('#entries-more'); i++) await p.click('#entries-more');
    assert.ok(await p.$$eval('.entry-card', c => c.length && c.every(x => /UC Davis/.test(x.textContent))));
    await p.click('[data-flag="no"]');
    assert.ok(await p.$$eval('.entry-card', c => c.length && c.every(x => x.querySelector('.d-Rejected'))));
    await p.fill('#stu-find', 'zz-nothing');
    assert.match(await p.textContent('#entries'), /No students match/);
    await p.click('#entries [data-action="stu-clear"]');
    assert.equal(await p.textContent('#entries-sub'), total);
    assert.equal(new URL(p.url()).search, '?view=students');
    await p.fill('#stu-find', 'nursing');
    assert.ok(await p.$$eval('.entry-card', c => c.length && c.every(x => /nursing/i.test(x.textContent))));
    await p.context().close();
  });

  test('extracurriculars cannot be searched', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.route('**/api/submissions', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, session_id: 'a', college_name: 'UC Davis', grad_year: 2026, gpa: 3, gpa_weighted: 3, decision: 'Accepted', extracurriculars: 'Synthetic juggling' }]) }));
    await p.goto(h.baseUrl + '/?view=students');
    await p.waitForSelector('.entry-card');
    await p.fill('#stu-find', 'juggling');
    assert.match(await p.textContent('#entries'), /No students match/);
    await ctx.close();
  });

  test('the chart sorts by name, typical GPA and number going', async () => {
    const p = await page();
    const names = () => p.$$eval('#chart-main .c-name[data-col]', n => n.map(x => x.textContent));
    await p.selectOption('#chart-sort', 'name');
    const n = await names();
    assert.deepEqual(n, [...n].sort((a, b) => a.localeCompare(b)));
    assert.equal(new URL(p.url()).searchParams.get('sort'), 'name');
    const typical = () => p.$$eval('#chart-main .c-row[data-key]', r => r.map(x => { const v = [...x.querySelectorAll('.chart-dot')].map(d => +d.dataset.v).sort((a, b) => a - b); return (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2; }));
    await p.selectOption('#chart-sort', 'high');
    let t = await typical();
    assert.deepEqual(t, [...t].sort((a, b) => b - a));
    await p.selectOption('#chart-sort', 'low');
    t = await typical();
    assert.deepEqual(t, [...t].sort((a, b) => a - b));
    await p.context().close();
  });

  test('saved colleges stay in this browser, filter the chart and start a comparison', async () => {
    const p = await page();
    const sent = [];
    p.on('request', r => sent.push(r.url()));
    assert.equal(await p.isVisible('#saved-filter'), false);
    await p.focus('#chart-main .c-name[tabindex="0"]');
    await p.keyboard.press('s');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    await p.keyboard.press('s');
    await p.click('#saved-filter');
    const mine = await p.$$eval('#chart-main .c-name[data-col]', n => n.map(x => x.textContent));
    assert.equal(mine.length, 2);
    assert.deepEqual(sent, []);
    assert.ok(!/saved/.test(p.url()));
    await p.click('#compare-open');
    assert.deepEqual([await p.inputValue('#cmp-a'), await p.inputValue('#cmp-b')].sort(), [...mine].sort());
    await p.keyboard.press('Escape');
    await p.reload();
    await p.waitForSelector('#chart-main svg');
    assert.equal(await p.$$eval('.c-star[aria-pressed="true"]', n => n.length), 2);
    await p.context().close();
  });

  test('college details lead to that college\'s students; numbers link to colleges and majors', async () => {
    const p = await page();
    await p.click('#chart-main .c-name[data-col]');
    await p.waitForSelector('#college-modal.open');
    const name = await p.textContent('#college-modal-title');
    await p.click('[data-students-at]');
    assert.equal(await p.inputValue('#stu-college'), name);
    assert.equal(await p.$('#college-modal.open'), null);
    await p.click('.nav-link[data-view="numbers"]');
    await p.click('#stats-inline [data-open-college]');
    await p.waitForSelector('#college-modal.open');
    await p.keyboard.press('Escape');
    await p.click('#stats-inline [data-major]');
    assert.equal(await p.$$eval('.slm-chip', c => c.length), 1);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });
});

describe('one set of filters for the whole page', () => {
  test('Students like me changes summary, chart, statistics and list together', async () => {
    const p = await page();
    const read = async () => ({ summary: await p.textContent('#summary'), counts: await p.$$eval('.c-count b', n => n.map(x => x.textContent).join()), stats: await statsText(p), list: await p.textContent('#entries-heading') });
    const before = await read();
    await p.fill('#slm-gpa', '3.4');
    await p.waitForSelector('.slm-chip');
    const after = await read();
    for (const k of Object.keys(before)) assert.notEqual(after[k], before[k], k + ' should follow the filter');
    const n = +(await p.textContent('#s0'));
    assert.match(await p.textContent('#slm-status'), new RegExp(`^${n} students? match`));
    assert.equal(await p.textContent('#entries-heading'), `${n} student${n === 1 ? '' : 's'} in your range`);
    assert.ok(await p.$('.c-you'), 'your GPA is marked on the axis');
    // Every plotted (not faint) mark is inside the range
    const vals = await p.$$eval('#chart-main .chart-dot', d => d.map(x => +x.getAttribute('aria-label').match(/GPA ([\d.]+)/)[1]));
    assert.ok(vals.length && vals.every(v => v >= 3.1 - 1e-9 && v <= 3.7 + 1e-9), 'marks outside the range are faint context');
    // Survives a category change, and the chip removes it
    await pickSchools(p, 'UCs');
    assert.deepEqual(await p.$$eval('.slm-chip', c => c.map(x => x.dataset.slmRemove)), ['schools', 'gpa'], 'the kind of school shows as a chip too');
    await pickSchools(p, 'All');
    await p.click('.slm-chip');
    assert.deepEqual(await read(), before);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('out-of-range values are explained and do not filter', async () => {
    const p = await page();
    const before = await p.textContent('#summary');
    await p.fill('#slm-gpa', '4.4');
    await p.waitForFunction(() => /weighted GPA/.test(document.getElementById('slm-status').textContent));
    assert.equal(await p.getAttribute('#slm-gpa', 'aria-invalid'), 'true');
    assert.equal(await p.textContent('#summary'), before);
    await p.context().close();
  });

  test('inputs are labelled, and nothing typed there leaves the browser', async () => {
    const p = await page();
    const sent = [];
    p.on('request', r => sent.push(r.url() + (r.postData() || '')));
    for (const [id, label] of [['slm-gpa', 'Your GPA unweighted, optional'], ['slm-gpa-range', 'GPA range'], ['slm-weighted', 'Weighted GPA'], ['slm-weighted-range', 'Weighted GPA range'], ['slm-sat', 'SAT'], ['slm-sat-range', 'SAT range'], ['slm-major', 'Major']])
      assert.equal(await p.$eval('#' + id, e => e.labels[0].textContent), label);
    await p.fill('#slm-gpa', '3.41');
    await p.click('#slm-toggle');
    await p.fill('#slm-sat', '1234');
    await p.waitForTimeout(600);
    assert.deepEqual(sent, []);
    assert.equal(new URL(p.url()).search, '');
    await p.context().close();
  });
});

describe('counts before percentages', () => {
  test('no percentage is shown for a group smaller than five', async () => {
    const p = await page();
    const all = (await p.$$eval('.stat-panel', n => n.map(x => x.textContent).join('\n'))) + await p.textContent('#summary');
    const small = [...all.matchAll(/(\d+) of (\d+) \((\d+)%\)/g)].filter(m => +m[2] < 5);
    assert.deepEqual(small, []);
    await p.route('**/api/submissions', async r => {
      const all = await (await r.fetch()).json();
      await r.fulfill({ contentType: 'application/json', body: JSON.stringify([...all, { ...all[0], id: 9001, college_name: 'Tiny College', decision: 'Rejected' }, { ...all[1], id: 9002, college_name: 'Tiny College', decision: 'Accepted' }]) });
    });
    await p.goto(h.baseUrl + '/?college=Tiny%20College');
    await p.waitForSelector('#college-modal.open');
    const t = await p.textContent('#college-modal-content');
    assert.match(t, /1 of 2 admitted/);
    assert.doesNotMatch(t, /admitted \(\d+%\)/);
    assert.match(t, /too few/);
    await p.context().close();
  });
});

describe('college names', () => {
  const row = (id, name, extra) => ({ id, session_id: 's' + id, college_name: name, grad_year: 2026, gpa: 3.5, gpa_weighted: 4, decision: 'Accepted', decision_type: 'RD', school_type: 'University', ...extra });
  test('variants merge, different schools do not, "None" is not a college', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    const rows = ['CSUMB', 'Cal State Monterey Bay', 'Cal state university Monterey bay', 'Arizona State', 'University of Arizona', 'San Francisco State', 'University of San Francisco', 'grand canyon university', 'None'].map((n, i) => row(i + 1, n));
    await p.route('**/api/submissions', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) }));
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main svg');
    const names = await p.$$eval('#chart-main .c-name[data-col]', n => n.map(x => x.textContent));
    assert.equal(names.length, 6, names.join(' | '));
    for (const n of ['Arizona State', 'University of Arizona', 'San Francisco State', 'University of San Francisco', 'Grand Canyon University']) assert.ok(names.includes(n), n);
    assert.ok(!names.includes('None'));
    assert.ok((await p.textContent('#entries')).includes('grand canyon university'), 'the student list keeps names as typed');
    await ctx.close();
  });
});

describe('audit 2026-11-25', () => {
  const open = async rows => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    await p.route('**/api/submissions', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) }));
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main svg');
    return p;
  };
  const row = (id, name, extra) => ({ id, session_id: 's' + id, college_name: name, grad_year: 2026, gpa: 3.5, gpa_weighted: 4, decision: 'Accepted', decision_type: 'RD', school_type: 'University', enrolling: 'yes', ...extra });

  test('colleges land in the right category', async () => {
    const p = await open([row(1, 'UCLA')]);
    const dest = n => p.evaluate(x => destOf({ college_name: x, school_type: 'University' }), n);
    for (const n of ['UCLA', 'UCSD', 'UC Davis', 'University of California Berkeley']) assert.equal(await dest(n), 'UC', n);
    for (const n of ['CSUMB', 'SJSU', 'San Diego State', 'Cal Poly SLO']) assert.equal(await dest(n), 'CSU', n);
    for (const n of ['University of Michigan', 'Michigan', 'Arizona State', 'The Ohio state university']) assert.equal(await dest(n), 'Public (out of state)', n);
    for (const n of ['grand canyon university', 'Stanford', 'University of San Francisco']) assert.equal(await dest(n), 'Private 4-year', n);
    for (const n of ['Mission', 'American river college', 'De Anza']) assert.equal(await dest(n), 'Community college', n);
    assert.equal(await p.evaluate(() => isInState({ college_name: 'UCLA' })), true);
    const key = n => p.evaluate(x => canonKey(x), n);
    for (const [a, b] of [['SJSU', 'San Jose State'], ['UCSD', 'UC San Diego'], ['CSUMB', 'Cal State Monterey Bay'], ['Cal Poly San Luis Obispo', 'Cal Poly SLO']]) assert.equal(await key(a), await key(b), a);
    for (const [a, b] of [['CSU Fullerton', 'California State University, Fullerton'], ['CSUF', 'Cal State Fullerton']]) assert.equal(await key(a), await key(b), a);
    // Different schools that only differ in "College", "University" or "Cal State" stay apart.
    for (const [a, b] of [['Boston College', 'Boston University'], ['Fullerton College', 'Cal State Fullerton'], ['Bakersfield College', 'CSU Bakersfield']]) assert.notEqual(await key(a), await key(b), a);
    const rate = n => p.evaluate(x => getAcceptRate(x), n);
    assert.equal(await rate('American river college'), null, 'open-admission college has no borrowed rate');
    assert.equal(await rate('The Ohio state university'), 61);
    await p.context().close();
  });

  test('trade schools are left out of in or out of California', async () => {
    const p = await open([row(1, 'UC Davis'), row(2, 'Pipe trading center', { school_type: 'Trade' })]);
    // Under five students a row gives its count and says it's too few to chart.
    const t = await p.$$eval('.stat-block', b => b.find(x => /California/.test(x.querySelector('h4').textContent)).textContent);
    assert.match(t, /In California(Too few students to chart)?1/); assert.match(t, /Out of state(Too few students to chart)?0/);
    await p.context().close();
  });

  test('quick changes of mind between pages: the last click wins', async () => {
    const p = await page({ reducedMotion: 'no-preference' });
    for (const [first, last, want] of [['#nav-submit', '#nav-results', ['results', 'colleges']], ['#nav-submit', '.nav-link[data-view="students"]', ['results', 'students']], ['#nav-results', '#nav-submit', ['submit', 'students']]]) {
      await p.evaluate(([a, b]) => { document.querySelector(a).click(); document.querySelector(b).click(); }, [first, last]);
      await p.waitForTimeout(700);
      const got = await p.evaluate(() => [currentPage, view]);
      assert.equal(got[0], want[0], `${first} then ${last}`);
      assert.deepEqual(await p.$$eval('.page', n => n.filter(x => getComputedStyle(x).display !== 'none').map(x => x.id)), ['page-' + want[0]]);
      assert.equal(await p.$$eval('.nav-link[aria-current]', n => n.length), 1);
    }
    await p.context().close();
  });

  test('phone: the chart table does not widen the page', async () => {
    const p = await page({ viewport: { width: 390, height: 844 } });
    await p.click('.chart-table-wrap summary');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await p.context().close();
  });

  test('sharing copies the view and nothing personal', async () => {
    const p = await page();
    await p.fill('#slm-gpa', '3.41');
    await p.waitForSelector('.slm-chip');
    await p.evaluate(() => { window.__c = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__c = t; } }, configurable: true }); });
    await pickSchools(p, 'UCs');
    await p.click('[data-action="share-view"]');
    const url = await p.evaluate(() => window.__c);
    assert.match(url, /\?schools=UCs$/);
    assert.match(await p.textContent('.share'), /Link copied/);
    await p.context().close();
  });

  test('dropdowns keep a usable height in every browser (no native appearance)', async () => {
    const p = await page({ path: '/?view=students' });
    for (const id of ['stu-sort', 'stu-college', 'slm-major']) assert.equal(await p.$eval('#' + id, e => getComputedStyle(e).appearance), 'none', id);
    await p.context().close();
  });
});

describe('student list', () => {
  test('pages in tens and moves focus to the first new student', async () => {
    const p = await page({ path: '/?view=students' });
    assert.equal(await p.$$eval('.entry-card', n => n.length), 10);
    await p.click('#entries-more');
    assert.equal(await p.$$eval('.entry-card', n => n.length), 20);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.entry), '10');
    await p.context().close();
  });
});

describe('first paint', () => {
  for (const [w, hgt] of [[1280, 900], [390, 844]]) test(`layout stays put while loading at ${w}px`, async () => {
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt } });
    await ctx.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
    const p = await ctx.newPage();
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main svg');
    await p.waitForTimeout(500);
    const cls = await p.evaluate(() => window.__cls);
    assert.ok(cls < 0.1, 'layout shift ' + cls);
    await ctx.close();
  });
  test('follows the device theme until one is chosen', async () => {
    const ctx = await browser.newContext({ colorScheme: 'dark' });
    const p = await ctx.newPage();
    await p.goto(h.baseUrl + '/');
    assert.equal(await p.getAttribute('html', 'data-theme'), 'dark');
    await display(p, '#theme-toggle');
    await p.reload();
    assert.equal(await p.getAttribute('html', 'data-theme'), 'light');
    await ctx.close();
  });
});

describe('statistics notice (acknowledgement preserved)', () => {
  test('appears on reaching the statistics, ignores Escape and backdrop, Got it persists', async () => {
    const p = await page({ showNotice: true });
    await p.waitForTimeout(200);
    assert.equal(await p.$('#stats-disclaimer-modal.open'), null, 'not shown before the statistics');
    await p.click('.nav-link[data-view="numbers"]');
    await p.waitForSelector('#stats-disclaimer-modal.open');
    assert.equal(await active(p), 'sd-title');
    assert.equal(await p.$eval('#stats-disclaimer-modal .modal', m => document.getElementById(m.getAttribute('aria-labelledby')).textContent), 'A quick note on these numbers');
    await p.keyboard.press('Escape');
    assert.ok(await p.$('#stats-disclaimer-modal.open'), 'Escape must not dismiss the notice');
    await p.mouse.click(5, 5);
    assert.ok(await p.$('#stats-disclaimer-modal.open'), 'backdrop click must not dismiss the notice');
    await p.keyboard.press('Tab');
    assert.equal(await active(p), 'sd-ack');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#stats-disclaimer-modal:not(.open)', { state: 'attached' });
    assert.equal(await p.evaluate(() => localStorage.getItem('cr_stats_disclaimer_ack')), '1');
    assert.equal(await active(p), 'results-title', 'focus goes back to where it was');
    await p.reload();
    await p.waitForSelector('#stats-inline .stat-block');
    await p.waitForTimeout(300);
    assert.equal(await p.$('#stats-disclaimer-modal.open'), null, 'acknowledged notice stays dismissed');
    await p.context().close();
  });
});

describe('scope, empty states, errors', () => {
  test('search with no match explains itself and offers a reset', async () => {
    const p = await page();
    await p.fill('#college-search', 'zz-no-such-college');
    await p.waitForSelector('#chart-main .chart-empty');
    assert.match(await p.textContent('#chart-main .chart-empty p'), /No colleges match “zz-no-such-college”/);
    await p.waitForTimeout(600);
    assert.match(await p.textContent('#chart-status'), /No colleges match/);
    await p.click('[data-action="clear-search"]');
    await p.waitForSelector('#chart-main svg');
    assert.equal(await active(p), 'college-search');
    await p.context().close();
  });

  test('an empty category is distinguished from an empty site', async () => {
    const p = await page();
    await pickSchools(p, 'Ivies');
    assert.match(await p.textContent('#chart-main .chart-empty p'), /No submissions in the Ivies category yet/);
    assert.match(await p.textContent('#entries'), /No Ivies submissions yet/);
    await p.click('.nav-link[data-view="students"]');
    await p.click('#entries [data-action="schools-all"]');
    assert.equal(await p.getAttribute('[data-schools="All"]', 'aria-pressed'), 'true');
    await p.context().close();
  });

  test('request failure, retry with filters kept, malformed response, stale data', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    let mode = 'fail';
    await p.route('**/api/submissions', route => mode === 'fail'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"SQLITE_BUSY: internal detail"}' })
      : mode === 'garbage' ? route.fulfill({ status: 200, contentType: 'text/html', body: '<html>proxy error</html>' })
      : route.continue());
    await p.goto(h.baseUrl + '/?schools=UCs&q=davis');
    await p.waitForSelector('.load-error');
    const msg = await p.textContent('.load-error');
    assert.match(msg, /Couldn't load results\. The server returned an error \(500\)/);
    assert.ok(!msg.includes('SQLITE'), 'no internal error details shown');
    assert.equal(await p.getAttribute('.load-error', 'role'), 'alert');
    mode = 'ok';
    await p.click('[data-action="retry-load"]');
    await p.waitForSelector('#chart-main svg');
    assert.equal(await p.$('.load-error'), null);
    assert.equal(await p.inputValue('#college-search'), 'davis');
    assert.equal(await p.getAttribute('[data-schools="UCs"]', 'aria-pressed'), 'true');
    // Later refresh fails: keep what's on screen, say it's not fresh.
    mode = 'garbage';
    await p.click('#nav-submit');
    await p.waitForSelector('#page-submit.active');
    await p.click('#nav-results');
    await p.waitForSelector('.load-error');
    assert.match(await p.textContent('.load-error'), /Couldn't refresh results\. The server sent a response this page could not read\. Still showing results loaded at/);
    assert.ok(await p.$('#chart-main svg'), 'previous chart still shown');
    await ctx.close();
  });

  test('statistics say what they are based on', async () => {
    const p = await page();
    assert.match(await p.textContent('#stats-scope-note'), /^Based on \d+ students and \d+ applications\. Percentages appear only when at least 5 different students are behind them, so one student with many applications can't make a trend\. Under 30 students a figure can swing a lot by luck, so a "could be" range shows how far\.$/);
    await p.fill('#slm-gpa', '3.4');
    await p.waitForSelector('.slm-chip');
    assert.match(await p.textContent('#stats-scope-note'), /matching GPA 3\.10 to 3\.70/);
    await p.context().close();
  });
});

describe('safe rendering', () => {
  const INERT = `<img src=x onerror="window.__pwned=1">`;
  const rows = [
    { id: 1, session_id: 'g1', college_name: `Evil ${INERT} College`, grad_year: 2026, gpa: 3.5, gpa_weighted: 4.0, sat: 1300, major: `Art"><script>window.__pwned=2</script>`, decision: 'Accepted', decision_type: `RD<b>x</b>`, school_type: 'University' },
    { id: 2, session_id: 'g2', college_name: `Evil ${INERT} College`, grad_year: 2026, gpa: 3.1, gpa_weighted: 3.6, sat: null, major: "Women's & Gender Studies", decision: 'Rejected', decision_type: 'RD', school_type: 'University' },
    { id: 3, session_id: 'g1', college_name: `O'Brien & "Quotes" <Univ>`, grad_year: 2026, gpa: 3.5, gpa_weighted: 4.0, sat: 1300, major: `Art"><script>window.__pwned=2</script>`, decision: 'Waitlisted', decision_type: 'EA', school_type: 'University' },
    { id: 4, session_id: 'g2', college_name: `O'Brien & "Quotes" <Univ>`, grad_year: 2026, gpa: 3.1, gpa_weighted: 3.6, sat: null, major: "Women's & Gender Studies", decision: 'Accepted', decision_type: 'RD', school_type: 'University' },
  ];
  test('injection-like API strings render as literal text everywhere', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    await p.route('**/api/submissions', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }));
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main svg');
    // entries, stats, chart label, tooltip, college details, compare
    assert.ok((await p.textContent('#entries')).includes(`Evil ${INERT} College`));
    assert.ok((await p.textContent('#entries')).includes(`Art"><script>window.__pwned=2</script>`));
    assert.ok((await p.textContent('#stats-inline')).includes(`O'Brien & "Quotes" <Univ>`));
    await p.fill('#slm-gpa', '3.5'); await p.waitForSelector('.slm-chip'); await p.click('.slm-chip');
    await p.click('#chart-main .chart-dot');
    assert.ok((await p.textContent('#dot-tooltip')).includes(`Evil ${INERT} College`) || (await p.textContent('#dot-tooltip')).includes(`O'Brien`));
    await p.keyboard.press('Escape');
    await p.click('#chart-main .c-name[data-col]');
    await p.waitForSelector('#college-modal.open');
    const title = await p.textContent('#college-modal-title');
    assert.ok(title.includes('<'), 'heading shows the literal text');
    await p.keyboard.press('Escape');
    await p.click('#compare-open');
    const opts = await p.$$eval('#cmp-a option', o => o.map(x => x.textContent));
    assert.ok(opts.includes(`O'Brien & "Quotes" <Univ>`));
    assert.ok((await p.textContent('#cmp-result')).includes(`Evil ${INERT} College`));
    // Nothing executed, no element was injected
    assert.equal(await p.evaluate(() => window.__pwned), undefined);
    assert.equal(await p.$$eval('img[src="x"]', n => n.length), 0);
    assert.equal(await p.$$eval('script', n => n.filter(x => /__pwned/.test(x.textContent)).length), 0);
    await p.keyboard.press('Escape');
    // Search text and URL college value are shown literally too
    await p.fill('#college-search', '<i>nothing</i>');
    assert.ok((await p.textContent('#chart-main .chart-empty p')).includes('<i>nothing</i>'));
    assert.equal(await p.$$eval('#chart-main i', n => n.length), 0);
    await ctx.close();
  });
});

describe('layout', () => {
  for (const width of [320, 390, 768, 1280]) {
    test(`no page-level horizontal overflow at ${width}px, comparison of three long names fits`, async () => {
      const p = await page({ viewport: { width, height: 800 } });
      const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.equal(await overflow(), 0, 'results page overflows');
      // On a phone, Compare starts from a college's details (since Dec 6).
      if (await p.isVisible('#compare-open')) await p.click('#compare-open');
      else { await p.click('#chart-main .c-row[data-kind="college"] .c-name'); await p.click('#college-modal [data-compare-with]'); }
      await p.selectOption('#cmp-a', LONG_NAME);
      await p.selectOption('#cmp-b', "Saint Mary's College of California");
      await p.selectOption('#cmp-c', 'Texas A&M');
      const cols = await p.$$eval('#cmp-result .cmp-col', c => c.length);
      assert.equal(cols, 3);
      const fit = await p.evaluate(() => {
        const m = document.querySelector('#compare-modal .modal');
        return { scroll: m.scrollWidth, client: m.clientWidth, cols: [...m.querySelectorAll('.cmp-col')].map(c => c.getBoundingClientRect().right <= m.getBoundingClientRect().right + 0.5) };
      });
      assert.ok(fit.scroll <= fit.client, `dialog content ${fit.scroll}px wider than dialog ${fit.client}px`);
      assert.ok(fit.cols.every(Boolean), 'a college column extends past the dialog');
      assert.equal(await overflow(), 0, 'page overflows with comparison open');
      const close = await p.$eval('#compare-modal .modal-close', b => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= innerWidth; });
      assert.ok(close, 'close button reachable and at least 44px');
      fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
      await p.screenshot({ path: path.join(__dirname, 'screenshots', `compare-${width}.png`) });
      await p.context().close();
    });
  }

  test('reflow at 640 and 320 CSS px (approximates 200%/400% zoom of a 1280px window; not real zoom)', async () => {
    for (const w of [640, 320]) {
      const p = await page({ viewport: { width: w, height: Math.round(900 * w / 1280) } });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `overflow at ${w}`);
      // A 1280×900 window at 200%/400% is under 500px tall: the filter bar scrolls away instead of covering it.
      assert.equal(await p.$eval('#filters', n => getComputedStyle(n).position), 'static');
      await p.context().close();
    }
  });

  test('reduced motion turns off decorative animation', async () => {
    const p = await page({ reducedMotion: 'reduce', path: '/' });
    const anim = await p.evaluate(() => ['.modal', '#chat-panel'].map(s => getComputedStyle(document.querySelector(s)).animationName));
    assert.deepEqual(anim, ['none', 'none']);
    await p.click('[data-metric="gpa"]');
    assert.equal(await p.evaluate(() => document.getAnimations().filter(a => a.effect.getTiming().duration > 1).length), 0, 'chart does not animate');
    await p.context().close();
  });
});

describe('question panel', () => {
  test('labelled, explains where messages go, keyboard open/close, unchanged payload', async () => {
    const p = await page();
    let sent = null;
    await p.route('**/api/questions', r => { sent = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"id":1}' }); });
    await p.focus('#chat-fab');
    await p.keyboard.press('Enter');
    assert.equal(await p.getAttribute('#chat-fab', 'aria-expanded'), 'true');
    assert.equal(await active(p), 'chat-input');
    assert.equal(await p.$eval('#chat-input', i => i.labels[0].textContent), 'Your question');
    assert.match(await p.textContent('#chat-msgs'), /people who run this site.*no reply/s);
    await p.keyboard.type('Synthetic test question');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.chat-msg-bot:nth-child(3)');
    assert.deepEqual(sent, { question: 'Synthetic test question' });
    assert.match(await p.textContent('#chat-msgs'), /Sent\. The site admins will see your question/);
    await p.keyboard.press('Escape');
    assert.equal(await p.getAttribute('#chat-fab', 'aria-expanded'), 'false');
    assert.equal(await active(p), 'chat-fab');
    await p.context().close();
  });
});

describe('URL state and Back/Forward', () => {
  test('category and college views are shareable and Back/Forward restore them', async () => {
    const p = await page();
    await pickSchools(p, 'UCs');
    await pickSchools(p, 'CSUs');
    assert.equal(new URL(p.url()).searchParams.get('schools'), 'CSUs');
    await p.goBack();
    await p.waitForFunction(() => document.querySelector('[data-schools="UCs"]').getAttribute('aria-pressed') === 'true');
    await p.goForward();
    await p.waitForFunction(() => document.querySelector('[data-schools="CSUs"]').getAttribute('aria-pressed') === 'true');
    // Leaving an empty category with Back must restore the previous one
    // (Trade has no submissions in the synthetic data).
    await pickSchools(p, 'UCs');
    await pickSchools(p, 'Trade');
    assert.match(await p.textContent('#chart-main .chart-empty p'), /No submissions in the Trade category/);
    await p.goBack();
    await p.waitForFunction(() => document.querySelector('[data-schools="UCs"]').getAttribute('aria-pressed') === 'true');
    assert.equal(new URL(p.url()).searchParams.get('schools'), 'UCs');
    assert.equal(await p.getAttribute('[data-schools="Trade"]', 'aria-pressed'), 'false');
    assert.ok(await p.$('#chart-main svg'), 'UC chart shown again');
    assert.equal(await p.textContent('#stats-heading'), 'At a glance: UCs');
    assert.equal(await p.textContent('#page-meta'), 'Class of 2026, UCs');
    const p2 = await page({ path: '/?college=UC%20Davis' });
    await p2.waitForSelector('#college-modal.open');
    assert.equal(await p2.textContent('#college-modal-title'), 'UC Davis');
    await p.context().close();
    await p2.context().close();
  });
});

describe('restored public fields (operator decision 2026-10-17)', () => {
  test('cards and dot details show exact rank, first-gen, recruited and extracurriculars', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    const row = { id: 1, session_id: 'g1', college_name: 'Synthetic State', grad_year: 2026, gpa: 3.5, gpa_weighted: 4.0,
      class_rank: '12', major: 'Biology', decision: 'Accepted', decision_type: 'RD', school_type: 'University',
      first_gen: 'yes', sport: 'yes', extracurriculars: 'Synthetic robotics club <b>lead</b>\nChoir' };
    await p.route('**/api/submissions', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) }));
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main svg');
    const card = await p.textContent('#entries');
    assert.ok(card.includes('Class rank 12'));
    assert.ok(card.includes('First-gen'));
    assert.ok(card.includes('Recruited'));
    assert.ok(card.includes('Synthetic robotics club <b>lead</b>'), 'EC text shown literally');
    assert.ok(!(await p.$$eval('#entries b', n => n.map(x => x.textContent))).includes('lead'), 'no markup created from student text');
    assert.match(await p.$eval('.entry-ecs p', e => e.textContent), /lead<\/b>\nChoir/, 'line break kept');
    await p.click('#chart-main .chart-dot');
    const tip = await p.textContent('#dot-tooltip');
    for (const t of ['Class rank 12', 'First-generation student', 'Recruited', 'Extracurriculars']) assert.ok(tip.includes(t), t);
    await ctx.close();
  });

  test('recruited status reaches college details, Compare and the Students filter, which stays listed at zero', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    const base = { grad_year: 2026, gpa: 3.5, gpa_weighted: 4.0, decision_type: 'RD', school_type: 'University' };
    const rows = [
      { ...base, id: 1, session_id: 'r1', college_name: 'Synthetic State', decision: 'Accepted', sport: 'yes', scholarship: 'yes' },
      { ...base, id: 2, session_id: 'r2', college_name: 'Synthetic State', decision: 'Rejected' },
      { ...base, id: 3, session_id: 'r2', college_name: 'Other Synthetic', decision: 'Accepted' },
    ];
    await p.route('**/api/submissions', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }));
    await p.goto(h.baseUrl + '/?college=Synthetic%20State');
    await p.waitForSelector('#college-modal.open');
    assert.deepEqual(await p.$$eval('.decision-list .dl-note', n => n.map(x => x.textContent)), ['Scholarship · Recruited athlete']);
    await p.keyboard.press('Escape');
    await p.click('#compare-open');
    await p.selectOption('#cmp-a', { label: 'Synthetic State' }).catch(() => p.selectOption('#cmp-a', 'Synthetic State'));
    await p.selectOption('#cmp-b', { label: 'Other Synthetic' }).catch(() => p.selectOption('#cmp-b', 'Other Synthetic'));
    const line = await p.$$eval('#cmp-result tbody tr', r => r.map(x => x.textContent).find(t => t.startsWith('Recruited athletes')));
    assert.ok(line && /Recruited athletes1/.test(line), line);
    await p.goto(h.baseUrl + '/?view=students&only=first');
    await p.waitForSelector('#entries');
    const chip = p.locator('#stu-flags [data-flag="first"]');
    assert.ok(await chip.isVisible(), 'a filter with no one in it is still listed');
    assert.equal(await chip.getAttribute('aria-pressed'), 'true', 'and can be turned off when it came from a link');
    assert.equal(await p.locator('#stu-flags [data-flag="sport"]').isDisabled(), false);
    await p.click('#stu-flags [data-flag="first"]');
    assert.equal(await chip.isDisabled(), true, 'once off, it cannot empty the list');
    await ctx.close();
  });
});

describe('cohort and small-sample warning (Dec 4 audit follow-up)', () => {
  test('the cohort and the warning sit above the chart; the lede introduces the page', async () => {
    const p = await page({ path: '/?schools=T20' });
    const line = p.locator('#chart-scope');
    assert.ok(await line.isVisible(), 'scope line visible');
    assert.match(await line.textContent(), /\d+ students? who applied to a top-20 college · shared voluntarily/);
    const n = +(await line.textContent()).match(/(\d+) student/)[1];
    assert.equal(/Too few students to draw a conclusion/.test(await line.textContent()), n < 5);
    assert.match(await p.textContent('#lede'), /^Where Live Oak students applied .* shared voluntarily\. Past results can't predict anyone's admission/);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });
});

describe('first screen (Dec 4 audit follow-up)', () => {
  for (const viewport of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
    test(`at ${viewport.width}px a fresh visit can search and enter a GPA right away`, async () => {
      const p = await page({ viewport });
      for (const id of ['college-search', 'slm-gpa', 'slm-toggle']) assert.ok(await p.isVisible('#' + id), id + ' visible');
      const box = await p.locator('#college-search').boundingBox();
      assert.ok(box.y + box.height < viewport.height, 'search is on the first screen');
      await p.fill('#college-search', 'SJSU');
      await p.waitForSelector('#chart-main .c-row:not(.c-axis) .c-name');
      const names = await p.$$eval('#chart-main .c-row:not(.c-axis) .c-name span', n => n.map(x => x.textContent));
      assert.ok(names.length && names.every(n => /San Jose State/.test(n)), names.join(', '));
      assert.equal(await p.inputValue('#college-search'), 'SJSU', 'typed text kept');
      assert.deepEqual(p.errors, []);
      await p.context().close();
    });
  }
});

describe('college rows and details (Dec 4 audit follow-up #2)', () => {
  test('a tap anywhere on a row opens the college; a tap on a mark shows that decision', async () => {
    const p = await page({ viewport: { width: 375, height: 812 } });
    const row = p.locator('#chart-main .c-row[data-kind="college"]').first();
    const name = await row.locator('.c-name > span').textContent();
    assert.equal(await row.locator('.c-go').count(), 1, 'a visible cue that the row opens');
    await row.locator('.c-count').click();
    await p.waitForSelector('#college-modal[open], #college-modal:not([hidden])');
    assert.equal(await p.textContent('#college-modal-title'), name);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    const dot = row.locator('.chart-dot').first();
    await dot.click();
    assert.ok(await p.isVisible('#dot-tooltip'), 'a mark still shows its own details');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('details lead with how many reports and what they said', async () => {
    const p = await page();
    const names = await p.$$eval('#chart-main .c-row[data-kind="college"] .c-name > span', n => n.map(x => x.textContent));
    await p.click('#chart-main .c-row[data-kind="college"] .c-name');
    // Since Dec 6: "N reports" over four figures, one per outcome, in order.
    const sub = await p.textContent('#college-modal-content .modal-sub');
    assert.match(sub, /^\d+ applications? reported by Live Oak students/, sub);
    const n = +sub.match(/^(\d+)/)[1];
    const figs = await p.$$eval('#college-modal-content .md-fig', f => f.map(x => [x.querySelector('span').textContent, +x.querySelector('b').textContent.replace(/,/g, '')]));
    assert.deepEqual(figs.map(f => f[0]), ['accepted', 'waitlisted', 'rejected', 'pending']);
    assert.equal(figs.reduce((s, f) => s + f[1], 0), n, 'the parts add up to the reports');
    assert.match(await p.textContent('#college-modal-content .modal-rate'), /admitted, out of accepted \+ rejected|No accepted or rejected decisions yet|^Open admission/);
    assert.ok(names.length);
    await p.context().close();
  });

  test('the SAT chart says how many reports at a college include an SAT', async () => {
    const p = await page({ path: '/?chart=sat' });
    const subs = await p.$$eval('#chart-main .c-sub', n => n.map(x => x.textContent));
    assert.ok(subs.length, 'some colleges have reports without an SAT');
    subs.forEach(s => { const [, a, b] = s.match(/^(\d+) of (\d+) applications include SAT$/); assert.ok(+a < +b, s); });
    await p.context().close();
  });

  test('Compare and the table are always there', async () => {
    const p = await page();
    assert.ok(await p.isVisible('#compare-open'));
    assert.ok(await p.isVisible('.chart-table-wrap summary'));
    assert.equal(await p.textContent('.chart-table-wrap summary'), 'View as a table');
    await p.context().close();
  });
});

describe('chart scope and sample sizes (Dec 5 review)', () => {
  test('a search makes the legend and count describe only the colleges shown', async () => {
    const p = await page({ path: '/?q=sjsu' });
    const dots = await p.$$eval('#chart-main .chart-dot', d => d.length);
    const legend = await p.$$eval('#legend .legend-item b', b => b.reduce((s, x) => s + +x.textContent, 0));
    assert.equal(legend, dots, 'legend totals equal the marks drawn');
    assert.equal(await p.textContent('#chart-col-count'), `1 college · ${dots} applications`);
    // At a glance (whole-view totals) is not on the Colleges tab, so nothing beside the chart contradicts it.
    assert.equal(await p.isVisible('#summary'), false);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('a school outside the chosen category is one tap away, search kept', async () => {
    const p = await page({ path: '/?q=sjsu&schools=UCs' });
    await p.click('.chart-empty button:has-text("Show San Jose State in All colleges")');
    await p.waitForSelector('#chart-main .c-row:not(.c-axis)');
    assert.deepEqual(await p.$$eval('#chart-main .c-row:not(.c-axis) .c-name', n => n.map(x => x.textContent.trim())), ['San Jose State']);
    assert.equal(await p.inputValue('#college-search'), 'sjsu');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('college details list each report and say how many reported each score', async () => {
    const p = await page({ path: '/?q=sjsu' });
    await p.click('#chart-main .c-row:not(.c-axis) .c-name');
    await p.waitForSelector('#college-modal.open');
    const total = +(await p.textContent('#college-modal-content .modal-sub')).match(/^(\d+) application/)[1];
    assert.equal(await p.$$eval('.decision-list tbody tr', r => r.length), total, 'one line per report');
    const accepted = +(await p.textContent('#college-modal-content .md-fig b'));
    for (const n of await p.$$eval('.mini-table td.n', t => t.map(x => x.textContent))) assert.match(n, new RegExp(`^\\d+ of ${accepted}$`));
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('Compare puts the number of reports beside each range', async () => {
    const p = await page();
    await p.click('#compare-open');
    await p.waitForSelector('.cmp-table');
    const rows = await p.$$eval('.cmp-table tbody th', t => t.map(x => x.textContent));
    assert.ok(rows.includes('Applications reported'));
    assert.match(await p.textContent('.cmp-table'), /n=\d+/);
    await p.context().close();
  });

  test('on a 390×844 phone the first college row is fully above the bottom bar', async () => {
    const p = await page({ viewport: { width: 390, height: 844 } });
    const { row, bar } = await p.evaluate(() => ({
      row: document.querySelector('#chart-main .c-row:not(.c-axis)').getBoundingClientRect().bottom,
      bar: document.querySelector('.views').getBoundingClientRect().top,
    }));
    assert.ok(row <= bar, `first row ends at ${row}, bar starts at ${bar}`);
    await p.context().close();
  });
});

describe('Chart / Table and one suggestion per college (Dec 5 review, second pass)', () => {
  test('Table puts the table where the chart was, and Chart brings it back', async () => {
    const p = await page();
    const names = () => p.$$eval('#chart-table tbody th button', b => b.map(x => x.textContent));
    await p.click('[data-chart-view="table"]');
    assert.equal(await p.isVisible('#chart-main'), false);
    assert.ok(await p.isVisible('#chart-table table'));
    assert.equal(await p.getAttribute('[data-chart-view="table"]', 'aria-pressed'), 'true');
    const chartNames = await p.evaluate(() => _chartCols);
    assert.deepEqual(await names(), chartNames, 'same colleges, same order');
    await p.click('[data-chart-view="chart"]');
    assert.ok(await p.isVisible('#chart-main .c-row'));
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  test('on a phone the table fits without sideways scrolling', async () => {
    const p = await page({ viewport: { width: 390, height: 844 } });
    await p.click('[data-chart-view="table"]');
    const { sw, cw } = await p.$eval('#chart-table', e => ({ sw: e.scrollWidth, cw: e.clientWidth }));
    assert.ok(sw <= cw + 1, `table ${sw}px in ${cw}px`);
    await p.context().close();
  });

  test('form suggestions offer each college once', async () => {
    const p = await page({ path: '/?page=submit', wait: false });
    await p.waitForSelector('#cn-0', { state: 'attached' });
    await p.waitForFunction(() => allData.length > 0);
    const keys = await p.evaluate(() => getKnownColleges().map(canonKey));
    assert.equal(new Set(keys).size, keys.length);
    // The row's own field (opened as Edit does) and the composer both list it once.
    await p.evaluate(() => openRowEdit(document.getElementById('cr-0'), false));
    await p.fill('#cn-0', 'monterey');
    const sug = await p.$$eval('#sug-0 .sug-item', s => s.map(x => x.textContent));
    assert.equal(sug.filter(x => /monterey bay|csumb/i.test(x)).length, 1, sug.join(', '));
    await p.fill('#cmp-name', 'monterey');
    const cmp = await p.$$eval('#cmp-sug [role="option"]', s => s.map(x => x.textContent));
    assert.equal(cmp.filter(x => /monterey bay|csumb/i.test(x)).length, 1, cmp.join(', '));
    const keys2 = await p.evaluate(() => composerColleges().map(canonKey));
    assert.equal(new Set(keys2).size, keys2.length);
    await p.context().close();
  });
});

describe('results first screen, design pass (Dec 5)', () => {
  test('a visible title with the class size; At a glance lives on Statistics', async () => {
    const p = await page();
    assert.ok(await p.isVisible('#results-title'));
    assert.match(await p.textContent('#page-cohort'), /^\d+ students? shared their results$/);
    assert.equal(await p.isVisible('#summary'), false, 'not beside the chart');
    assert.ok(await p.isVisible('[data-action="share-view"]'), 'Copy link stays on every view');
    await p.click('.nav-link[data-view="numbers"]');
    assert.ok(await p.isVisible('#summary'));
    await p.context().close();
  });

  test('on a phone every outcome is in the legend', async () => {
    const p = await page({ viewport: { width: 390, height: 844 } });
    for (const b of await p.$$('#legend .legend-item')) assert.ok(await b.isVisible());
    const box = await p.$eval('#legend', e => ({ sw: e.scrollWidth, cw: e.clientWidth }));
    assert.ok(box.sw <= box.cw + 1, 'legend does not scroll sideways');
    assert.match(await p.textContent('#chart-main .c-row:not(.c-axis) .c-count'), /^(\d+ yes · \d+ no|Open admission|None final)$/);
    await p.context().close();
  });
});

describe('design system pass (Dec 2026)', () => {
  test('on a touch phone, tapping a mark low on the screen keeps its details open', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main .chart-dot');
    // Bring a mark to the lower part of the screen, where its details pane opens under the finger.
    const dot = p.locator('#chart-main .c-row[data-kind="college"]').nth(2).locator('.chart-dot').first();
    // Just above the tab bar: the pane (bottom-anchored) always opens over this spot.
    const barTop = await p.$eval('.views', e => e.getBoundingClientRect().top);
    // Scroll, then let two frames pass so layout and scroll position are settled
    // before measuring (a fixed sleep here was not a guarantee).
    await dot.evaluate(async (d, y) => {
      const r = d.getBoundingClientRect(); window.scrollBy(0, r.top - y);
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    }, barTop - 30);
    const box = await dot.boundingBox();
    assert.ok(box.y > barTop - 60, 'mark is low on the screen: ' + box.y);
    // Resolves once the page has handled the click that ends a tap (this
    // listener runs after the page's own document-level one).
    const clickHandled = () => p.evaluate(() => { window.__tapClick = new Promise(r => window.addEventListener('click', () => r(), { once: true })); });
    await clickHandled();
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await p.evaluate(() => window.__tapClick);
    assert.ok(await p.isVisible('#dot-tooltip'), 'details stay open after the tap');
    assert.ok(await p.$('#dot-tooltip.is-pinned'));
    await clickHandled();
    await p.touchscreen.tap(20, 200);
    await p.evaluate(() => window.__tapClick);
    assert.equal(await p.isVisible('#dot-tooltip'), false, 'a later tap elsewhere still closes them');
    await ctx.close();
  });

  test('on a busy phone, a tap still keeps its details open (no time window)', async () => {
    // The click that ends a tap used to be ignored only within 450 ms of the
    // mark opening, so a page busy for longer closed the details at once.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('cr_stats_disclaimer_ack', '1'); });
    const p = await ctx.newPage();
    await p.goto(h.baseUrl + '/');
    await p.waitForSelector('#chart-main .chart-dot');
    const dot = p.locator('#chart-main .c-row[data-kind="college"]').nth(2).locator('.chart-dot').first();
    const barTop = await p.$eval('.views', e => e.getBoundingClientRect().top);
    await dot.evaluate(async (d, y) => {
      const r = d.getBoundingClientRect(); window.scrollBy(0, r.top - y);
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    }, barTop - 30);
    await p.evaluate(() => {
      // 700 ms of work after the mark opens, before the tap's click arrives.
      window.addEventListener('focusin', e => { if (e.target.closest('.chart-dot')) { const t = performance.now(); while (performance.now() - t < 700) {} } });
      window.__tapClick = new Promise(r => window.addEventListener('click', () => r(), { once: true }));
    });
    const box = await dot.boundingBox();
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await p.evaluate(() => window.__tapClick);
    assert.ok(await p.isVisible('#dot-tooltip.is-pinned'), 'details stay open after a slow tap');
    await ctx.close();
  });

  test('"Most applied to" counts students in every figure on its line', async () => {
    const p = await page({ path: '/?view=numbers' });
    const rows = await p.$$eval('.bar-row', r => r.map(x => x.querySelector('.bar-val').textContent).filter(t => / applied/.test(t)));
    assert.ok(rows.length > 2);
    for (const t of rows) {
      if (/^\d+ applied\s*open admission$/.test(t)) continue;  // community colleges: no yes/no split
      const [, n, y, no] = t.match(/^(\d+) applied\s*(\d+) yes · (\d+) no$/) || [];
      assert.ok(n, t);
      assert.ok(+y + +no <= +n, `yes + no can't exceed the students who applied: ${t}`);
    }
    await p.context().close();
  });

  test('the phone tab bar has height, and focused fields are not hidden under it', async () => {
    const p = await page({ path: '/?page=submit', viewport: { width: 390, height: 844 }, wait: false });
    await p.waitForSelector('#cmp-name');
    const bar = await p.$eval('.views', e => e.getBoundingClientRect().height);
    assert.ok(bar >= 48, 'bar height ' + bar);
    const pad = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom));
    assert.ok(pad >= bar, `scroll-padding-bottom ${pad} covers the ${bar}px bar`);
    await p.focus('#f-sat');
    const r = await p.$eval('#f-sat', e => e.getBoundingClientRect().bottom);
    const top = await p.$eval('.views', e => e.getBoundingClientRect().top);
    assert.ok(r <= top, `SAT field (${r}) clears the bar (${top})`);
    await p.context().close();
  });

  test('the theme switch says whether dark is on; no tabular figures in decimals', async () => {
    const p = await page();
    assert.equal(await p.getAttribute('#theme-toggle', 'aria-pressed'), 'false');
    await display(p, '#theme-toggle');
    assert.equal(await p.getAttribute('#theme-toggle', 'aria-pressed'), 'true');
    assert.equal(await p.$eval('meta[name="theme-color"]', m => m.content), '#13120f');
    // Schibsted's tabular period is full width ("3 . 5"); keep it off axis labels.
    assert.equal(await p.$eval('#chart-main .c-axis .c-plot span', s => getComputedStyle(s).fontVariantNumeric), 'normal');
    await p.context().close();
  });
  test("a mark's hover preview can itself be hovered, and Escape closes it (WCAG 1.4.13)", async () => {
    const p = await page();
    const dot = p.locator('#chart-main .c-row[data-kind="college"] .chart-dot').first();
    await dot.scrollIntoViewIfNeeded();
    const d = await dot.boundingBox();
    await p.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
    await p.waitForSelector('#dot-tooltip', { state: 'visible' });
    assert.equal(await p.$eval('#dot-tooltip', t => getComputedStyle(t).pointerEvents), 'none', 'a sweeping pointer passes through');
    await p.waitForTimeout(450);
    const t = await p.locator('#dot-tooltip').boundingBox();
    // Travel across the gap onto the preview, then rest on it.
    await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 });
    await p.waitForTimeout(500);
    assert.ok(await p.isVisible('#dot-tooltip'), 'stays open while hovered');
    assert.ok(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('#dot-tooltip'), [t.x + t.width / 2, t.y + t.height / 2]), 'the pointer is on the preview');
    await p.keyboard.press('Escape');
    assert.equal(await p.isVisible('#dot-tooltip'), false, 'Escape dismisses it');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });
});

describe('redesign 2026-12: decision sheet and display names', () => {
  // Since Dec 6 a profile lists its colleges outcome first (adaptive, not four
  // fixed columns): acceptances, then waitlists, rejections, pending, with the
  // college a student is enrolling at leading its group.
  test('every student lists colleges by outcome, each group headed by a count that adds up', async () => {
    const ORDER = ['Accepted', 'Waitlisted', 'Rejected', 'Pending'];
    for (const viewport of [undefined, { width: 390, height: 844 }]) {
      const p = await page({ path: '/?view=students', viewport });
      const cards = await p.$$eval('.entry-card', cs => cs.map(c => ({
        d: [...c.querySelectorAll('.e-list li')].map(li => li.dataset.d),
        shown: [...c.querySelectorAll('.e-list li')].every(li => li.offsetParent !== null),
        tally: [...c.querySelectorAll('.e-gh b')].reduce((s, t) => s + (parseInt(t.textContent) || 0), 0),
      })));
      assert.ok(cards.length);
      cards.forEach(c => {
        const idx = c.d.map(d => ORDER.indexOf(d));
        assert.deepEqual(idx, [...idx].sort((a, b) => a - b), c.d.join());
        assert.equal(c.tally, c.d.length, 'tally counts every college');
        assert.ok(c.shown, 'every college is visible');
      });
      await p.context().close();
    }
  });

  test('a merged college is shown by its full known name, not an abbreviation or misspelling', async () => {
    const p = await page();
    const names = await p.$$eval('#chart-main .c-name[data-col]', n => n.map(x => x.textContent.trim()));
    assert.ok(names.includes('Cal State Monterey Bay'), names.join(' | '));
    assert.ok(names.includes('Gavilan College'), names.join(' | '));
    assert.ok(!names.includes('CSUMB') && !names.includes('Gavillan'));
    await p.context().close();
  });
});
