// THE DETAIL HEADER (4 Dec 2026, the owner: "name of dog is tiny"; "improve designs in all places"). A detail or edit view
// shows its subject as its largest heading with Back in the same row, field labels in sentence case and dates in words; the
// usability guard's "subject" rule finds a view that does not. Invented animals and rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const CRIT = ['c-prog,s-test,b-health,prog,Fits the plan,BLD-check_log,subject_id,check_type_id=cty-plan-test,outcome,happened_at,latest,,,unknown,,invented',
  'c-handle,s-test,b-health,handle,Handling,BLD-fit_to_breed,subject_id,,handling_finding,assessed_on,latest,,,unknown,,invented'].join('\n');
const POINTS = ['pp1,c-prog,in:yes|ok,5,,', 'pp2,c-prog,any,0,,', 'ph1,c-handle,is:tolerant,15,,', 'ph2,c-handle,is:some_concern,5,,', 'ph3,c-handle,any,0,,'];
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    let text = fs.readFileSync(path.join(BB, f), 'utf8');
    if (f === 'BLD-score_criterion.csv') text = text.trimEnd() + '\n' + CRIT + '\n';
    if (f === 'BLD-score_point.csv') text = text.trimEnd() + '\n' + POINTS.join('\n') + '\n';
    d.file('bb-' + i, f, text, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

const { usabilityInPage } = require('../support/usability-guard');
const U = usabilityInPage.toString();

async function openCheck(page, label) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(route.request().method() === 'GET' ? { saveEnabled: true, readEnabled: true, tables: [] } : { ok: true, result: { status: 'saved', id: 'x-new' } }) }));
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc[data-dog="sub-test-dog-2"]').locator('section.bb-sec .bb-sechd').click();
  const band = page.locator('details.bb-band', { hasText: label });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: label });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();
  await line.getByRole('button', { name: 'Open' }).click();
  return page.locator('[data-bb-edit-screen]');
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('Breed Better edit result: the dog heads the screen with Back in the row, labels in sentence case, dates in words, form above the fold @regression', async ({ page }) => {
    const screen = await openCheck(page, 'Hips grade');
    const head = screen.locator('[data-subject-head]');
    await expect(head.locator('[data-subject]')).toHaveText('Test Dog Two');
    expect(await head.locator('[data-subject]').evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight])).toEqual(['18px', '600']);
    await expect(head.locator('.dhead-sub')).toHaveText(/^Hips grade · (add|edit) result$/);
    const back = head.getByRole('button', { name: 'Back' }), name = head.locator('[data-subject]');
    const [b, n] = [await back.boundingBox(), await name.boundingBox()];
    expect(Math.abs((b.y + b.height / 2) - (n.y + n.height / 2))).toBeLessThan(24);   // one row
    const labels = await screen.locator('form label.bb-lab').evaluateAll((ls) => ls.map((l) => l.childNodes[0].textContent.trim()));
    for (const l of labels) expect(l, 'sentence case').toMatch(/^[A-Z][^A-Z_]*$/);
    expect(labels).toContain('Tested on');
    const date = screen.locator('input[type="date"]').first();
    await date.fill('2023-02-23');
    await expect(date.locator('xpath=..').locator('[data-date-words]')).toHaveText('23 Feb 2023');
    await expect(date).toBeInViewport();   // the strip, Back and the heading leave the form on screen
    const found = (await page.evaluate(`(${U})('#bbRoot', {subject: true})`)).filter((o) => o.rule === 'subject');
    expect(found).toEqual([]);
    await back.click();
    await expect(page.locator('[data-bb-edit-screen]')).toHaveCount(0);
  });
});

test('the subject rule finds a view with Back whose subject is missing, smaller than another heading, or without its photo @regression', async ({ page }) => {
  await page.setContent('<!doctype html><html><body></body></html>');   // a plain page: only the guard is under test
  const run = (html) => page.evaluate(([h, u]) => { const d = document.createElement('div'); d.id = 'zz-subj'; d.innerHTML = h; document.body.appendChild(d); const out = (0, eval)('(' + u + ')')('#zz-subj', { subject: true }); d.remove(); return out.filter((o) => o.rule === 'subject').map((o) => o.got); }, [html, U]);
  expect(await run('<button>Back</button><h3 style="font-size:18px">Elbows X-ray</h3><p>Dog A</p>')).toEqual(['a view with Back and no subject heading']);
  expect(await run('<button>Back</button><h3 style="font-size:18px">Elbows X-ray</h3><p data-subject style="font-size:14px;font-weight:600">Dog A</p>')).toEqual([expect.stringMatching(/^smaller than h3/)]);
  expect(await run('<button>Back</button><h3 data-subject style="font-size:18px;font-weight:400">Dog A</h3>')).toEqual(['weight 400']);
  expect(await run('<div data-subject-head data-expect-photo><button>Back</button><h3 data-subject style="font-size:18px;font-weight:600">Dog A</h3></div>')).toEqual(['its main photo is not shown']);
  expect(await run('<div data-subject-head data-expect-photo><button>Back</button><img class="dogphoto off" alt=""><h3 data-subject style="font-size:18px;font-weight:600">Dog A</h3></div>')).toEqual([]);
  expect(await run('<button>Back to the list</button><h3 style="font-size:18px">Dogs</h3>')).toEqual([]);   // only a view with its own plain Back
  expect(await run('<section data-detail><h3 style="font-size:18px">Elbows X-ray</h3></section>')).toEqual(['a view with Back and no subject heading']);   // marked a detail view
  expect(await run('<div data-subject-head><button>Back to Dogs</button><h3 style="font-size:18px">Elbows X-ray</h3></div>')).toEqual(['a view with Back and no subject heading']);   // Back to X in a detail header
  expect(await run('<div data-subject-head><button>Back to Dogs</button><h3 data-subject style="font-size:18px;font-weight:600">Dog A</h3></div>')).toEqual([]);
});
