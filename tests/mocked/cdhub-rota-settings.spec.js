// CD Hub Settings > Rota: switches, managers, year start, hours left and Share rota. Invented rows only; the save script is pretend.
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const SINK = 'https://script.google.com/macros/s/PRETEND-rota/exec';
const FV = 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason\nfv-1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,x\n';
const CODES = 'id,tenant_id,code_id,who,role,from_date,to_date,ended_by\ncr-a,ten-x,sc-aaa111,Pretend One,STAFF,2026-10-01,,\ncr-b,ten-x,sc-bbb222,Pretend Two,STAFF,2026-10-01,,\n';

function world() {
  const d = buildWorld();
  const put = (id, name, body) => d.file(id, name, body, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  put('r-fv', 'BLD-field_visibility.csv', FV);
  put('r-codes', 'BLD-code_register.csv', CODES);
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

async function open(page, answer) {
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="rota"]').click();
  return bodies;
}

test('Settings > Rota: managers save as one rule row; switches and Share rota go to the save script @regression', async ({ page }) => {
  const sw = [{ key: 'duty_assignment', on: false, ready: true }, { key: 'leave', on: false, ready: true }];
  const bodies = await open(page, (b) => {
    if (b.action === 'rota_switch' && b.fields.op === 'list') return { ok: true, result: { switches: sw } };
    if (b.action === 'rota_switch' && b.fields.op === 'set') return { ok: true, result: { key: b.fields.key, on: b.fields.on, changed: true, switches: sw.map((s) => (s.key === b.fields.key ? Object.assign({}, s, { on: b.fields.on }) : s)) } };
    if (b.action === 'rota_share') return { ok: true, result: { added: 40, message: '40 read rules added.' } };
    return { ok: true, result: { status: 'saved', id: 'brl-new' } };
  });
  const box = page.locator('#adm-rota');
  await expect(box.locator('[data-rs-switch="duty_assignment"]')).toHaveText('Off');
  await box.locator('[data-rs-switch="duty_assignment"]').click();
  await expect(box.locator('[data-rs-switch="duty_assignment"]')).toHaveText('On');
  await expect(box.locator('[data-rs-msg="sw-duty_assignment"]')).toHaveText('On.');
  await box.locator('[data-rs-managers] input[value="sc-bbb222"]').check();
  await box.locator('[data-rs-save="managers"]').click();
  await expect(box.locator('[data-rs-msg="managers"]')).toHaveText('Saved.');
  await box.locator('[data-rs-share]').click();
  await expect(box.locator('[data-rs-msg="share"]')).toHaveText('40 read rules added.');
  const rule = bodies.find((b) => b.table === 'breeding_rule' || (b.fields && b.fields.rule_key));
  expect(rule.fields.rule_key).toBe('rota.managers');
  expect(rule.fields.value).toBe('person:sc-bbb222');
  expect(bodies.some((b) => b.action === 'rota_switch' && b.fields.op === 'set' && b.fields.key === 'duty_assignment' && b.fields.on === true)).toBe(true);
});

test('Settings > Rota on an older save script: switches and Share rota say Not available yet.; managers still save', async ({ page }) => {
  await open(page, (b) => (/^rota_/.test(b.action || '') ? { ok: false, code: 'BAD_REQUEST', message: 'That request was not understood.' } : { ok: true, result: { status: 'saved', id: 'brl-new' } }));
  const box = page.locator('#adm-rota');
  await expect(box.locator('[data-rs-na]')).toHaveText('Not available yet.');
  await expect(box.locator('[data-rs-share]')).toHaveCount(0);
  await box.locator('[data-rs-managers] input[value="sc-aaa111"]').check();
  await box.locator('[data-rs-save="managers"]').click();
  await expect(box.locator('[data-rs-msg="managers"]')).toHaveText('Saved.');
});
