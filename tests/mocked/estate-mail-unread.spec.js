const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const M = require('../../estate/mail.js');
const FULL = { mx: 'Google Workspace', spf: 'pass', dkim: 'found', dmarc: 'reject' };
const mail = (name, o) => ({ key: `email-domain:${name}.example.net`, kind: 'email-domain', company: 'Sample Co', url_or_domain: `${name}.example.net`, checked_uk: '2026-12-28 06:05', ...FULL, ...o });

async function open(page, rows, header = HEADER, hash = 'mail', map = null) {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: ['Properties'].concat(map ? ['Mail map'] : []).map((title) => ({ properties: { title } })) }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: map && /\/values\/'?Mail map/.test(url) ? [M.MAIL_MAP_COLUMNS].concat(map) : F.values(header, rows) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
}
const card = (page, name) => page.locator(`[data-mail-domain="${name}.example.net"]`);
const pill = (page, name) => card(page, name).locator('.badge.st');

async function notChecked(page, name) {
  await expect(pill(page, name)).toHaveText('Not checked');
  await expect(pill(page, name)).not.toHaveClass(/\b(ok|no|soon)\b/);
}

test('all four mail checks read and no fault: All clear', async ({ page }) => {
  await open(page, [mail('full')]);
  await expect(pill(page, 'full')).toHaveText('All clear');
  await expect(pill(page, 'full')).toHaveClass(/\bok\b/);
});

for (const id of ['dkim', 'dmarc', 'spf', 'mx']) {
  test(`only ${id} not read: Not checked, never All clear`, async ({ page }) => {
    await open(page, [mail('part', { [id]: '' })]);
    await notChecked(page, 'part');
  });
}

test('nothing read: Not checked', async ({ page }) => {
  await open(page, [mail('none', { mx: '', spf: '', dkim: '', dmarc: '' })]);
  await notChecked(page, 'none');
});

test('a fault found wins over a check not read', async ({ page }) => {
  await open(page, [mail('fault', { spf: 'missing', dkim: '', mx: '' })]);
  await expect(pill(page, 'fault')).toHaveText('1 to fix');
  await expect(pill(page, 'fault')).toHaveClass(/\bno\b/);
});

test('a lookup that failed is not a pass: the check and the card both read as not checked', async ({ page }) => {
  const x = 'not checked';
  await open(page, [mail('failed', { mx: x, spf: x, dkim: x, dmarc: x })]);
  await notChecked(page, 'failed');
  for (const id of ['dkim', 'dmarc', 'spf', 'mx']) {
    const c = card(page, 'failed').locator(`[data-check="${id}"]`);
    await expect(c).toHaveAttribute('data-level', 'unread');
    await expect(c).not.toHaveClass(/\bok\b/);
    await expect(c).toHaveText(`${id.toUpperCase()}not checked`);
  }
});

test('a sheet with no mx column: Not checked', async ({ page }) => {
  await open(page, [mail('nocol')], F.HEADER);
  await notChecked(page, 'nocol');
});

test('a domain that sends no mail can be All clear; no MX is still a fault', async ({ page }) => {
  await open(page, [mail('quiet', { mx: 'none (sends no mail)', dkim: 'not found' }), mail('nomx', { mx: 'none' })]);
  await expect(pill(page, 'quiet')).toHaveText('All clear');
  await expect(card(page, 'quiet').locator('[data-check="mx"]')).toHaveText('MXnone');
  await expect(pill(page, 'nomx')).toHaveText('1 to fix');
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '1');
});

test('watched-only domains: Not checked when unread, All clear when read, Monitor only with a fault', async ({ page }) => {
  const w = { owner_role: 'monitor only', company: 'Other Co' };
  await open(page, [mail('wpart', { ...w, dkim: '' }), mail('wfull', w), mail('wfault', { ...w, spf: 'missing', dkim: '' })]);
  await notChecked(page, 'wpart');
  await expect(pill(page, 'wfull')).toHaveText('All clear');
  await expect(pill(page, 'wfault')).toHaveText('Monitor only');
});

test('a single domain page says the same, and a card not read is not counted as faulty', async ({ page }) => {
  await open(page, [mail('part', { dkim: '' }), mail('full')], HEADER, 'mail?d=part.example.net');
  await expect(page.locator('[data-mail-domain]')).toHaveCount(1);
  await notChecked(page, 'part');
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '0');
});

test('when the owner list does not load, no domain gets a suggested change and faults still show', async ({ page }) => {
  await page.route(/\/ownership\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await open(page, [mail('mine', { spf: 'missing' }), mail('theirs', { spf: 'missing', owner_role: 'monitor only', company: 'Other Co' })]);
  for (const n of ['mine', 'theirs']) {
    await expect(pill(page, n)).toHaveText('1 to fix');
    await expect(card(page, n).locator('.mfaults')).toContainText('SPF missing');
    await expect(card(page, n).locator('[data-fix]')).toHaveCount(0);
  }
});

test('when the owner list loads, only a domain of our own gets a suggested change', async ({ page }) => {
  await open(page, [mail('mine', { spf: 'missing' }), mail('theirs', { spf: 'missing', owner_role: 'monitor only', company: 'Other Co' })]);
  await expect(card(page, 'mine').locator('[data-fix]')).toHaveCount(1);
  await expect(card(page, 'theirs').locator('[data-fix]')).toHaveCount(0);
});

const FWD = { mx: 'Namecheap email forwarding', dkim: 'not found' };
const NOTE = 'Forwardtarget unknown, needs registrar export';
const HEAD = HEADER.concat(['forward_chain']);

test('forwarding with no known target: Not checked with a grey note, and not a fault', async ({ page }) => {
  await open(page, [mail('fwd', FWD), mail('cloud', { ...FWD, mx: 'Cloudflare Email Routing' }), mail('plain')]);
  for (const n of ['fwd', 'cloud']) {
    await notChecked(page, n);
    await expect(card(page, n)).toHaveAttribute('data-faults', '0');
    await expect(card(page, n).locator('[data-forward-note]')).toHaveText(NOTE);
    await expect(card(page, n).locator('[data-forward-note]')).not.toHaveClass(/\b(ok|no|soon)\b/);
  }
  await expect(pill(page, 'plain')).toHaveText('All clear');
  await expect(card(page, 'plain').locator('[data-check="forward"]')).toContainText('Mail map not read');
  await expect(page.locator('[data-forward-note]')).toHaveCount(2);
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '0');
  await expect(page.locator('#n-mail')).toHaveText('');
});

test('forwarding with no known target on the All page: the same grey note, no failing count, no alert', async ({ page }) => {
  await open(page, [mail('fwd', FWD), mail('plain')], HEADER, 'all');
  const row = page.locator('.prop[data-key="email-domain:fwd.example.net"]');
  await expect(row.locator('.badge').filter({ hasText: 'target unknown' })).toHaveText(NOTE);
  await expect(row.locator('.badge').filter({ hasText: 'target unknown' })).not.toHaveClass(/\b(ok|no|soon)\b/);
  await expect(page.locator('[data-count="Email checks failing"]')).toHaveText('0');
  await page.locator('nav.tabs a[data-nav="look"]').click();
  await expect(page.locator('[data-card="alerts"]')).toHaveCount(0);
});

test('forwarding with a known target: All clear and no note, from the row or from the Mail map', async ({ page }) => {
  await open(page, [mail('row', { ...FWD, forward_chain: 'row.example.net to inbox.example.com' }), mail('map', FWD), mail('part', FWD), mail('none', FWD)], HEAD, 'mail',
    [['a@map.example.net', 'forward', 'Namecheap', 'b@example.com', 'bot'], ['b@example.com', 'mailbox', 'Gmail', '', 'bot'], ['a@part.example.net', 'forward', 'Namecheap', '', 'bot']]);
  for (const n of ['row', 'map']) {
    await expect(pill(page, n)).toHaveText('All clear');
    await expect(card(page, n).locator('[data-forward-note]')).toHaveCount(0);
  }
  await expect(pill(page, 'part')).toHaveText('1 to fix');
  await notChecked(page, 'none');
  await page.goto('estate/#/all');
  await expect(page.locator('.prop[data-key="email-domain:map.example.net"]')).toBeVisible();
  await expect(page.locator('.prop[data-key="email-domain:map.example.net"] .badge').filter({ hasText: 'target unknown' })).toHaveCount(0);
  await expect(page.locator('.prop[data-key="email-domain:none.example.net"] .badge').filter({ hasText: 'target unknown' })).toHaveCount(1);
});

test('forwarding with no known target and a real fault: the fault wins and the note stays', async ({ page }) => {
  await open(page, [mail('both', { ...FWD, dmarc: 'missing' })]);
  await expect(pill(page, 'both')).toHaveText('1 to fix');
  await expect(pill(page, 'both')).toHaveClass(/\bno\b/);
  await expect(card(page, 'both').locator('[data-forward-note]')).toHaveText(NOTE);
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '1');
});

const ODD = ['yes', 'no', 'lookup failed', 'error', 'timeout', 'unknown', 'not read', '?', '-', 'n/a', 'ok', 'Not Checked'];
for (const id of ['dkim', 'dmarc', 'spf', 'mx']) {
  test(`${id}: a word the scan does not use for an answer is never green and never All clear`, async ({ page }) => {
    await open(page, ODD.map((w, i) => mail('odd' + i, { [id]: w })));
    for (let i = 0; i < ODD.length; i++) {
      await notChecked(page, 'odd' + i);
      const c = card(page, 'odd' + i).locator(`[data-check="${id}"]`);
      await expect(c).toHaveAttribute('data-level', 'unread');
      await expect(c).toHaveText(id.toUpperCase() + (/^not checked$/i.test(ODD[i]) ? ODD[i] : 'not checked'));
    }
  });
}

test('every answer the scan can write still counts as read', async ({ page }) => {
  const names = [...fs.readFileSync(path.join(__dirname, '..', '..', 'estate', 'mail.js'), 'utf8').matchAll(/\{ re: [^\n]*name: '([^']+)'(, forwarding: true)?/g)].filter((m) => !m[2]).map((m) => m[1]);
  expect(names.length).toBeGreaterThan(6);
  const rows = names.concat(['example.org', 'none (sends no mail)']).map((mx, i) => mail('mx' + i, { mx }))
    .concat(['none', 'quarantine', 'reject'].map((dmarc, i) => mail('dmarc' + i, { dmarc })), ['found', 'found (s1, k1)'].map((dkim, i) => mail('dkim' + i, { dkim })));
  await open(page, rows);
  for (const r of rows) await expect(pill(page, r.url_or_domain.split('.')[0])).toHaveText('All clear');
});

test('the starter list writes yes or no for SPF: grey and Not checked, never green', async ({ page }) => {
  await open(page, [mail('yes', { spf: 'yes' }), mail('no', { spf: 'no' }), mail('list', { spf: 'yes', dkim: '', dmarc: 'none', mx: '' }), mail('failed', { spf: 'lookup failed' }), mail('fault', { spf: 'no', dmarc: 'missing' })]);
  for (const n of ['yes', 'no', 'list', 'failed']) {
    await notChecked(page, n);
    await expect(card(page, n)).toHaveAttribute('data-faults', '0');
    await expect(card(page, n).locator('[data-check="spf"]')).toHaveText('SPFnot checked');
    await expect(card(page, n).locator('[data-check="spf"]')).not.toHaveClass(/\b(ok|no|soon)\b/);
  }
  await expect(pill(page, 'fault')).toHaveText('1 to fix');
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '1');
  await expect(page.locator('#n-mail')).toHaveText('1');
});

const QUIET = { mx: 'none (sends no mail)', dkim: 'not found' };
test('sends no mail and every other check good: All clear, with MX none on the card', async ({ page }) => {
  await open(page, [mail('quiet', QUIET)]);
  await expect(pill(page, 'quiet')).toHaveText('All clear');
  await expect(card(page, 'quiet').locator('[data-check="mx"]')).toHaveText('MXnone');
  await expect(page.locator('#view')).not.toContainText('sends no mail');
});

test('sends no mail but a check is unread: Not checked', async ({ page }) => {
  const cases = [{ dkim: '' }, { dmarc: '' }, { spf: '' }, { spf: 'yes' }, { dkim: 'lookup failed' }, { dmarc: 'error' }];
  await open(page, cases.map((c, i) => mail('q' + i, { ...QUIET, ...c })));
  for (let i = 0; i < cases.length; i++) await notChecked(page, 'q' + i);
});

test('sends no mail with a real fault, or a plain no MX: to fix', async ({ page }) => {
  const cases = [{ spf: 'missing' }, { spf: 'broken' }, { dmarc: 'missing' }, { dmarc: 'weak' }, { spf: 'two records', dkim: '' }, { mx: 'none' }];
  await open(page, cases.map((c, i) => mail('q' + i, { ...QUIET, ...c })));
  for (let i = 0; i < cases.length; i++) await expect(pill(page, 'q' + i)).toHaveText('1 to fix');
});

test('something not found that is not a fault is grey, never green', async ({ page }) => {
  await open(page, [mail('nokey', { mx: 'Microsoft 365', dkim: 'not found' }), mail('quiet', { mx: 'none (sends no mail)', dkim: 'not found' }), mail('watch', { dmarc: 'none' }), mail('bad', { spf: 'missing', dmarc: 'missing', dkim: 'not found', mx: 'none' })]);
  const level = async (n, id, want, look) => {
    const c = card(page, n).locator(`[data-check="${id}"]`);
    await expect(c).toHaveAttribute('data-level', want);
    await expect(c).toHaveClass(look ? new RegExp('\\b' + look + '\\b') : /^badge$/);
  };
  await level('nokey', 'dkim', 'absent', '');
  await level('nokey', 'spf', 'ok', 'ok');
  await level('nokey', 'mx', 'ok', 'ok');
  await level('quiet', 'dkim', 'absent', '');
  await level('quiet', 'mx', 'absent', '');
  await level('watch', 'dmarc', 'ok', 'ok');
  for (const n of ['quiet', 'watch']) await expect(pill(page, n)).toHaveText('All clear');
  await notChecked(page, 'nokey');
  for (const id of ['spf', 'dmarc', 'mx']) await level('bad', id, 'bad', 'no');
  await level('bad', 'dkim', 'absent', '');
  await expect(card(page, 'nokey').locator('[data-check="dkim"]')).toHaveText('DKIMnot found');
});

test('an unknown word is not a fault on any page', async ({ page }) => {
  await open(page, [mail('odd', { spf: 'lookup failed', mx: 'lookup failed', dmarc: 'missing answer' }), mail('bad', { spf: 'missing' })], HEADER, 'all');
  for (const h of ['all', 'home', 'look', 'mail']) {
    await page.goto('estate/#/' + h);
    await expect(page.locator('#view')).not.toContainText(/lookup failed|missing answer|present · not checked/);
    await expect(page.locator('#n-mail')).toHaveText('1');
  }
  await page.goto('estate/#/all');
  const odd = page.locator('.prop').filter({ hasText: 'odd.example.net' });
  await expect(odd).toContainText('SPFnot checked');
  await expect(odd).not.toContainText(/SPF missing|DMARC missing/);
  await page.goto('estate/#/look');
  await expect(page.locator('#view')).toContainText('bad.example.net');
  await expect(page.locator('#view')).not.toContainText('odd.example.net');
});

test('DKIM not found: Not checked with another mail provider, a fault with Google, no matter when no mail is sent', async ({ page }) => {
  const other = ['Microsoft 365', 'Zoho', 'example.org'];
  await open(page, other.map((mx, i) => mail('o' + i, { mx, dkim: 'not found' })).concat([mail('google', { mx: 'Google Workspace', dkim: 'not found' }), mail('quiet', QUIET), mail('fault', { mx: 'Zoho', dkim: 'not found', spf: 'missing' })]));
  for (let i = 0; i < other.length; i++) {
    await notChecked(page, 'o' + i);
    await expect(card(page, 'o' + i).locator('[data-check="dkim"]')).toHaveText('DKIMnot found');
    await expect(card(page, 'o' + i)).toHaveAttribute('data-faults', '0');
  }
  await expect(pill(page, 'google')).toHaveText('1 to fix');
  await expect(pill(page, 'quiet')).toHaveText('All clear');
  await expect(pill(page, 'fault')).toHaveText('1 to fix');
});
