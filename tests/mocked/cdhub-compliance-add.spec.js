// Compliance add forms (29 Nov 2026): an inspection, a finding, a requirement and a renewal are each saved as one new row,
// then the proof offer keeps a report or certificate with that row. A switched-off table says so. Invented rows only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');

// Every field a form sends must be one the save script's spec takes: it refuses any other (29 Nov 2026: finding has no source).
const { standardEnv } = require('../../cdhub-write/tests/harness');
const SPEC = standardEnv().ctx.TABLES;
function takes(sent) {
  sent.filter((b) => b.action === 'add' && SPEC[b.table]).forEach((b) => Object.keys(b.fields).filter((k) => k !== 'corrects_id').forEach((k) =>
    expect(Object.keys(SPEC[b.table].input), `${b.table} takes ${k}`).toContain(k)));
}
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const INSP_H = 'id,tenant_id,kind,authority,inspection_date,outcome_summary,visibility,source';
const FIND_H = 'id,tenant_id,inspection_id,declaration_id,outcome_id,authority,raised_on,wording_as_given,finding_kind,tenant_response,action_agreed,due_on,closed_on,evidence_document_id,notes';
const CRED_H = 'id,tenant_id,label,area_id,sop,crucial,issuer,source';
const VER_H = 'id,tenant_id,credential_id,from_date,to_date,source,set_by,set_on';

async function openWithSave(page, guard, sent, answer) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const j = answer ? answer(b) : { ok: true, result: { status: 'saved', id: 'new-' + sent.length } };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compState', 'compFindings', 'compInspections']) await compOpen(page, id);   // Records: the add forms
}

test.describe('CD Hub: Compliance add forms', () => {
  test('Compliance add inspection, then finding: one row each, and the report is kept with the inspection @regression @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-inspection.csv', INSP_H + '\r\n');
    put(guard.world, 'BLD-finding.csv', FIND_H + '\r\n');
    const sent = [];
    await openWithSave(page, guard, sent);
    await expect(page.locator('[data-add-none="finding"]')).toContainText('Add the inspection first');
    const box = page.locator('details[data-add="inspection"]');
    await box.locator('summary').click();
    await box.locator('input[name="inspection_date"]').fill('2026-11-20');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.locator('[data-comp-msg]')).toContainText('Say who inspected');
    expect(sent.filter((b) => b.table === 'inspection')).toHaveLength(0);
    await box.locator('input[name="authority"]').fill('Pretend council');
    await box.locator('input[name="outcome_summary"]').fill('Pretend pass');
    await box.getByRole('button', { name: 'Save' }).click();
    const again = page.locator('details[data-add="inspection"]');
    await expect(again.locator('[data-comp-msg]')).toContainText('Saved');
    const ins = sent.filter((b) => b.table === 'inspection');
    expect(ins).toHaveLength(1);
    expect(ins[0].action).toBe('add');
    expect(ins[0].fields).toEqual({ kind: 'external', authority: 'Pretend council', inspection_date: '2026-11-20', outcome_summary: 'Pretend pass', source: 'App, Compliance' });
    await expect(page.locator('#inspExt li[data-insp="new-1"]')).toContainText('Pretend council');
    // proof: a PDF report kept with the new inspection row
    await expect(again.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
    await again.locator('input[type="file"]').first().setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% invented test file\n') });
    await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
    expect(sent.filter((b) => b.action === 'file_add')[0].fields).toMatchObject({ kind: 'upload', mime: 'application/pdf' });
    expect(sent.filter((b) => b.action === 'link_add')[0].fields).toMatchObject({ from_table: 'inspection', from_id: 'new-1', role: 'evidence', to_table: 'files' });
    // a finding from that inspection
    const fb = page.locator('details[data-add="finding"]');
    await fb.locator('summary').click();
    await expect(fb.locator('select[name="inspection_id"] option')).toHaveText(['Pretend council, 20 Nov 2026']);
    await fb.locator('input[name="raised_on"]').fill('2026-11-20');
    await fb.locator('input[name="wording_as_given"]').fill('Pretend wording');
    await fb.locator('input[name="due_on"]').fill('2026-12-20');
    await fb.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('details[data-add="finding"] [data-comp-msg]')).toContainText('Saved');
    const fs = sent.filter((b) => b.table === 'finding');
    expect(fs).toHaveLength(1);
    expect(fs[0].fields).toEqual({ inspection_id: 'new-1', raised_on: '2026-11-20', wording_as_given: 'Pretend wording', due_on: '2026-12-20' });
    await expect(page.locator('#findList')).toContainText('Pretend wording');
    takes(sent);
  });

  test('Compliance add requirement, then renewal: one row each, and the certificate is kept with the renewal @regression @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-credential.csv', CRED_H + '\r\n');
    put(guard.world, 'BLD-credential_version.csv', VER_H + '\r\n');
    const sent = [];
    await openWithSave(page, guard, sent);
    await expect(page.locator('details[data-add="credential_version"]')).toHaveCount(0);
    const cb = page.locator('details[data-add="credential"]');
    await cb.locator('summary').click();
    await cb.locator('input[name="label"]').fill('Pretend licence');
    await cb.locator('input[name="issuer"]').fill('Pretend council');
    await cb.locator('select[name="crucial"]').selectOption('yes');
    await cb.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('details[data-add="credential"] [data-comp-msg]')).toContainText('Saved');
    const cr = sent.filter((b) => b.table === 'credential');
    expect(cr).toHaveLength(1);
    expect(cr[0].fields).toEqual({ label: 'Pretend licence', issuer: 'Pretend council', crucial: 'yes', source: 'App, Compliance' });
    await expect(page.locator('#compState li[data-cred="new-1"]')).toContainText('No record');
    const vb = page.locator('details[data-add="credential_version"]');
    await vb.locator('summary').click();
    await expect(vb.locator('select[name="credential_id"] option')).toHaveText(['Pretend licence']);
    await vb.locator('input[name="from_date"]').fill('2026-11-01');
    await vb.locator('input[name="to_date"]').fill('2026-10-01');
    await vb.getByRole('button', { name: 'Save' }).click();
    await expect(vb.locator('[data-comp-msg]')).toContainText('cannot end before it starts');
    await vb.locator('input[name="to_date"]').fill('2099-11-01');
    await vb.getByRole('button', { name: 'Save' }).click();
    const again = page.locator('details[data-add="credential_version"]');
    await expect(again.locator('[data-comp-msg]')).toContainText('Saved');
    const vs = sent.filter((b) => b.table === 'credential_version');
    expect(vs).toHaveLength(1);
    expect(vs[0].fields).toEqual({ credential_id: 'new-1', from_date: '2026-11-01', to_date: '2099-11-01', source: 'App, Compliance' });
    await expect(page.locator('#compState li[data-cred="new-1"]')).toHaveAttribute('data-state', 'ok');
    await again.locator('input[type="file"]').first().setInputFiles({ name: 'licence.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% invented test file\n') });
    await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
    expect(sent.filter((b) => b.action === 'link_add')[0].fields).toMatchObject({ from_table: 'credential_version', from_id: 'new-2', role: 'evidence' });
    takes(sent);
  });

  test('Compliance close finding: a correction row with the closed date and note, the open one gone from the list, then proof @regression @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-inspection.csv', csv(INSP_H, ['in-ext,t,external,Pretend council,2026-11-01,,disclosable,']));
    put(guard.world, 'BLD-finding.csv', csv(FIND_H, ['f1,t,in-ext,,,Pretend council,2026-11-01,Pretend wording one,Pretend minor,,,2026-12-01,,,',
      'f2,t,in-ext,,,Pretend council,2026-11-01,Pretend wording two,,,,,,,']));
    const sent = [];
    await openWithSave(page, guard, sent);
    await expect(page.locator('#findList > li')).toHaveCount(2);
    const box = page.locator('#findList li[data-finding="f1"] details[data-close="f1"]');
    await box.locator('summary').click();
    await box.locator('input[name="closed_on"]').fill('2026-10-01');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.locator('[data-close-msg]')).toContainText('cannot be closed before it was raised');
    await box.locator('input[name="closed_on"]').fill('2026-11-20');
    await box.locator('input[name="note"]').fill('Pretend put right');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#findClosed [data-close-done]')).toContainText('Closed');
    const fs = sent.filter((b) => b.table === 'finding');
    expect(fs).toHaveLength(1);
    expect(fs[0].fields).toEqual({ inspection_id: 'in-ext', authority: 'Pretend council', raised_on: '2026-11-01', wording_as_given: 'Pretend wording one',
      finding_kind: 'Pretend minor', due_on: '2026-12-01', closed_on: '2026-11-20', notes: 'Pretend put right', corrects_id: 'f1' });
    takes(sent);
    await expect(page.locator('#findList > li')).toHaveCount(1);
    await expect(page.locator('#findList')).not.toContainText('Pretend wording one');
    await expect(page.locator('#compFindings')).toContainText('1 closed.');
    await expect(page.locator('#inspExt li[data-insp="in-ext"]')).toContainText('2 findings');
    await page.locator('#findClosed input[type="file"]').first().setInputFiles({ name: 'fixed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% invented test file\n') });
    await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
    expect(sent.filter((b) => b.action === 'link_add')[0].fields).toMatchObject({ from_table: 'finding', from_id: 'new-1', role: 'evidence' });
  });

  test('Compliance add: a table still switched off in the save script says so and keeps nothing', async ({ page, guard }) => {
    put(guard.world, 'BLD-inspection.csv', csv(INSP_H, []));
    const sent = [];
    await openWithSave(page, guard, sent, () => ({ ok: false, code: 'TABLE_OFF', message: 'Saving to BLD-inspection.csv is switched off.' }));
    const box = page.locator('details[data-add="inspection"]');
    await box.locator('summary').click();
    await box.locator('select[name="kind"]').selectOption('internal');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box.locator('[data-comp-msg]')).toHaveText('Not switched on yet. Saving inspections is turned on in the save script.');
    await expect(box).not.toContainText('BLD-');
    expect(sent.filter((b) => b.table === 'inspection')[0].fields).toEqual({ kind: 'internal', inspection_date: await page.evaluate(() => todayISO()), visibility: 'private', source: 'App, Compliance' });
  });
});
