// Inspector page species words: the script sends words only when every animal on the link has the same species. With no
// words the page reads exactly as today; with words the animal and litter words follow them. Invented data only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const ID = 'FAKE-TEST-ID-123';
const SCRIPT = 'https://script.google.com/macros/s/' + ID + '/exec';
const CORS = { 'access-control-allow-origin': '*' };
const LINK = 'cdhub/staff/inspect/#s=' + ID + '&c=FAKEINSPECTCODEX';

const DATA = {
  subject: { fields: ['id', 'name', 'sex'], rows: [{ id: 'sub-1', name: '' }, { id: 'sub-2', name: 'Pretend Two' }] },
  litter: { fields: ['id', 'dam_subject_id', 'dob'], rows: [{ id: 'l1', dam_subject_id: 'sub-1', dob: '2026-01-05' }, { id: 'l2', dam_subject_id: 'sub-2', dob: '2025-02-01' }, { id: 'l3', dam_subject_id: 'sub-2', dob: '2024-02-01' }] }
};

async function route(page, words, data) {
  await page.route(SCRIPT, (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ headers: CORS, json: { saveEnabled: false, readEnabled: true, tables: [], version: 'test' } });
    const t = (data || DATA)[JSON.parse(r.request().postData()).table];
    if (!t) return r.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'no' } });
    return r.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ ends: '2026-11-19T17:00:00' }, t, words ? { words } : {}) } });
  });
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
}

test('inspector page: with no words it reads exactly as today @regression @live', async ({ page }) => {
  await route(page, null);
  await page.goto(LINK);
  await expect(page.locator('.ins-dog h2')).toHaveText(['Dog', 'Pretend Two']);
  await expect(page.locator('.ins-lab')).toHaveText(['Litters', 'Litters']);
  await expect(page.locator('.ins-n')).toHaveText(['1 litter', '2 litters']);
  const none = { subject: { fields: ['id', 'name'], rows: [] } };
  await page.unroute(SCRIPT);
  await route(page, null, none);
  await page.goto('about:blank');
  await page.goto(LINK);
  await expect(page.locator('#screen p.sub')).toHaveText('No dogs have been shared on this link.');
  await expect(page.locator('.ins-not')).toContainText('Fit to Breed, Litters, Temperatures');
  await page.unroute(SCRIPT);
  await route(page, null, {});
  await page.goto('about:blank');
  await page.goto(LINK);
  await expect(page.locator('#screen p.sub')).toHaveText('No dogs have been shared on this link.');   // the subject list refused
});

test('inspector page: with one species words the animal and litter words follow them', async ({ page }) => {
  await route(page, { n: 'Wordx', g: 'xgroup' });
  await page.goto(LINK);
  await expect(page.locator('.ins-dog h2')).toHaveText(['Wordx', 'Pretend Two']);
  await expect(page.locator('.ins-lab')).toHaveText(['Xgroups', 'Xgroups']);
  await expect(page.locator('.ins-n')).toHaveText(['1 xgroup', '2 xgroups']);
  await page.unroute(SCRIPT);
  await route(page, { n: 'Wordx', p: 'Wordys', g: 'xgroup' }, { subject: { fields: ['id', 'name'], rows: [] } });
  await page.goto('about:blank');
  await page.goto(LINK);
  await expect(page.locator('#screen p.sub')).toHaveText('No wordys have been shared on this link.');
  await expect(page.locator('.ins-not')).toContainText('Fit to Breed, Xgroups, Temperatures');   // the list not shared, in the words too
  await expect(page.locator('#screen')).not.toContainText(/\bdogs?\b|litter/i);
  await page.unroute(SCRIPT);
  await route(page, { n: 'Wordx' }, { subject: { fields: ['id', 'name'], rows: [] } });
  await page.goto('about:blank');
  await page.goto(LINK);
  await expect(page.locator('#screen p.sub')).toHaveText('No wordxs have been shared on this link.');   // no plural: n + s
});
