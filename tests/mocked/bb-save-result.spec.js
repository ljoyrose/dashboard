// Breed Better "Save result" (29 Nov 2026): a check whose evidence is the job log (evidence_source BLD-check_log,
// evidence_match check_type_id=...) is saved from its Add result screen as one check_log row: that check type, the dog,
// the day and an outcome the save script accepts. The matcher text is never shown. Invented animals and rows only.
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

async function openCheck(page, sent, label = 'Fits the plan', answer = null) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    sent.push(JSON.parse(route.request().postData() || '{}'));
    if (answer) return answer(route, sent[sent.length - 1]);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc[data-dog="sub-test-dog-2"]').locator('section.bb-sec .bb-sechd').click();
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
  const band = page.locator('details.bb-band', { hasText: label });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: label });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();   // a line with a result sits under Show done
  await line.getByRole('button', { name: 'Open' }).click();
  const screen = page.locator('[data-bb-edit-screen]');
  await expect(screen.locator('.dhead-sub')).toContainText(label);   // 4 Dec 2026: the dog heads the screen, the check is under it
  return screen;
}

test.describe('Breed Better: Save result for a job-log check', () => {
  test('Breed Better Save result: a job-log check saves one check_log row and shows no internal code @regression @live', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent);
    await expect(screen.locator('[data-subject]')).toHaveText('Test Dog Two');
    await expect(screen.locator('.dhead-sub')).toHaveText('Fits the plan \u00b7 add result');
    await expect(screen).not.toContainText('check_type_id');
    await expect(screen).not.toContainText('cty-plan-test');
    await expect(screen.locator('select[name="outcome"] option')).toHaveText(['Yes / OK', 'Concern', 'Not done']);
    await screen.locator('select[name="outcome"]').selectOption('ok');
    await screen.getByRole('button', { name: 'Save result' }).click();
    await expect(page.locator('[data-bb-edit-screen]')).toHaveCount(0);
    const saves = sent.filter((b) => b.table === 'check_log');
    expect(saves).toHaveLength(1);
    expect(saves[0].action).toBe('add');
    expect(saves[0].fields).toMatchObject({ check_type_id: 'cty-plan-test', outcome: 'ok', how_recorded: 'typed' });
    expect(saves[0].fields.subject_id).toBeTruthy();
    // 4 Dec 2026: a date only on the form; the row gets a time with its zone (a plain date was refused by the live script)
    expect(saves[0].fields.happened_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    // the new row counts at once: the line now has its result
    await expect(page.locator('.bb-line', { hasText: 'Fits the plan' })).not.toContainText('Missing');
  });

  test('Breed Better Save result: an answer of DUPLICATE (an earlier press got there first) reads as saved, not as an error @regression', async ({ page }) => {
    const sent = [];
    const dup = (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.', duplicate_of: 'clg-first' }) });
    const screen = await openCheck(page, sent, 'Fits the plan', dup);
    await screen.locator('select[name="outcome"]').selectOption('ok');
    await screen.getByRole('button', { name: 'Save result' }).click();
    await expect(page.locator('[data-bb-edit-screen]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('tell the owner');
    await expect(page.locator('.bb-line', { hasText: 'Fits the plan' })).not.toContainText('Missing');
  });

  test('Breed Better Save result: Concern needs a note before anything is sent', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent);
    await screen.locator('select[name="outcome"]').selectOption('concern');
    await screen.getByRole('button', { name: 'Save result' }).click();
    await expect(screen.locator('[data-bb-edit-msg]')).toContainText('Add a note');
    expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(0);
  });

  test('Breed Better same result for many dogs: one date and result, one check_log row per ticked dog @regression @live', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent);
    await screen.getByRole('button', { name: 'Same result for many animals' }).click();
    const many = page.locator('[data-bb-many-screen]');
    await expect(many.locator('h3')).toHaveText('Fits the plan');
    const boxes = many.locator('input[name="dog"]');
    const n = await boxes.count();
    expect(n).toBeGreaterThan(1);
    await boxes.last().uncheck();   // a dog it does not apply to is left out
    await many.locator('input[name="on"]').fill('2026-08-13');
    await many.locator('select[name="outcome"]').selectOption('ok');
    await many.locator('input[name="note"]').fill('Mentally fit to breed');
    await many.getByRole('button', { name: 'Save for the ticked animals' }).click();
    await expect(many.locator('[data-bb-many-msg]')).toHaveText(`Saved ${n - 1} of ${n - 1}.`);
    const saves = sent.filter((b) => b.table === 'check_log');
    expect(saves).toHaveLength(n - 1);
    expect(new Set(saves.map((b) => b.fields.subject_id)).size).toBe(n - 1);
    for (const b of saves) expect(b.fields).toMatchObject({ check_type_id: 'cty-plan-test', happened_at: '2026-08-13T11:00:00.000Z', confirm_unusual: 'yes', outcome: 'ok', note: 'Mentally fit to breed' });   // 12:00 London
    await many.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-bb-many-screen]')).toHaveCount(0);
  });

  test('Breed Better Fit to Breed field: the result words come from the rule rows; many and one save fit_to_breed rows', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent, 'Handling');
    await expect(screen.locator('select[name="answer"] option')).toHaveText(['Tolerant', 'Some concern']);
    await screen.getByRole('button', { name: 'Same result for many animals' }).click();
    const many = page.locator('[data-bb-many-screen]');
    const n = await many.locator('input[name="dog"]').count();
    await many.locator('input[name="on"]').fill('2026-08-13');
    await many.locator('select[name="answer"]').selectOption('tolerant');
    await many.locator('input[name="note"]').fill('Vet statement');
    await many.getByRole('button', { name: 'Save for the ticked animals' }).click();
    await expect(many.locator('[data-bb-many-msg]')).toHaveText(`Saved ${n} of ${n}.`);
    let saves = sent.filter((b) => b.table === 'fit_to_breed');
    expect(saves).toHaveLength(n);
    for (const b of saves) expect(b.fields).toMatchObject({ assessed_on: '2026-08-13', handling_finding: 'tolerant', notes: 'Vet statement' });
    await many.getByRole('button', { name: 'Back' }).click();
    const again = page.locator('[data-bb-edit-screen]');
    await again.locator('select[name="answer"]').selectOption('some_concern');
    await again.getByRole('button', { name: 'Save result' }).click();
    await expect(page.locator('[data-bb-edit-screen]')).toHaveCount(0);
    saves = sent.filter((b) => b.table === 'fit_to_breed');
    expect(saves).toHaveLength(n + 1);
    expect(saves[n].fields).toMatchObject({ handling_finding: 'some_concern' });
  });

  test('Breed Better certificate: a PDF is kept with the record the line reads and is listed with View @regression @live', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent, 'Hips grade');
    const cert = screen.locator('[data-bb-cert]');
    await expect(cert).toContainText('No certificate kept with this record yet.');
    await cert.getByRole('button', { name: 'Add certificate' }).click();
    await expect(cert.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
    await cert.locator('input[type="file"]').setInputFiles({ name: 'hips.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% invented test file\n') });
    await expect(cert).toContainText('Certificate kept with the record.');
    const file = sent.filter((b) => b.action === 'file_add');
    expect(file).toHaveLength(1);
    expect(file[0].fields).toMatchObject({ kind: 'upload', mime: 'application/pdf', name: 'certificate.pdf' });
    const link = sent.filter((b) => b.action === 'link_add');
    expect(link).toHaveLength(1);
    expect(link[0].fields).toMatchObject({ from_table: 'health_screen', from_id: 'hs-2', role: 'certificate', to_table: 'files' });
    await expect(page.locator('[data-bb-cert]')).toContainText('Certificate');
    await expect(page.locator('[data-bb-cert] li')).toHaveCount(1);
  });

  /* A SLOW SCRIPT (4 Dec 2026): the file and its link are both saved, but the phone gets no answer in time for either.
     The same request goes again; the fake script, like the real one, stores the bytes once (same sha256: the stored
     row's id comes back) and answers a link already there with DUPLICATE. One file row, one link row, and the words
     never say "not kept". */
  test('Breed Better certificate with no answer in time: sent again with the same request, kept once, never not kept @regression', async ({ page, allowedConsole }) => {
    test.setTimeout(90000);
    allowedConsole.push(/ERR_TIMED_OUT/);   // the browser logs the request that got no answer; that is the point of this test
    const sent = [], files = {}, links = {}, seen = { file: 0, link: 0 };
    const screen = await openCheck(page, sent, 'Hips grade', async (route, b) => {
      const ok = (result) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
      if (b.action === 'file_add') {
        seen.file++;
        const had = files[b.fields.data_base64];
        if (had) return ok({ status: 'saved', id: had, already: true });
        files[b.fields.data_base64] = 'fil-slow1';
        await new Promise((r) => setTimeout(r, 4500));   // slower than the phone's first words
        return route.abort('timedout');                  // saved, but no answer reaches the phone
      }
      if (b.action === 'link_add') {
        seen.link++;
        const key = [b.fields.from_table, b.fields.from_id, b.fields.role, b.fields.to_id].join('|');
        if (links[key]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'That link is already there.', duplicate_of: links[key] }) });
        links[key] = 'lnk-slow1';
        return route.abort('timedout');
      }
      return ok({ status: 'saved', id: 'clg-new' });
    });
    const cert = screen.locator('[data-bb-cert]');
    await cert.getByRole('button', { name: 'Add certificate' }).click();
    await cert.locator('input[type="file"]').setInputFiles({ name: 'hips.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% invented slow test file\n') });
    await expect(cert).toContainText('Sending the file. It can take up to a minute.');
    await expect(cert).not.toContainText('not kept');
    await expect(cert).toContainText('Certificate kept with the record.', { timeout: 60000 });
    await expect(cert).not.toContainText('not kept');
    const fileSends = sent.filter((b) => b.action === 'file_add'), linkSends = sent.filter((b) => b.action === 'link_add');
    expect(fileSends.length).toBe(2);
    expect(fileSends[1].request_id).toBe(fileSends[0].request_id);   // the same request again, not a new upload
    expect(linkSends.length).toBeGreaterThanOrEqual(2);
    expect(new Set(linkSends.map((b) => b.request_id)).size).toBe(1);
    expect(Object.keys(files)).toHaveLength(1);                       // one stored file
    expect(Object.keys(links)).toHaveLength(1);                       // one link row
    expect(linkSends[0].fields).toMatchObject({ to_id: 'fil-slow1', role: 'certificate' });
  });
});
