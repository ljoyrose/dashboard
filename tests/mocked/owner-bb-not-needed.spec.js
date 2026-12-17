// Breed Better calendar: Not needed and Undo in the browser (the owner 17 Dec 2026: every missed or due item gets Complete and
// Not needed; Not needed never counts as missing). A saved answer moves the item to Done; Undo brings it back; a refusal
// changes nothing and says so. Invented animals and rows only (the hub's own test dogs); pretend save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { SINK } = require('../support/dog-photo-world');

const csv = (rows) => rows.join('\n') + '\n';
const ROWS = {
  'BLD-score_scheme.csv': csv(['id,name,species_id,breed,version,effective_from,status,target_points,target_is,source', 's-look,Invented look scheme,dog,,1,2026-01-01,active,70,percent,invented']),
  'BLD-score_band.csv': csv(['id,scheme_id,key,label,colour,sort_order,kind,icon', 'b-h,s-look,h,Section B,orange,1,points,heart']),
  'BLD-species.csv': csv(['id,code,common_name,plural_word', 'dog,dog,Dog,Dogs']),
  'BLD-score_criterion.csv': csv(['id,scheme_id,band_id,key,label,evidence_source,subject_field,evidence_match,answer_field,date_field,reads,applies_to,valid_months,due_soon_days,lapsed_affects_verdict,when_missing,guidance,proof_label,source',
    'c-eyes,s-look,b-h,eyes,Eyes,BLD-health_screen,subject_id,test=eyes,grade,tested_on,latest,,12,60,FALSE,unknown,,,invented']),
  'BLD-score_point.csv': csv(['id,criterion_id,answer_match,points,gate_outcome,note', 'p11,c-eyes,is:Unaffected,10,,', 'p12,c-eyes,any,0,,']),
  'BLD-score_enrolment.csv': csv(['id,tenant_id,scheme_id,subject_id,valid_from,is_active,source', 'e2,t-test,s-look,sub-test-dog-2,2026-01-01,TRUE,invented']),
  'BLD-health_screen.csv': csv(['id,subject_id,test,grade,tested_on', 'h6,sub-test-dog-2,eyes,Unaffected,2025-11-07'])
};
const test = base.extend({ world: async ({}, use) => { const d = buildWorld(); Object.keys(ROWS).forEach((f, i) => d.file('bbn-' + i, f, ROWS[f], { parents: [IDS.bld], driveId: 'drv-alpha1' })); return use(d); } });

async function openCal(page, answer) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'));
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.google.saves', '1');
    window.NN_ON = true;   // the save script takes Not needed (1.5.89)
  }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await page.goto('cdhub/#/breed/calendar');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#bbRoot h3')).toHaveText('Calendar');
  return sent;
}
const cnt = (page, k) => page.locator('#bbRoot [data-bb-caljump="' + k + '"] .cnt');
const ITEM = '[data-bb-nn="sub-test-dog-2|c-eyes|2026-11-07"]';

test('Breed Better: Not needed moves an overdue item to Done with who; Undo brings it back @regression @live', async ({ page }) => {
  let n = 0;
  const sent = await openCal(page, () => ({ ok: true, result: { status: 'saved', id: 'nn-' + (++n), who: 'Owner', at: '2026-11-13T10:00:00Z' } }));
  await expect(cnt(page, 'overdue')).toHaveText('1');
  await test.step('live: Not needed is saved and the overdue count goes down', async () => {
    await page.locator('#bbRoot ' + ITEM).click();
    await expect(cnt(page, 'overdue')).toHaveText('0');
  });
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'bb_check', subject_id: 'sub-test-dog-2', item: 'c-eyes', outcome: 'not_needed', happened_at: '2026-11-07T12:00:00+00:00' } });
  await page.locator('#bbRoot [data-bb-cal="done"]').click();
  const undo = page.locator('#bbRoot [data-bb-nn-undo="sub-test-dog-2|c-eyes|nn-1"]');
  await expect(page.locator('#bbRoot')).toContainText('Not needed');
  await undo.click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].fields).toMatchObject({ check_type_id: 'bb_check', subject_id: 'sub-test-dog-2', item: 'c-eyes', outcome: 'needed', note_for_id: 'nn-1' });
  await expect(cnt(page, 'overdue')).toHaveText('1');
});

test('Breed Better: a refused Not needed changes nothing and says so @regression', async ({ page }) => {
  await openCal(page, () => ({ ok: false, code: 'VALIDATION', message: 'Pretend refusal' }));
  await page.locator('#bbRoot ' + ITEM).click();
  await expect(page.locator('#bbRoot [data-bb-nn-msg]')).toHaveText('Not saved: Pretend refusal');
  await expect(cnt(page, 'overdue')).toHaveText('1');
});
