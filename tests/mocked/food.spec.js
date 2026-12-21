// GA Hub page (26 Oct 2026): Needs-you count, one main card, taps write only the 4 answer cells, Undo, tiles, Orders,
// Invoices, Products filters and search, GA details. Pretend Google only; every row below is invented.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'food', 'index.html'), 'utf8');
const SHEETS = /^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//;
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

function book() {
  return {
    cards: [
      ['PRICE-AAA0012KZPSXZZZ-32.000', 'price', 'Products', 'Sample Doodle 12kg: GA price up £31.20 → £32.00', JSON.stringify({ why: 'Shop £65.00 → £66.00', red: true }), ago(30)],
      ['LOWPROFIT-9001', 'profit', 'Orders', 'Order #9001: profit £8.00 (under £15)', JSON.stringify({ red: true }), ago(20)],
      ['PL-1', 'pricelist', 'Products', 'New GA price list: sample', JSON.stringify({ files: ['FILE123456789012345678901'] }), ago(10)],
      ['DONE-1', 'check', 'Invoices', 'Already handled', '{}', ago(90), 'Done', '', ago(80), 'sample@example.test', ago(60), 'engine'],
    ],
    orders: [['order_no', 'source', 'brand', 'supplier', 'status', 's_no', 'si_no', 'boxes', 'ga_goods', 'ga_delivery', 'ga_vat', 'ga_total', 'sale_ex_vat_est', 'profit_est', 'shipped_date', 'invoice_date', 'due_date', 'paid', 'notes', 'updated_at', 'tracking', 'order_type', 'sale_inc_vat', 'customer_orders', 'placed_at', 'shop_lines', 'check'],
      ['9001', 'Shopify', 'DDF', 'GA', 'Invoiced', 'S1000001', 'SI-1000001', '1', '31.20', '10.82', '8.40', '50.42', '52.50', '8.17', '', '', '', '', '', '', 'https://www.dpd.co.uk/service/tracking?postcode=AA11AA&sendersRef=S1000001', 'Subscription (PayWhirl)', '63.00', '22', ago(10 * 1440), '[]', 'Matched'],
      ['9002', 'Shopify', 'DDF', 'GA', 'Invoiced', 'S1000002', 'SI-1000002', '2', '111.06', '19.61', '26.14', '156.81', '183.34', '47.22', '', '', '', '', '', '', '', '', '', '', '', '', 'Items differ'],
      ['9003', 'Shopify', 'DDF', 'GA', 'Placed', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '70.00', '3', ago(12 * 1440), '[]', 'Not at GA'],
      ['9005', 'Shopify', 'DDF', 'GA', 'At GA', 'S1000005', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '70.00', '2', '2026-10-26T08:00:00Z', '[]', 'At GA'],
      ['9004', 'Shopify', 'DDF', 'GA', 'Placed', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '55.00', '1', '2026-10-26T09:00:00Z', '[]', 'Waiting for GA']],
    invoices: [['si_no', 'invoice_date', 's_no', 'order_no', 'goods', 'delivery', 'vat', 'total', 'due_date', 'paid_date', 'fy', 'vat_quarter', 'file_id'],
      ['SI-1000001', '2026-10-25', 'S1000001', '9001', '31.20', '10.82', '8.40', '50.42', '2026-12-06', '', 'FY2026-27', '2026-Q4', 'FILE000000000000000000001'],
      ['SI-1000002', '2026-10-25', 'S1000002', '9002', '130.67', '0', '26.14', '156.81', '2026-12-06', '2026-12-06', 'FY2026-27', '2026-Q4', '']],
    products: [['tla', 'full_ga_code', 'range', 'species', 'life_stage', 'recipe', 'pack', 'pack_kg', 'ga_price_ex_vat_portal_oct26', 'ga_price_ex_vat_list_aug25', 'price_change', 'list_vat_flag', 'in_portal', 'in_price_list', 'chicken_in_name', 'grain', 'ddf_status', 'ddf_name', 'barcode', 'kibble', 'protein_pct', 'fresh_meat_pct', 'shopify', 'shopify_price_inc_vat', 'subscription_price_inc_vat', 'clickfunnels_price_inc_vat', 'puppyclassroom_price_inc_vat', 'profit_ex_vat_1bag_1box'],
      ['AAA', 'AAA0012KZPSXZZZ', 'Grain Free', 'Dog', 'Adult', 'GF Sample Fish', '12kg', '12', '31.20', '31.20', '', 'WD*', 'Y', 'Y', 'N', 'Grain free', 'ON SALE (Shopify)', 'Sample Doodle', '', '', '', '', 'Y', '65', '63', '', '', '8.17'],
      ['BBB', '', 'Grain Free', 'Dog', 'Adult', 'GF Sample Rabbit', '6kg', '6', '21.97', '21.97', '', 'WD*', 'Y', 'Y', 'N', 'Grain free', 'DDF-ELIGIBLE: check data sheet, then list', '', '', '', '', '', 'N', '', '', '', '', ''],
      ['CCC', '', 'Connoisseur Cat', 'Cat', 'Adult', 'Sample Cat Fish', '5kg', '5', '22.55', '', '', '', 'Y', 'N', 'N', 'CHECK', 'CAT range', '', '', '', '', '', 'N', '', '', '', '', '']],
    settings: [['key', 'value', 'note'], ['MIN_PROFIT', '15', ''], ['VAT_RATE', '20', ''], ['GA_ACCOUNT_CODE', 'XYZ', ''], ['GA_PHONE_ORDERS', '01632 960456', ''], ['GA_PORTAL', 'https://partners.example.test', ''], ['GA_PAYMENT', 'Direct debit', ''], ['SHOPIFY_STORE', 'samplestore', ''], ['GA_ORDER_TO', 'orders@example.test', ''], ['GA_XML_CONTACT', 'Sample Person, sample.person@example.test', '']],
  };
}
// Pretend Sheets: batchGet returns the five tabs, single-row reads return the card row, every PUT is recorded.
async function sheets(page, b, opts = {}) {
  const writes = [];
  await page.route(SHEETS, async (route) => {
    const req = route.request(), url = decodeURIComponent(req.url());
    if (req.method() === 'PUT' || req.method() === 'POST') {
      const raw = /values\/([^?]+)/.exec(url)[1];
      writes.push({ method: req.method(), range: raw.replace(/:append$/, ''), body: JSON.parse(req.postData() || '{}') });
      if (opts.missingComments && req.method() === 'POST' && /Comments/.test(raw)) {
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'Unable to parse range: Comments!A:E' } }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (/:batchGet/.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ valueRanges: [
      { values: b.cards }, { values: b.orders }, { values: b.invoices }, { values: [['COUNT: sample']].concat(b.products).slice(1) }, { values: b.settings }, { values: b.statements || [['statement_date', 'total_outstanding']] }, { values: b.dds || [['date', 'amount']] }, { values: b.codes || [['kind', 'code', 'name']] }] }) });
    if (/PriceLists!/.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: b.pricelists || [['message_id', 'received', 'from', 'subject', 'file_ids', 'status']] }) });
    const n = Number(/Cards!A(\d+)/.exec(url)[1]), row = (b.cards[n - 2] || []).slice();
    if (opts.moved) row[0] = 'SOMETHING-ELSE';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [row] }) });
  });
  return writes;
}
async function open(page, hash) {
  await page.goto('food/' + (hash || '#/home'));
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#view .needs, #view [data-hub-main]').first()).toBeVisible();
}

test.describe('GA Hub page', () => {
  test('privacy: no email address in food/index.html; the sign-in hint comes from config.js', async ({ page }) => {
    expect(SRC.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).toEqual([]);
    await sheets(page, book());
    await page.goto('food/');
    await page.locator('#view [data-action="signin"]').click();
    await expect(page.locator('#tabs')).toBeVisible();
    const req = await page.evaluate(() => window.__GIS_LAST_REQUEST);
    const owner = await page.evaluate(() => (window.DASH_CONFIG.money || {}).owner);
    expect(req.login_hint).toBe(owner);
  });
  test('signed out: only a sign-in button, no tabs; signed in: Main with Owe GA, Do lists the 3 cards (price change first), payment date on Invoices', async ({ page }) => {
    await sheets(page, book());
    await page.goto('food/');
    await expect(page.locator('#view')).toContainText('Sign in to see the GA Hub');
    await expect(page.locator('#tabs')).toBeHidden();
    await page.locator('#view [data-action="signin"]').click();
    await expect(page.locator('#tabs')).toBeVisible();
    await expect(page.locator('#view [data-hub-main="food"]')).toBeVisible();
    await expect(page.locator('#n-home')).toHaveText('3');
    await expect(page.locator('#view a.hm-n[data-k="Owe GA"] .hm-v')).toHaveText('£50.42');   // owed: the unpaid invoice only
    await expect(page.locator('#stamp')).toHaveText('TEST');
    await page.goto('food/#/do');
    await expect(page.locator('#view .needs')).toHaveText(/^Do\s*3$/);
    await expect(page.locator('#view > .card[data-key]')).toHaveCount(3);
    await expect(page.locator('#view > .card[data-key] h2').first()).toContainText('GA price up');
    await page.goto('food/#/invoices');
    await expect(page.locator('#view a.tile', { hasText: 'Next GA payment due' })).toContainText('06/12/26');
  });

  test('Apply writes ONLY the 4 answer cells of that row (answer, note, when, who), then Undo clears them', async ({ page }) => {
    const writes = await sheets(page, book());
    await open(page, '#/do');
    await page.locator('#view .card[data-key^="PRICE-"] button[data-v="Apply"]').click();
    await expect(page.locator('#view .sent')).toContainText('Apply');
    expect(writes).toHaveLength(1);
    expect(writes[0].range).toBe('Cards!G2:J2');
    expect(writes[0].body.values[0][0]).toBe('Apply');
    expect(writes[0].body.values[0][1]).toBe('');
    await page.locator('#view [data-undo]').click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1].body.values[0]).toEqual(['', '', '', '']);
  });

  // Card notes (11 Nov 2026): column H of the existing G:J write, or one Comments row when there is no answer.
  async function whoOf(page) {
    const whoP = page.waitForResponse((r) => /\/drive\/v3\/about/.test(r.url())).then(async (r) => ((await r.json()).user || {}).emailAddress || '');
    return whoP;
  }
  test('a note saved with Done is written in column H (answer, note, time, who)', async ({ page }) => {
    const b = book();
    b.cards = [['CHECK-NOTE', 'check', 'Invoices', 'Sample check to finish', '{}', ago(5)]].concat(b.cards);
    const whoP = whoOf(page);
    const writes = await sheets(page, b);
    await open(page, '#/do');
    const who = await whoP;
    const card = page.locator('#view .card[data-key="CHECK-NOTE"]');
    await card.locator('[data-note]').fill('Sample note');
    await card.locator('button[data-v="Done"]').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].method).toBe('PUT');
    expect(writes[0].range).toBe('Cards!G2:J2');
    expect(writes[0].body.values[0][0]).toBe('Done');
    expect(writes[0].body.values[0][1]).toBe('Sample note');
    expect(writes[0].body.values[0][2]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(writes[0].body.values[0][3]).toBe(who);
    expect(who).not.toBe('');
    expect(writes.some((w) => /Comments/.test(w.range))).toBe(false);
  });

  test('Save note with no answer appends one Comments row (at, key, title, text, by)', async ({ page }) => {
    const whoP = whoOf(page);
    const writes = await sheets(page, book());
    await open(page, '#/do');
    const who = await whoP;
    const card = page.locator('#view .card[data-key^="PRICE-"]');
    await card.locator('[data-note]').fill('Sample note');
    await card.locator('[data-savenote]').click();
    await expect(page.locator('#banner')).toContainText('Note saved');
    const posts = writes.filter((w) => w.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].range).toBe('Comments!A:E');
    expect(posts[0].body.values[0][0]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(posts[0].body.values[0][1]).toBe('PRICE-AAA0012KZPSXZZZ-32.000');
    expect(posts[0].body.values[0][2]).toContain('GA price up');
    expect(posts[0].body.values[0][3]).toBe('Sample note');
    expect(posts[0].body.values[0][4]).toBe(who);
    expect(who).not.toBe('');
    expect(writes.some((w) => w.method === 'PUT')).toBe(false);
    await expect(card.locator('[data-note]')).toHaveValue('');
    await expect(card.locator('[data-savenote]')).toBeDisabled();
  });

  test('an empty note writes nothing', async ({ page }) => {
    const writes = await sheets(page, book());
    await open(page, '#/do');
    const card = page.locator('#view .card[data-key^="PRICE-"]');
    const save = card.locator('[data-savenote]');
    await expect(save).toBeDisabled();
    await card.locator('[data-note]').fill('   ');
    await expect(save).toBeDisabled();
    await save.click({ force: true });
    await card.locator('[data-note]').fill('');
    await card.locator('button[data-v="Apply"]').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].method).toBe('PUT');
    expect(writes[0].body.values[0][1]).toBe('');
    expect(writes.some((w) => /Comments/.test(w.range))).toBe(false);
  });

  test('a missing Comments tab shows the missing-tab notice and the page stays up', async ({ page, allowedConsole }) => {
    allowedConsole.push(/status of 400/);
    const writes = await sheets(page, book(), { missingComments: true });
    await open(page, '#/do');
    const card = page.locator('#view .card[data-key^="PRICE-"]');
    await card.locator('[data-note]').fill('Sample note');
    await card.locator('[data-savenote]').click();
    await expect(page.locator('#banner')).toContainText('missing a tab');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-note]')).toHaveValue('Sample note');
    await expect(card.locator('[data-savenote]')).toBeEnabled();
    expect(writes.some((w) => w.method === 'PUT')).toBe(false);
  });

  test('a moved row is not overwritten: the old values go back and the page says refresh', async ({ page }) => {
    const writes = await sheets(page, book(), { moved: true });
    await open(page, '#/do');
    await page.locator('#view .card[data-key^="PRICE-"] button[data-v="Apply"]').click();
    await expect(page.locator('#banner')).toContainText('the list changed');
    expect(writes).toHaveLength(0);
  });

  test('Orders shows each order with its profit, red when under the minimum', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/orders');
    await expect(page.locator('#view .row')).toHaveCount(5);
    await expect(page.locator('#view .row').first()).toContainText('#9005');
    await expect(page.locator('#view .row .amt.red')).toHaveText('Profit £8.17');
    await expect(page.locator('#view .row .amt.good').first()).toHaveText(/^Profit £/);
    await expect(page.locator('#view .hint')).toHaveText('Profit is ex VAT, after all costs.');
    await expect(page.locator('nav.tabs a[data-nav="orders"]')).toHaveAttribute('aria-current', 'page');
  });

  // the owner, 8 Nov 2026: the order row shows what was bought and has its own Send button while the SEND- card waits; after the send it says so.
  test('order row: items, species and sale; Send writes the SEND- card answer; a sent order says waiting for GA', async ({ page }) => {
    const b = book(), h = b.orders[0].concat(['sent_at', 'species']), row = (no, sent) => [no, 'Shopify', 'DDF', 'GA', 'Placed', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '70.00', '1', '2026-11-07T09:00:00Z', JSON.stringify([{ code: 'AAA0012KZPSXZZZ', qty: 2 }]), 'Waiting for GA', sent, 'Dog'];
    b.orders = [h, row('9201', ''), row('9202', '2026-11-08T07:05:00Z')];
    b.cards = [['SEND-9201', 'send', 'Orders', 'Send order #9201 to GA?', '{}', ago(30)]];
    const writes = await sheets(page, b);
    await open(page, '#/orders');
    const first = page.locator('#view .row', { hasText: '#9202' }), second = page.locator('#view .row', { hasText: '#9201' });
    await expect(second).toContainText('placed 07/11/26 · 2 × Sample Doodle 12kg · Dog · sale £70.00');
    await expect(first).toContainText('Sent by XML 08/11/26: waiting for GA');
    await second.locator('button[data-v="Send"]').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].range).toBe('Cards!G2:J2');
    expect(writes[0].body.values[0][0]).toBe('Send');
  });

  // G1 (the owner, 30 Oct 2026) and the quality review (12 Nov 2026): the minimum is read from MIN_PROFIT only. A blank cell is
  // "not set": no built-in number, so nothing is flagged low.
  test('low profit: blank MIN_PROFIT shows "not set" and flags nothing; the GA page says to add it', async ({ page }) => {
    const b = book(), row = (no, p) => [no, 'Shopify', 'DDF', 'GA', 'Invoiced', '', '', '1', '', '', '', '', '', p, '', '', '', '', '', '', '', 'One-off (Online Store)', '', '', '', '[]', 'Matched'];
    b.orders = [b.orders[0], row('9101', '7.99'), row('9102', '8.00'), row('9103', '-2.00')];
    b.settings = b.settings.filter((s) => s[0] !== 'MIN_PROFIT');
    await sheets(page, b);
    await open(page, '#/review');
    await expect(page.locator('#view .tile', { hasText: 'Minimum profit' }).locator('.v')).toHaveText('not set');
    await expect(page.locator('#view')).not.toContainText('Under £8');
    await page.goto('food/#/orders');
    await expect(page.locator('#view .row .amt.red')).toHaveCount(0);
    await page.locator('[data-ofilter="low"]').click();
    await expect(page.locator('#view .card')).toContainText('Minimum profit not set');
    await page.goto('food/#/ga');
    await expect(page.locator('#view .row', { hasText: 'Minimum profit per order' })).toContainText('Not set: add MIN_PROFIT in Settings');
    await expect(page.locator('#view .row', { hasText: 'VAT rate' })).toContainText('20%');
  });
  // Quality review (12 Nov 2026): VAT is a Settings row (VAT_RATE, a percent), never a built-in 1.2.
  test('VAT rate: blank VAT_RATE gives no profit estimate and says why; 20 gives the estimate', async ({ page }) => {
    const b = book(), h = b.orders[0].concat(['species'].filter((c) => !b.orders[0].includes(c)));
    const r = h.map(() => ''), set = (c, v) => { r[h.indexOf(c)] = v; };
    set('order_no', '9401'); set('source', 'Shopify'); set('brand', 'DDF'); set('supplier', 'GA'); set('status', 'Placed'); set('order_type', 'One-off (Online Store)'); set('sale_inc_vat', '140.00'); set('customer_orders', '1');
    set('placed_at', '2026-11-09T09:00:00Z'); set('shop_lines', JSON.stringify([{ code: 'AAA0012KZPSXZZZ', qty: 2 }])); set('check', 'Waiting for GA');
    b.orders = [h, r];
    b.cards = [['SEND-9401', 'send', 'Orders', 'Send order #9401 to GA?', '{}', ago(5)]];
    b.settings = b.settings.filter((s) => s[0] !== 'VAT_RATE');
    await sheets(page, b);
    await open(page, '#/do');
    const a = page.locator('#view .card[data-key="SEND-9401"]');
    await expect(a.locator('.fact', { hasText: 'profit' }).locator('.v')).toHaveText('–');
    await expect(a.locator('.warn')).toContainText('VAT rate not set (VAT_RATE in Settings), so profit cannot be estimated');
    b.settings = b.settings.concat([['VAT_RATE', '20', '']]);
    await page.locator('#refresh').click();
    await expect(a.locator('.fact', { hasText: 'Est. profit' })).toContainText('£39.60');
  });
  test('low profit: MIN_PROFIT typed as 8 gives the same line; typed as 10 moves it (never hard-coded)', async ({ page }) => {
    const b = book(), row = (no, p) => [no, 'Shopify', 'DDF', 'GA', 'Invoiced', '', '', '1', '', '', '', '', '', p, '', '', '', '', '', '', '', 'One-off (Online Store)', '', '', '', '[]', 'Matched'];
    b.orders = [b.orders[0], row('9101', '7.99'), row('9102', '8.00'), row('9103', '9.50')];
    b.settings = b.settings.map((s) => (s[0] === 'MIN_PROFIT' ? ['MIN_PROFIT', '8', ''] : s));
    await sheets(page, b);
    await open(page, '#/review');
    await expect(page.locator('#view .tile', { hasText: 'Under £8 profit' }).locator('.v')).toHaveText('1');
    b.settings = b.settings.map((s) => (s[0] === 'MIN_PROFIT' ? ['MIN_PROFIT', '10', ''] : s));
    await page.locator('#refresh').click();
    await expect(page.locator('#view .tile', { hasText: 'Under £10 profit' }).locator('.v')).toHaveText('3');
  });
  // G2 (the owner, 30 Oct 2026): MIN_ORDERS_MONTH blank = no orders warning; set = an "Orders this month" tile, red when under it.
  test('orders this month: blank MIN_ORDERS_MONTH shows no tile; set, it counts paid orders in the last 30 days (not cancelled, not older) and goes red under the aim', async ({ page }) => {
    const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
    const row = (no, at, status) => [no, 'Shopify', 'DDF', 'GA', status || 'Placed', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '', '1', at, '[]', 'Waiting for GA'];
    const b = book();
    b.orders = [b.orders[0], row('9201', day(2)), row('9202', day(29)), row('9203', day(31)), row('9204', day(5), 'Cancelled')];
    await sheets(page, b);
    await open(page, '#/review');
    await expect(page.locator('#view .tile', { hasText: 'Orders this month' })).toHaveCount(0);
    b.settings = b.settings.concat([['MIN_ORDERS_MONTH', '3', '']]);
    await page.locator('#refresh').click();
    const tile = page.locator('#view .tile', { hasText: 'Orders this month' });
    await expect(tile).toContainText('aim 3');
    await expect(tile.locator('.v')).toHaveText('2');
    await expect(tile.locator('.v')).toHaveClass(/red/);
    b.settings = b.settings.map((x) => (x[0] === 'MIN_ORDERS_MONTH' ? ['MIN_ORDERS_MONTH', '2', ''] : x));
    await page.locator('#refresh').click();
    await expect(tile).toContainText('aim 2');
    await expect(tile.locator('.v')).not.toHaveClass(/red/);
  });
  test('growth tiles: a 0 never shows the red ring, even when down on the 30 days before or under the aim (22 Nov 2026) @regression', async ({ page }) => {
    const old = (no, n) => [no, 'Shopify', 'DDF', 'GA', 'Shipped', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'One-off (Online Store)', '', '1', new Date(Date.now() - n * 864e5).toISOString(), '[]', 'Shipped'];
    const b = book();
    b.orders = [b.orders[0], old('9401', 40), old('9402', 45)];   // none in the last 30 days, 2 in the 30 before
    b.settings = b.settings.concat([['MIN_ORDERS_MONTH', '3', '']]);
    await sheets(page, b);
    await open(page, '#/review');
    const last30 = page.locator('#view .growth .tile').nth(0);   // the Subscriptions tile also says "last 30 days"
    await expect(last30).toContainText('Orders, last 30 days0down 2 on the 30 days before');
    await expect(last30.locator('.v')).not.toHaveClass(/red/);
    const month = page.locator('#view .tile', { hasText: 'Orders this month' });
    await expect(month.locator('.v')).toHaveText('0');
    await expect(month.locator('.v')).not.toHaveClass(/red/);
  });
  // G3 (the owner, 30 Oct 2026): order growth leads (on Review since the Hub Mains, 2 Nov 2026). Invented orders only; nothing is written, sent or discounted.
  const growRow = (no, daysAgo, type, nth, status) => [no, 'Shopify', 'DDF', 'GA', status || 'Shipped', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', type, '', String(nth || 1), new Date(Date.now() - daysAgo * 864e5).toISOString(), '[]', 'Shipped'];
  function growBook(rows, extra) { const b = book(); b.orders = [b.orders[0]].concat(rows); b.settings = b.settings.concat(extra || []); return b; }
  test('grow orders leads Review: trend on the 30 days before, repeat and subscription share, all from the Orders tab', async ({ page }) => {
    const writes = await sheets(page, growBook([
      growRow('9301', 1, 'Subscription (PayWhirl)', 4), growRow('9302', 3, 'One-off (Online Store)', 2), growRow('9303', 10, 'One-off (Online Store)', 1), growRow('9304', 20, 'Subscription (PayWhirl)', 3),
      growRow('9305', 35, 'One-off (Online Store)', 1), growRow('9306', 50, 'One-off (Online Store)', 1), growRow('9307', 2, 'One-off (Online Store)', 1, 'Cancelled')]));
    await open(page, '#/review');
    const first = page.locator('#view > .needs + *');   // the first thing under the Review heading
    await expect(first).toHaveClass(/growth/);
    const tiles = page.locator('#view .growth .tile');
    await expect(tiles.nth(0)).toContainText('Orders, last 30 days4up 2 on the 30 days before');
    await expect(tiles.nth(0).locator('.v')).not.toHaveClass(/red/);
    await expect(tiles.nth(1)).toContainText('Repeat orders 75%');   // 3 of 4 from customers on their 2nd order or more
    await expect(tiles.nth(2)).toContainText('Subscriptions50%');
    expect(writes).toHaveLength(0);
  });
  test('reorder due: one-off orders over REORDER_DUE_DAYS (default 35) old, oldest first, each with only the Shopify button; subscriptions and recent orders left out', async ({ page }) => {
    const b = growBook([growRow('9311', 36, 'One-off (Online Store)', 1), growRow('9312', 50, 'One-off (Online Store)', 2), growRow('9313', 40, 'Subscription (PayWhirl)', 3), growRow('9314', 20, 'One-off (Online Store)', 1), growRow('9315', 70, 'One-off (Online Store)', 1)]);
    b.orders[1][20] = 'https://www.dpd.co.uk/service/tracking?parcel=SAMPLE';
    await sheets(page, b);
    await open(page, '#/review');
    const rows = page.locator('#reorder .row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Order #9312');
    await expect(rows.nth(0)).toContainText("50 days ago · customer's 2nd order");
    await expect(rows.nth(1)).toContainText('Order #9311');
    await expect(rows.nth(1).locator('a.btn')).toHaveCount(1);   // no Track button: the Shopify button only
    await expect(rows.nth(1).locator('a.btn')).toHaveAttribute('href', 'https://admin.shopify.com/store/samplestore/orders?query=9311');
    b.settings = b.settings.concat([['REORDER_DUE_DAYS', '45', '']]);
    await page.locator('#refresh').click();
    await expect(page.locator('#reorder')).toContainText('over 45 days old');
    await expect(rows).toHaveCount(2);   // the window moves to 45-75 days: #9315 (70) comes in, #9311 (36) drops out
    await expect(rows.nth(0)).toContainText('Order #9315');
    await expect(rows.nth(1)).toContainText('Order #9312');
  });
  test('reorder due with engine v1.15.3 keys: a customer who ordered again for the same species drops out; another species, a cancelled reorder and unkeyed orders do not change it @regression', async ({ page }) => {
    const kRow = (no, d, key, sp, status) => growRow(no, d, 'One-off (Online Store)', 1, status).concat([key, sp]);   // invented keys
    const b = growBook([kRow('9321', 50, 'CSAMPLE01', 'Dog'), kRow('9322', 10, 'CSAMPLE01', 'Dog'), kRow('9323', 40, 'CSAMPLE01', 'Cat'),
      kRow('9324', 45, 'CSAMPLE02', 'Dog'), kRow('9326', 5, 'CSAMPLE02', 'Dog', 'Cancelled'), growRow('9325', 38, 'One-off (Online Store)', 1)]);
    b.orders[0] = b.orders[0].concat(['customer_key', 'species']);
    await sheets(page, b);
    await open(page, '#/review');
    const rows = page.locator('#reorder .row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Order #9324 · Dog');
    await expect(rows.nth(1)).toContainText('Order #9323 · Cat');
    await expect(rows.nth(2)).toContainText('Order #9325');
    await expect(page.locator('#reorder')).not.toContainText('#9321');   // the same customer ordered dog food again 10 days ago
  });
  test('the Grow orders card picks the biggest gap: falling orders, then customers due to reorder, then few subscriptions; See who goes to the list', async ({ page }) => {
    const one = 'One-off (Online Store)', sub = 'Subscription (PayWhirl)';
    // falling: 1 now against 4 before (gap 3) beats 1 customer due to reorder and 1 one-off order
    let b = growBook([growRow('9321', 5, one), growRow('9322', 36, one), growRow('9323', 40, sub), growRow('9324', 45, sub), growRow('9325', 50, sub)]);
    await sheets(page, b);
    await open(page, '#/review');
    await expect(page.locator('#view .card.grow h2')).toHaveText('Orders are down 3 on the 30 days before');
    await expect(page.locator('#view .card.grow a.btn')).toHaveAttribute('href', 'https://admin.shopify.com/store/samplestore/orders');
    // reorder: 3 due, no fall
    b = growBook([growRow('9331', 2, sub), growRow('9332', 3, sub), growRow('9333', 4, one), growRow('9334', 36, one), growRow('9335', 37, one), growRow('9336', 38, one)]);
    await page.unroute(/sheets/); await sheets(page, b); await page.locator('#refresh').click();
    await expect(page.locator('#view .card.grow h2')).toHaveText('3 one-off orders are due a reorder');
    await page.locator('#view .card.grow [data-action="reorder"]').click();
    await expect(page.locator('#reorder')).toBeInViewport();
    // few subscriptions: 4 one-off orders now, none before, nobody due
    b = growBook([growRow('9341', 1, one), growRow('9342', 2, one), growRow('9343', 3, one), growRow('9344', 4, one)]);
    await page.unroute(/sheets/); await sheets(page, b); await page.locator('#refresh').click();
    await expect(page.locator('#view .card.grow h2')).toHaveText('Only 0% of orders are subscriptions');
    await expect(page.locator('#view .card.grow a.btn')).toHaveAttribute('href', 'https://admin.shopify.com/store/samplestore/customers');
    // nothing to fix
    b = growBook([growRow('9351', 1, sub), growRow('9352', 2, sub)]);
    await page.unroute(/sheets/); await sheets(page, b); await page.locator('#refresh').click();
    await expect(page.locator('#view .card.grow')).toHaveCount(0);   // one empty line per view (the owner, 2 Nov): no gap, no Grow card
  });
  test('a GA statement on file: its balance is the first tile on Invoices; Main\'s Owe GA stays the unpaid invoices', async ({ page }) => {
    const b = book(); b.statements = [['statement_date', 'total_outstanding', 'file_id'], ['2026-10-19', '1234.56', '']];
    await sheets(page, b);
    await open(page);
    await expect(page.locator('#view a.hm-n[data-k="Owe GA"] .hm-v')).toHaveText('£50.42');   // the same figure as the Dashboard's Food tile
    await page.goto('food/#/invoices');
    await expect(page.locator('#view .tile').first()).toContainText('GA statement 19/10/26');
    await expect(page.locator('#view .tile').first()).toContainText('£1234.56');
  });

  test('Invoices: owed, unpaid count, the year totals, and a PDF link to Drive', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/invoices');
    await expect(page.locator('#view .tile').nth(0)).toContainText('£50.42');
    await expect(page.locator('#view .tile').nth(1)).toContainText('1');
    await expect(page.locator('#view .tiles')).toContainText('Direct debit');
    await expect(page.locator('#view a[aria-label="PDF of SI-1000001"]')).toHaveAttribute('href', 'https://drive.google.com/file/d/' + 'FILE000000000000000000001' + '/view');
  });

  // VAT invoices (engine v1.15): numbers, order numbers, status chips and an Open button built from the sheet's file id. Every value is invented.
  function vatBook(on) {
    const b = book(), h = b.orders[0].concat(['sent_at', 'order_route', 'xml_status', 'vat_inv_no', 'vat_inv_status', 'vat_inv_file_id', 'vat_inv_at']), pad = (r) => r.concat(Array(h.length - r.length).fill(''));
    b.orders = [h].concat(b.orders.slice(1).map(pad));
    const set = (no, v) => { const r = b.orders.find((x) => x[0] === no); h.slice(-4).forEach((c, i) => { r[h.indexOf(c)] = v[i]; }); };
    set('9001', ['261030-9001', 'drafted', 'FAKEVAT0000000000000000001', '2026-10-30']);
    set('9002', ['', 'dry-run', '', '2026-10-30']);
    set('9003', ['', 'held: NO_TAX', '', '2026-10-30']);
    set('9004', ['', 'none: refunded', '', '2026-10-30']);
    b.settings = b.settings.concat([['VAT_INVOICES', on ? 'ON' : 'OFF', '']]);
    return b;
  }
  test('Invoices: VAT invoices card lists numbers and order numbers with status chips, Open uses the sheet file id, waiting count', async ({ page }) => {
    await sheets(page, vatBook(true));
    await open(page, '#/invoices');
    const grp = page.locator('#view .grp', { hasText: 'VAT invoices' });
    await expect(grp).toBeVisible(); await expect(grp.locator('.cnt')).toHaveText('2');
    const card = grp.locator('xpath=following-sibling::div[contains(@class,"card")][1]');
    await expect(card.locator('.row')).toHaveCount(3);   // "none: refunded" is not listed
    await expect(card.locator('.row').nth(0)).toContainText('Held'); await expect(card.locator('.row').nth(0)).toContainText('Shopify gave no tax lines');
    await expect(card.locator('.row').nth(1)).toContainText('Dry run'); await expect(card.locator('.row').nth(1)).toContainText('order #9002');
    await expect(card.locator('.row').nth(2)).toContainText('261030-9001'); await expect(card.locator('.row').nth(2)).toContainText('Draft in Gmail');
    await expect(page.locator('#view a[aria-label="Open 261030-9001"]')).toHaveAttribute('href', 'https://drive.google.com/file/d/FAKEVAT0000000000000000001/view');
    await expect(card.locator('a.btn')).toHaveCount(1);
    await expect(page.locator('#view')).toContainText('2 ticked orders waiting');
    await page.screenshot({ path: 'test-results/food-vat-invoices.png', fullPage: true });
  });
  test('Invoices: VAT invoices off and none made -> one plain "off" line; the GA invoices below are unchanged', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/invoices');
    await expect(page.locator('#view')).toContainText('VAT invoices are off');
    await expect(page.locator('#view a[aria-label="PDF of SI-1000001"]')).toBeVisible();
  });
  // Commercial invoices (engine v1.15 module, orders sent outside the UK) share the vat_inv_* columns, with inv_doc = COMMERCIAL. Invented values only.
  test('Invoices: commercial invoices show a Commercial badge; saved = waiting for the GA SI number, drafted = draft to GA', async ({ page }) => {
    const b = vatBook(true), h = b.orders[0]; h.push('other_lines', 'line_flag', 'inv_doc'); b.orders = [h].concat(b.orders.slice(1).map((r) => r.concat(['', '', ''])));
    const set = (no, v) => { const r = b.orders.find((x) => x[0] === no); ['vat_inv_no', 'vat_inv_status', 'vat_inv_file_id', 'vat_inv_at', 'inv_doc'].forEach((c, i) => { r[h.indexOf(c)] = v[i]; }); };
    set('9003', ['261030-9003', 'saved', 'FAKECI00000000000000000003', '2026-10-30', 'COMMERCIAL']);
    set('9002', ['261030-9002', 'drafted', 'FAKECI00000000000000000002', '2026-10-30', 'COMMERCIAL']);
    await sheets(page, b);
    await open(page, '#/invoices');
    const card = page.locator('#view .grp', { hasText: 'VAT invoices' }).locator('xpath=following-sibling::div[contains(@class,"card")][1]');
    const r3 = card.locator('.row', { hasText: '261030-9003' }), r2 = card.locator('.row', { hasText: '261030-9002' }), r1 = card.locator('.row', { hasText: '261030-9001' });
    await expect(r3).toContainText('Commercial'); await expect(r3).toContainText('Waiting for GA SI no.');
    await expect(r2).toContainText('Commercial'); await expect(r2).toContainText('Draft to GA in Gmail');
    await expect(r1).not.toContainText('Commercial'); await expect(r1).toContainText('Draft in Gmail');
    await expect(page.locator('#view a[aria-label="Open 261030-9003"]')).toHaveAttribute('href', 'https://drive.google.com/file/d/FAKECI00000000000000000003/view');
    await page.screenshot({ path: 'test-results/food-commercial-invoices.png', fullPage: true });
  });
  test('the page holds no Drive id for VAT invoices and reads the vat_inv_* columns by name', async () => {
    expect(SRC).toContain("'Orders!A1:AZ'");
    expect(SRC).toMatch(/o\.vat_inv_file_id/);
    expect(SRC).not.toMatch(/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,}/);
  });

  test('Products: filter chips and search', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/products');
    await expect(page.locator('#view .row')).toHaveCount(1);   // On sale
    await expect(page.locator('#view .row')).toContainText('Sample Doodle');
    await page.locator('[data-filter="eligible"]').click();
    await expect(page.locator('#view .row')).toContainText('GF Sample Rabbit');
    await page.locator('[data-filter="all"]').click();
    await expect(page.locator('#view .row')).toHaveCount(3);
    await page.locator('[data-find]').fill('cat');
    await expect(page.locator('#view .row')).toHaveCount(1);
    await expect(page.locator('[data-find]')).toBeFocused();
  });

  test('Orders: subscription or one-off, where from, and Track (DPD) / Shopify buttons; the low-profit card shows the same', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/orders');
    const row = page.locator('#view .row', { hasText: '#9001' });
    await expect(row).toContainText('Subscription (PayWhirl) · Shopify · DDF · customer\'s 22nd order');
    await expect(row.locator('a', { hasText: 'Track' })).toHaveAttribute('href', 'https://www.dpd.co.uk/service/tracking?postcode=AA11AA&sendersRef=S1000001');
    await expect(row.locator('a', { hasText: 'Shopify' })).toHaveAttribute('href', 'https://admin.shopify.com/store/samplestore/orders?query=9001');
    await expect(page.locator('#view .row', { hasText: '#9002' }).locator('a', { hasText: 'Track' })).toHaveCount(0);   // no tracking link yet
    await page.goto('food/#/do');
    await expect(page.locator('#view .card', { hasText: 'Order #9001' })).toContainText('Subscription (PayWhirl)');
  });

  test('Products: grouped by range with a count, picture badges (who for, grain, chicken, meat, protein), a data sheet link when there is one', async ({ page }) => {
    const b = book(); b.products[0].push('margin_pct_of_net', 'data_sheet_url'); b.products[1].push('', 'https://example.test/sheet.pdf');
    b.products[2][14] = 'Y'; b.products[2][20] = '0.28'; b.products[2][21] = '60';
    await sheets(page, b);
    await open(page, '#/products');
    await page.locator('[data-filter="all"]').click();
    await expect(page.locator('#view .grp')).toHaveText(['Grain Free · 2', 'Connoisseur Cat · 1']);
    const rabbit = page.locator('#view .row', { hasText: 'GF Sample Rabbit' });
    await expect(rabbit.locator('.badge')).toHaveText(['Dog · Adult', 'Grain free', 'Chicken', '60% meat', '28% protein']);
    await expect(rabbit.locator('.badge.no')).toHaveText('Chicken');
    await expect(page.locator('#view .row', { hasText: 'Sample Cat Fish' }).locator('.badge')).toHaveText(['Cat · Adult', 'Grain: check']);
    await expect(page.locator('#view .row', { hasText: 'Sample Doodle' }).locator('a', { hasText: 'Data sheet' })).toHaveAttribute('href', 'https://example.test/sheet.pdf');
  });

  test('spacing: tiles, cards and headings in the view never touch (same 14px gap as the main column)', async ({ page }) => {
    const one = 'One-off (Online Store)';
    await sheets(page, growBook([growRow('9361', 1, one), growRow('9362', 2, one)]));   // few subscriptions: a Grow card under the tiles
    await open(page, '#/review');
    const gap = await page.evaluate(() => { const t = document.querySelector('#view .growth > .tiles'), c = t.nextElementSibling; return c && c.classList.contains('card') ? c.getBoundingClientRect().top - t.getBoundingClientRect().bottom : null; });
    expect(gap).not.toBeNull();
    expect(gap).toBeGreaterThanOrEqual(12);
  });

  test('order check: every order shows if it reached GA; Orders counts the ones not at GA (late in red); filters; a missing order card has a Portal button', async ({ page }) => {
    const b = book(); b.cards.push(['MISSING-9003', 'check', 'Orders', 'Order #9003: not shipped by GA', JSON.stringify({ red: true }), ago(5)]);
    await sheets(page, b);
    await open(page, '#/orders');
    await expect(page.locator('#view a.tile[href="#/orders?check"]')).toContainText('2 (1 late)');
    await expect(page.locator('#view a.tile[href="#/orders?check"] .v')).toHaveClass(/red/);
    await page.goto('food/#/do');
    const card = page.locator('#view .card', { hasText: 'Order #9003' });
    await expect(card.locator('a', { hasText: 'GA Portal' })).toHaveAttribute('href', 'https://partners.example.test');
    await page.goto('food/#/orders');
    await expect(page.locator('#view .row', { hasText: '#9001' }).locator('.badge')).toHaveText('Matched with GA');
    await expect(page.locator('#view .row', { hasText: '#9002' }).locator('.badge.no')).toHaveText('GA sent different items');
    await expect(page.locator('#view .row', { hasText: '#9003' }).locator('.badge.no')).toHaveText('Not at GA: check the Portal');
    await expect(page.locator('#view .row', { hasText: '#9005' }).locator('.badge')).toHaveText('At GA (confirmed)');
    await page.locator('[data-ofilter="check"]').click();
    await expect(page.locator('#view .row')).toHaveCount(2);   // the two red ones
    await page.locator('[data-ofilter="ga"]').click();
    await expect(page.locator('#view .row')).toHaveCount(2);   // waiting + late
    await page.locator('[data-ofilter="sub"]').click();
    await expect(page.locator('#view .row')).toHaveCount(1);
  });

  test('Fish Treats (engine v1.14.1): a fish-only order waits as "Pack at home" until the owner taps Packed; "No GA items" no longer claims it was packed', async ({ page }) => {
    const b = book(), blank = n => Array(n).fill('');
    b.orders.push(['9201', 'Shopify', 'DDF', 'GA', 'Placed', ...blank(19), '2026-10-30T10:00:00Z', '[]', 'Pack at home']);
    b.orders.push(['9202', 'Shopify', 'DDF', 'GA', 'Placed', ...blank(19), '2026-10-30T10:00:00Z', '[]', 'Packed at home']);
    b.orders.push(['9203', 'Shopify', 'DDF', 'GA', 'Placed', ...blank(19), '2026-10-30T10:00:00Z', '[]', 'No GA items']);
    await sheets(page, b);
    await open(page, '#/orders');
    await expect(page.locator('#view .row', { hasText: '#9201' }).locator('.badge')).toHaveText('Pack at home: tap Packed once posted');
    await expect(page.locator('#view .row', { hasText: '#9202' }).locator('.badge')).toHaveText('Packed at home');
    await expect(page.locator('#view .row', { hasText: '#9203' }).locator('.badge')).toHaveText('No GA items: see its card');
    await expect(page.locator('#view')).not.toContainText('Packed at home (no GA items)');
  });

  test('order codes: a partner shows by name (or its type), a resend shows as a replacement, and the GA tab lists the codes to type on the Portal', async ({ page }) => {
    const b = book();
    b.orders[0].push('tracking_sent', 'partner'); b.orders[1].push('', 'B07');
    b.orders.push(['9001-R1', 'Shopify', 'DDF', 'GA', 'Shipped', 'S1000009', '', '1', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Replacement']);
    b.codes = [['kind', 'code', 'name', 'discount_codes', 'notes', 'active'], ['brand', 'DDF', 'Designer Dog Foods', '', '', 'Y'], ['channel', 'CF', 'ClickFunnels', '', '', 'Y'],
      ['partner_type', 'B', 'Breeder or breeder club', '', '', 'Y'], ['partner_type', 'R', 'Reseller', '', '', 'Y'], ['partner', 'R01', 'Sample Pet Shop', '', '', 'Y'], ['channel', 'ZZ', 'Old shop', '', '', 'N']];
    await sheets(page, b);
    await open(page, '#/orders');
    await expect(page.locator('#view .row', { hasText: '#9001 ' }).first()).toContainText('Breeder or breeder club 07');
    await expect(page.locator('#view .row', { hasText: '#9001-R1' }).locator('.badge')).toHaveText('Replacement, sent again');
    await page.goto('food/#/ga');
    const codes = page.locator('#view .card', { hasText: 'Shopify order number only, digits' });
    await expect(codes).toContainText('DDF Designer Dog Foods');
    await expect(codes).toContainText('in their tracking only (it is not on the label)');
    await expect(codes).not.toContainText('BRAND-CODE-NUMBER');
    await expect(codes).not.toContainText('add the code on the Codes tab');
    await expect(codes).not.toContainText('Add a brand, shop or partner on the Codes tab of RR_FOOD');   // the sentence #122 removed, word for word
    await expect(codes).not.toContainText('Codes tab');
    await expect(codes).toContainText('R01 Sample Pet Shop');
    await expect(codes).not.toContainText('Old shop');   // inactive codes are hidden
  });

  // the owner, 10 Nov 2026 ("this tells me nothing"): a Send card says where the order came from, who it is for, what is in it,
  // the kg and GA boxes, and whether it pays against MIN_PROFIT (estimated before GA's invoice). Every row here is invented.
  test('Send card: channel, brand and affiliate; customer; food, kg and boxes; estimated profit, red under the minimum', async ({ page }) => {
    const b = book(), extra = ['partner', 'sale_ex_vat', 'other_lines', 'line_flag', 'species'], h = b.orders[0].concat(extra.filter((c) => !b.orders[0].includes(c)));
    const row = (no, qty, inc, n, type, partner) => { const r = h.map(() => ''); const set = (c, v) => { r[h.indexOf(c)] = v; };
      set('order_no', no); set('source', 'Shopify'); set('brand', 'DDF'); set('supplier', 'GA'); set('status', 'Placed'); set('order_type', type); set('sale_inc_vat', inc); set('customer_orders', n);
      set('placed_at', '2026-11-09T09:00:00Z'); set('shop_lines', JSON.stringify([{ code: 'AAA0012KZPSXZZZ', qty }])); set('species', 'Dog'); set('partner', partner); set('check', 'Waiting for GA'); return r; };
    b.orders = [h, row('9301', 2, '140.00', '1', 'One-off (Online Store)', 'R01'), row('9302', 1, '65.00', '3', 'Subscription (PayWhirl)', '')];
    b.codes = [['kind', 'code', 'name', 'discount_codes', 'notes', 'active'], ['brand', 'DDF', 'Designer Dog Foods', '', '', 'Y'], ['partner', 'R01', 'Sample Affiliate FAKE', '', '', 'Y']];
    b.cards = [['SEND-9301', 'send', 'Orders', 'Send order #9301 to GA?', JSON.stringify({ why: '2 x AAA0012KZPSXZZZ' }), ago(5)],
      ['SEND-9302', 'send', 'Orders', 'Send order #9302 to GA?', JSON.stringify({ why: '1 x AAA0012KZPSXZZZ' }), ago(4)]];
    await sheets(page, b);
    await open(page, '#/do');
    const a = page.locator('#view .card[data-key="SEND-9301"]'), c = page.locator('#view .card[data-key="SEND-9302"]');
    await expect(a.locator('h2')).toHaveText('Send order #9301 to GA?');
    await expect(a).toContainText('Shopify · Designer Dog Foods · via Sample Affiliate FAKE');
    await expect(a).toContainText('2 × Sample Doodle 12kg');
    await expect(a.locator('.fact', { hasText: 'Customer' })).toContainText('New customer · one-off');
    await expect(a.locator('.fact', { hasText: 'For' })).toContainText('Dog');
    await expect(a.locator('.fact', { hasText: 'What' })).toContainText('Food');
    await expect(a.locator('.fact', { hasText: 'Weight' })).toContainText('24kg · 1 GA box');
    await expect(a.locator('.fact', { hasText: 'Est. profit' })).toContainText('£39.60');   // 116.67 - 62.40 GA - 10.82 delivery - 3.05 card fee - 0.80
    await expect(a.locator('.warn')).toHaveCount(0);
    await expect(a.locator('button[data-v="Send"]')).toBeVisible();
    await expect(c.locator('.fact', { hasText: 'Customer' })).toContainText('3rd order · subscription');
    await expect(c.locator('.fact', { hasText: 'Est. profit' }).locator('.v.red')).toHaveText('£9.80');
    await expect(c.locator('.warn')).toContainText('Profit £9.80 is under your £15 minimum');
    await page.evaluate(() => { location.hash = '#/home'; });
    await expect(page.locator('#view')).toContainText('Shopify · Designer Dog Foods · via Sample Affiliate FAKE · 24kg · est. £39.60 profit');
  });

  // Engine v1.16 (10 Nov 2026): the Orders row carries ship_country, delivery_charged, channel and min_profit; the Send card shows them.
  test('Send card (engine v1.16): ships to and which invoice, delivery paid against GA, channel, the order\'s own minimum', async ({ page }) => {
    const b = book(), extra = ['species', 'ship_country', 'delivery_charged', 'channel', 'min_profit'], h = b.orders[0].concat(extra.filter((c) => !b.orders[0].includes(c)));
    const row = (no, cc, del, ch, min) => { const r = h.map(() => ''); const set = (c, v) => { r[h.indexOf(c)] = v; };
      set('order_no', no); set('source', 'Shopify'); set('brand', 'DDF'); set('supplier', 'GA'); set('status', 'Placed'); set('sale_inc_vat', '140.00'); set('customer_orders', '1');
      set('placed_at', '2026-11-09T09:00:00Z'); set('shop_lines', JSON.stringify([{ code: 'AAA0012KZPSXZZZ', qty: 2 }])); set('check', 'Waiting for GA');
      set('ship_country', cc); set('delivery_charged', del); set('channel', ch); set('min_profit', min); return r; };
    b.orders = [h, row('9501', 'JE', '21.65', 'ClickFunnels', '45'), row('9502', 'GB', '0', 'Shopify (website)', ''), row('9503', 'FR', '', '', '')];
    b.cards = ['9501', '9502', '9503'].map((n, i) => ['SEND-' + n, 'send', 'Orders', 'Send order #' + n + ' to GA?', JSON.stringify({ why: '2 x AAA0012KZPSXZZZ' }), ago(5 - i)]);
    await sheets(page, b);
    await open(page, '#/do');
    const a = page.locator('#view .card[data-key="SEND-9501"]'), c = page.locator('#view .card[data-key="SEND-9502"]'), d = page.locator('#view .card[data-key="SEND-9503"]');
    await expect(a.locator('.fact', { hasText: 'Ships to' })).toContainText('Jersey · commercial invoice');
    await expect(a.locator('.fact', { hasText: 'Delivery' })).toContainText('£21.65 paid · GA about £10.82');
    await expect(a).toContainText('ClickFunnels · DDF');   // channel from the engine, not the source
    await expect(a.locator('.warn')).toContainText('under your £45 minimum');   // the order's own min_profit, not the £15 on Settings
    await expect(c.locator('.fact', { hasText: 'Ships to' })).toContainText('UK · VAT invoice');
    await expect(c.locator('.fact', { hasText: 'Delivery' }).locator('.v.red')).toHaveText('Free paid · GA about £10.82');
    await expect(d.locator('.warn')).toContainText('Ships to FR: GA does not deliver there');
    await expect(d.locator('.fact', { hasText: 'Delivery' })).toContainText('–');
  });

  // Roadmap 1 (10 Nov 2026): Do has one chip per channel and per brand when there is a choice, and each order card names its brand.
  test('Do: channel and brand chips filter the order cards; each order card shows its brand', async ({ page }) => {
    const b = book(), extra = ['species'], h = b.orders[0].concat(extra.filter((c) => !b.orders[0].includes(c)));
    const row = (no, source, brand) => { const r = h.map(() => ''); const set = (c, v) => { r[h.indexOf(c)] = v; };
      set('order_no', no); set('source', source); set('brand', brand); set('supplier', 'GA'); set('status', 'Placed'); set('sale_inc_vat', '65.00'); set('customer_orders', '1');
      set('placed_at', '2026-11-09T09:00:00Z'); set('shop_lines', JSON.stringify([{ code: 'AAA0012KZPSXZZZ', qty: 1 }])); set('check', 'Waiting for GA'); return r; };
    b.orders = [h, row('9401', 'Shopify', 'DDF'), row('9402', 'ClickFunnels', 'SWL'), row('9403', 'Shopify', 'SWL')];
    b.codes = [['kind', 'code', 'name', 'discount_codes', 'notes', 'active'], ['brand', 'DDF', 'Designer Dog Foods', '', '', 'Y'], ['brand', 'SWL', 'Sample White Label FAKE', '', '', 'Y']];
    b.cards = ['9401', '9402', '9403'].map((n, i) => ['SEND-' + n, 'send', 'Orders', 'Send order #' + n + ' to GA?', JSON.stringify({ why: '1 x AAA0012KZPSXZZZ' }), ago(5 - i)]);
    await sheets(page, b);
    await page.setViewportSize({ width: 1024, height: 900 });
    await open(page, '#/do');
    const chips = page.locator('#dfilters button');
    await expect(chips).toHaveText(['All (3)', 'ClickFunnels (1)', 'Shopify (2)', 'Designer Dog Foods (1)', 'Sample White Label FAKE (2)']);
    await expect(page.locator('#view .card[data-key="SEND-9402"] .bline .brand')).toHaveText('Sample White Label FAKE');
    await page.locator('#dfilters button', { hasText: 'Sample White Label FAKE' }).click();
    await expect(page.locator('#view .card[data-key]')).toHaveCount(2);
    await expect(page.locator('#view .card[data-key="SEND-9401"]')).toHaveCount(0);
    await page.locator('#dfilters button', { hasText: 'ClickFunnels' }).click();
    await expect(page.locator('#view .card[data-key]')).toHaveCount(1);
    await expect(page.locator('#view .card[data-key="SEND-9402"]')).toBeVisible();
    await page.locator('#dfilters button', { hasText: 'All' }).click();
    await expect(page.locator('#view .card[data-key]')).toHaveCount(3);
  });

  test('a "Send to GA?" card: Send writes only the 4 answer cells with the answer "Send"', async ({ page }) => {
    const b = book(); b.cards = [['SEND-9100', 'send', 'Orders', 'Send order #9100 to GA?', JSON.stringify({ why: '1 x AAA0012KZPSXZZZ' }), ago(5)]];
    const writes = await sheets(page, b);
    await open(page, '#/do');
    await expect(page.locator('#view > .card[data-key] h2')).toHaveText('Send order #9100 to GA?');
    await page.locator('#view .card[data-key="SEND-9100"] button[data-v="Send"]').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].range).toBe('Cards!G2:J2');
    expect(writes[0].body.values[0][0]).toBe('Send');
  });

  test('Invoices: the newest GA direct debit from the bank shows as a tile (with its date)', async ({ page }) => {
    const b = book(); b.dds = [['date', 'amount', 'bank_ref', 'invoices_paid'], ['2026-10-07', '529.37', 'GA PETFOOD DDL', ''], ['2026-10-14', '512.46', 'GA PETFOOD DDL', 'SI-1000001']];
    await sheets(page, b);
    await open(page, '#/invoices');
    await expect(page.locator('#view .tiles')).toContainText('Last GA direct debit 14/10/26');
    await expect(page.locator('#view .tiles')).toContainText('£512.46');
    await expect(page.locator('#view .tiles')).toContainText('£1041.83');   // both are in this financial year
  });

  test('GA tab: account code has Copy, phone numbers are tap-to-call', async ({ page }) => {
    await sheets(page, book());
    await open(page, '#/ga');
    await expect(page.locator('#view button[data-copy="XYZ"]')).toBeVisible();
    await expect(page.locator('#view a[href="tel:01632960456"]')).toBeVisible();
    await expect(page.locator('#view a[href="mailto:orders@example.test"]')).toBeVisible();
    await expect(page.locator('#view .row', { hasText: 'XML contact' }).locator('a[href="mailto:sample.person@example.test"]')).toBeVisible();
  });

  test('colours come only from tokens.css, and the page fits a phone with no sideways scroll', async ({ page }) => {
    const style = /<style>([\s\S]*?)<\/style>/.exec(SRC)[1];
    expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    await page.setViewportSize({ width: 360, height: 780 });
    await sheets(page, book());
    await open(page, '#/products');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
  // Roadmap 4 (the owner, 10 Nov 2026): when GA changes a price, recipe/protein or data sheet, the card lists the brands that sold it
  // and the products it is. Price = that pack only; a product change (engine v1.17) = every pack of the recipe. Every row is invented.
  test('What changed: price and product cards list the affected brands (with order counts) and products', async ({ page }) => {
    const b = book(), h = b.orders[0].concat(['placed_at', 'shop_lines'].filter((c) => !b.orders[0].includes(c)));
    const row = (no, brand, code) => { const r = h.map(() => ''); const set = (c, v) => { r[h.indexOf(c)] = v; };
      set('order_no', no); set('source', 'Shopify'); set('brand', brand); set('status', 'Invoiced'); set('placed_at', '2026-11-09T09:00:00Z'); set('shop_lines', JSON.stringify([{ code, qty: 1 }])); return r; };
    b.orders = [h, row('9501', 'DDF', 'AAA0012KZPSXZZZ'), row('9502', 'DDF', 'AAA0012KZPSXZZZ'), row('9503', 'SMP', 'AAA0006KZPSXZZZ'), row('9504', 'SMP', 'BBB0006KZPSXZZZ')];
    b.products.push(['AAA', 'AAA0006KZPSXZZZ', 'Grain Free', 'Dog', 'Adult', 'GF Sample Fish', '6kg', '6', '18.00', '18.00', '', 'WD*', 'Y', 'Y', 'N', 'Grain free', 'ON SALE (Shopify)', 'Sample Doodle', '', '', '', '', 'Y', '40', '38', '', '', '5.00']);
    b.codes = [['kind', 'code', 'name', 'discount_codes', 'notes', 'active'], ['brand', 'DDF', 'Designer Dog Foods', '', '', 'Y'], ['brand', 'SMP', 'Sample Brand FAKE', '', '', 'Y']];
    b.cards = [['PRICE-AAA0012KZPSXZZZ-32.000', 'price', 'Products', 'Sample Doodle 12kg: GA price up £31.20 → £32.00', JSON.stringify({ why: 'Shop £65.00 → £66.00', code: 'AAA0012KZPSXZZZ', red: true }), ago(30)],
      ['CHG-AAA0012KZPSXZZZ-protein_pct-abc', 'changed', 'Products', 'Sample Doodle 12kg: protein changed', JSON.stringify({ why: 'Protein: 26 → 24. Check the shop listing, labels and price for every brand that sells it.', code: 'AAA0012KZPSXZZZ', tla: 'AAA', field: 'protein_pct', red: true }), ago(20)]];
    await sheets(page, b);
    await open(page, '#/do');
    const price = page.locator('#view .card[data-key^="PRICE-"] [data-affects]'), chg = page.locator('#view .card[data-key^="CHG-"]');
    await expect(price).toContainText('Affects: Designer Dog Foods (2 orders)');
    await expect(price).not.toContainText('Sample Brand FAKE');   // the 6kg pack is another price
    await expect(price).toContainText('Products: Sample Doodle 12kg');
    await expect(chg.locator('.bline')).toContainText('GA changed a product');
    await expect(chg).toContainText('Protein: 26 → 24');
    await expect(chg.locator('[data-affects]')).toContainText('Affects: Designer Dog Foods (2 orders), Sample Brand FAKE (1 order)');   // every pack of the recipe; BBB is another recipe
    await expect(chg.locator('[data-affects]')).toContainText('Products: Sample Doodle 12kg, Sample Doodle 6kg');
    await expect(chg.locator('button[data-v="Seen"]')).toBeVisible();
  });
});


// House look (LINKS-COMFORT-BRIEF v3 + the owner's control rules, 28 Oct 2026), checked by computed style in the browser.
// audit() walks every visible element and returns plain-English problems; each test below asserts its own kind.
const TABS = ['home', 'orders', 'invoices', 'products', 'ga'];
function audit() {
  const rgb = (s) => { let m = /^rgba?\(([^)]+)\)/.exec(s); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; }
    m = /^color\(srgb ([^)]+)\)/.exec(s); if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] === undefined ? 1 : p[3]]; } return null; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => { for (let a = el; a; a = a.parentElement) { const c = rgb(getComputedStyle(a).backgroundColor); if (c && c[3] > 0.5) return c; } return [255, 255, 255, 1]; };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && el.className.baseVal === undefined ? '.' + String(el.className).trim().split(/\s+/).join('.') : '') + ' "' + (el.textContent || '').trim().slice(0, 24) + '"';
  const seen = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); if (r.width <= 1 || r.height <= 1 || s.visibility !== 'visible' || s.display === 'none') return false; for (let a = el; a && a !== document.body; a = a.parentElement) { const ar = a.getBoundingClientRect(); if (ar.width <= 1 || ar.height <= 1) return false; } return true; };
  const out = { small: [], weight: [], upper: [], colour: [], radius: [], line: [], text: [], ring: [] };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || /^(SCRIPT|STYLE)$/.test(el.tagName) || !seen(el)) continue;
    const s = getComputedStyle(el), own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) {
      if (parseFloat(s.fontSize) < 13) out.small.push(name(el) + ' ' + s.fontSize);
      if (!['400', '600'].includes(s.fontWeight)) out.weight.push(name(el) + ' ' + s.fontWeight);
      if (s.textTransform === 'uppercase') out.upper.push(name(el));
      const c = rgb(s.color); if (c && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 40) out.colour.push(name(el) + ' ' + s.color);
      const btn = el.closest('button, .btn'); if (!(btn && btn.disabled)) { const r = ratio(c, bgOf(el)); if (r < 4.5) out.text.push(name(el) + ' ' + r.toFixed(2)); }
    }
    const bw = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(s['border' + k + 'Width']) || 0);
    if (Math.max(...bw) > 1) out.line.push(name(el) + ' ' + bw.join('/'));
    const rad = s.borderTopLeftRadius;
    const tabN = el.matches('nav.house-tabs .ht > .n');   // bottom-tab counts: a 24 x 24 corner ring, 12px round ends (14px number, the owner's pick A, 2 Nov)
    const pill = el.matches('.cnt, nav.tabs .n') && !tabN;   // count pills: 24px high with full round ends (12px; 14px number, the owner's pick A)
    const tabShape = (rad === '12px' && tabN) || (rad === '50%' && el.matches('nav.house-tabs .hic')) || (rad === '2px' && el.matches('nav.house-tabs .bar'));
    if (rad !== '0px' && !tabShape && !(rad === '12px' && !pill && !tabN) && !(rad === '12px' && pill) && !(rad === '50%' && el.classList.contains('dot'))) out.radius.push(name(el) + ' ' + rad);
    // Rings on things you press or read as a pill: 3:1 against what they sit on.
    if (el.matches('button:not([disabled]), .btn, .chip, .more, a.tile, input, .badge, .datep, .cnt, nav.tabs .n, .stamp, .row .amt.red, .row .amt.good') && bw[0] === 1) {
      const r = ratio(rgb(s.borderTopColor), bgOf(el.parentElement)); if (r < 3) out.ring.push(name(el) + ' ' + r.toFixed(2));
    }
  }
  return out;
}

test.describe('GA Hub house look', () => {
  for (const look of ['warm', 'cool']) for (const scheme of ['light', 'dark']) {
    test(`${look} ${scheme}: nothing under 13px, weights 400/600 only, one 12px radius (circles only for dots), 1px lines, no uppercase, no coloured words, text 4.5:1 and rings 3:1`, async ({ page }) => {
      await page.addInitScript((bg) => localStorage.setItem('dash-look', JSON.stringify({ bg })), look);
      await page.emulateMedia({ colorScheme: scheme });
      await sheets(page, book());
      await open(page);
      await expect(page.locator('html')).toHaveClass(look === 'cool' ? /look-cool/ : /^(?!.*look-cool)/);
      for (const tab of TABS) {
        await page.goto('food/#/' + tab);
        await expect(page.locator(`nav.tabs a[data-nav="${tab}"]`)).toHaveAttribute('aria-current', 'page');
        if (tab === 'products') await page.locator('[data-filter="all"]').click();
        const a = await page.evaluate(audit);
        for (const k of Object.keys(a)) expect(a[k], `${look} ${scheme} #/${tab}: ${k}`).toEqual([]);
      }
    });
  }

  test('Cool clear: the page and the frame take the cool family; Warm clear is the default', async ({ page }) => {
    await sheets(page, book());
    await open(page);
    const warm = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('header')).backgroundColor]);
    await page.evaluate(() => localStorage.setItem('dash-look', JSON.stringify({ bg: 'cool' })));
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/look-cool/);
    const cool = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('header')).backgroundColor]);
    const blue = (s) => { const p = /\(srgb ([^)]+)\)|\(([^)]+)\)/.exec(s); const v = (p[1] || p[2]).split(/[ ,]+/).map(Number); return v[2] - v[0]; };
    expect(blue(warm[0])).toBeLessThan(0); expect(blue(warm[1])).toBeLessThan(0.0001);   // warm: red over blue
    expect(blue(cool[0])).toBeGreaterThan(0); expect(blue(cool[1])).toBeGreaterThan(0);  // cool: blue over red
  });

  test('controls: every one rests on the same clear 1px line (never ink), 12px corners, 14px/600, 36px tall; hover = the pale grey fill (the owner, 12 Nov 2026) and a thin grey line (20 Dec 2026), and nothing moves', async ({ page }) => {
    await sheets(page, book());
    await open(page);
    for (const tab of ['home', 'orders', 'products', 'ga']) {
      await page.goto('food/#/' + tab);
      await expect(page.locator(`nav.tabs a[data-nav="${tab}"]`)).toHaveAttribute('aria-current', 'page');
      const ctls = page.locator('#view button:visible, #view a.btn:visible, #view .chip:visible, #view a.tile:visible');
      const n = await ctls.count();
      expect(n).toBeGreaterThan(0);
      const ink = await page.evaluate(() => getComputedStyle(document.body).color);
      const lines = new Set();
      for (let i = 0; i < n; i++) {
        const el = ctls.nth(i);
        const st = await el.evaluate((e) => { const s = getComputedStyle(e); return { w: s.borderTopWidth, c: s.borderTopColor, r: s.borderTopLeftRadius, fs: s.fontSize, fw: s.fontWeight, h: e.getBoundingClientRect().height, tile: e.classList.contains('tile'), pressed: e.getAttribute('aria-pressed') === 'true' }; });
        expect(st.w).toBe('1px'); expect(st.r).toBe('12px'); expect(st.c).not.toBe(ink); expect(st.h).toBeGreaterThanOrEqual(36);
        if (!st.tile) { expect(st.fs).toBe('14px'); expect(st.fw).toBe('600'); }
        if (!(await el.evaluate((e) => e.matches('.yes, .no')))) lines.add(st.c); // meaning buttons rest on their own colour line
        await el.scrollIntoViewIfNeeded();
        const before = await el.boundingBox();
        await page.mouse.move(0, 0);
        const restBg = await el.evaluate((e) => getComputedStyle(e).backgroundColor);
        await el.hover();
        const hv = await el.evaluate((e) => { const s = getComputedStyle(e); const pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove(); return { os: s.outlineStyle, ow: s.outlineWidth, oc: s.outlineColor, line, bw: s.borderTopWidth, bc: s.borderTopColor, coloured: e.matches('.yes, .no'), bg: s.backgroundColor, hov }; });
        // the owner (12 Nov 2026): every control hovers with the pale grey fill; Owner 20 Dec 2026: plus a thin outline, the quiet grey
        // (a meaning control keeps its own colour, so no new colour shows).
        expect(hv.bw).toBe('1px');
        expect([hv.os, hv.ow], `${tab}: a thin line on hover`).toEqual(['solid', '1px']);
        expect(hv.coloured ? [hv.line, st.c].includes(hv.oc) : hv.oc === hv.line, `${tab}: hover line colour ${hv.oc}`).toBe(true);
        if (hv.coloured) expect(hv.bc, 'keeps its resting colour line').toBe(st.c);
        expect(hv.bg, `${tab}: the pale grey fill on hover`).toBe(hv.hov);
        const after = await el.boundingBox();
        expect(after).toEqual(before);
      }
      expect([...lines], `#/${tab}: one control line`).toHaveLength(1);
    }
  });

  test('read-only pills (counts, badges, date pills, amounts) have no hover; the bottom tabs have no ring, only the colour bar widens', async ({ page }) => {
    const b = book(); b.invoices[1][8] = '2026-01-01';   // an unpaid invoice that is long overdue
    await sheets(page, b);
    await open(page, '#/invoices');
    const pill = page.locator('#view .datep').first();
    await expect(pill).toHaveClass(/late/);
    await pill.hover();
    expect(await pill.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('none');
    await page.goto('food/#/orders');
    for (const sel of ['#view .badge', '#view .amt.red', 'nav.tabs .n.need']) {
      const el = page.locator(sel).first();
      await el.hover();
      expect(await el.evaluate((e) => getComputedStyle(e).outlineStyle), sel).toBe('none');
    }
    const tab = page.locator('nav.tabs a[data-nav="invoices"]');
    const before = await tab.boundingBox();
    await tab.hover();
    await expect.poll(() => tab.locator('.bar').evaluate((e) => e.getBoundingClientRect().width)).toBe(40);
    expect(await tab.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('none');
    expect(await page.locator('nav.tabs a[aria-current="page"]').evaluate((e) => getComputedStyle(e).outlineStyle), 'current tab').toBe('none');
    expect(await tab.boundingBox()).toEqual(before);
  });

  for (const scheme of ['light', 'dark']) {
    test(`${scheme}: meaning-coloured controls (Apply, Not now) hover with the same pale grey fill, no new colour on the line, and keep their resting colour line (tabs are exempt)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await sheets(page, book());
      await open(page, '#/do');
      const ink = await page.evaluate(() => getComputedStyle(document.body).color);
      const look = (el) => el.evaluate((e) => { const s = getComputedStyle(e), own = s.getPropertyValue('--hmc').trim(); // the house meaning colour (house.css)
        const probe = document.createElement('i'); probe.style.color = own; e.appendChild(probe); const oc = getComputedStyle(probe).color; probe.remove();
        const pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove();
        return { os: s.outlineStyle, ow: s.outlineWidth, lc: s.outlineColor, line, own: oc, bc: s.borderTopColor, bg: s.backgroundColor, hov }; });
      const check = (l, what) => {
        expect([l.os, l.ow], what + ': a thin line on hover (20 Dec 2026)').toEqual(['solid', '1px']);
        expect([l.own, l.line].includes(l.lc), what + ': the hover line is its own colour or the quiet grey, never a new colour').toBe(true);
        expect(l.bc, what + ': keeps its resting line in its own colour').toBe(l.own);
        expect(l.bc, what + ': resting line is not ink').not.toBe(ink);
        expect(l.bg, what + ': the pale grey fill on hover (12 Nov 2026)').toBe(l.hov);
      };
      for (const v of ['Apply', 'Not now']) {
        const b = page.locator(`#view .card[data-key^="PRICE-"] button[data-v="${v}"]`);
        await page.mouse.move(0, 0); const rest = await b.evaluate((e) => getComputedStyle(e).backgroundColor);
        await b.hover(); check({ ...(await look(b)), rest }, v);
      }
    });
  }

  test('count pills are one fixed size: 30 x 24px for 1 and 2 digits, 14px, centred, round ends', async ({ page }) => {
    const b = book(); for (let i = 0; i < 10; i++) b.cards.push(['CHK-' + i, 'check', 'Orders', 'Sample check ' + i, '{}', ago(1)]);
    await sheets(page, b);
    await open(page, '#/products');
    await page.locator('[data-filter="all"]').click();
    const measure = () => page.evaluate(() => [...document.querySelectorAll('.cnt, nav.tabs .n')].filter((e) => e.getBoundingClientRect().width > 1).map((e) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [e.textContent, r.width, r.height, s.borderTopLeftRadius, s.justifyContent, s.lineHeight, e.scrollWidth <= e.clientWidth, e.matches('nav.house-tabs .ht > .n')]; }));
    let sizes = await measure();
    expect(sizes.map((x) => x[0]).sort()).toEqual(['1', '13', '2', '2']);   // product groups 2 and 1, Home 13 (two digits), Orders 2
    // Bottom-tab counts (Home 13, Orders 2) are a corner ring (tab picks, 2 Nov) holding a 14px number (the owner's pick A): 24 x 24 for 1 and 2
    // digits, 12px ends, 22px line. Every other count is the 30 x 24 pill.
    const check = (x, why) => x[7] ? (expect([x[2], x[1], x[3], x[4], x[5], x[6]], why + x[0]).toEqual([24, 24, '12px', 'center', '22px', true]))
      : expect(x.slice(1, 7), why + x[0]).toEqual([30, 24, '12px', 'center', '22px', true]);
    expect(sizes.filter((x) => x[7]).map((x) => x[0]).sort(), 'the tab counts').toEqual(['13', '2']);
    for (const x of sizes) check(x, 'count ');
    // The same with a wider fallback font (as on a machine without Lexend): the boxes keep their size and two digits still fit.
    await page.addStyleTag({ content: '.cnt, nav.tabs .n { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
    sizes = await measure();
    for (const x of sizes) check(x, 'wide font, count ');
  });

  for (const look of ['warm', 'cool']) {
    test(`${look} clear: the control line is 3:1 or better on the page and on a card (light mode, where it is faintest)`, async ({ page }) => {
      await page.addInitScript((bg) => localStorage.setItem('dash-look', JSON.stringify({ bg })), look);
      await page.emulateMedia({ colorScheme: 'light' });
      await sheets(page, book());
      await open(page);
      const r = await page.evaluate(() => {
        const probe = (v) => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        const rgb = (s) => { const m = /\(srgb ([^)]+)\)|\(([^)]+)\)/.exec(s), v = (m[1] || m[2]).split(/[ ,/]+/).filter(Boolean).map(Number), k = m[1] ? 255 : 1; return [v[0] * k, v[1] * k, v[2] * k]; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const ctl = rgb(probe('--ctl'));
        return { page: ratio(ctl, rgb(probe('--bg'))), card: ratio(ctl, rgb(probe('--surface'))), btn: getComputedStyle(document.querySelector('#view .btn:not(.yes):not(.no), #view .more, #view .chip')).borderTopColor === probe('--ctl') }; // yes / no rest on their own colour
      });
      expect(r.page).toBeGreaterThanOrEqual(3);
      expect(r.card).toBeGreaterThanOrEqual(3);
      expect(r.btn).toBe(true);
    });
  }

  test('count pills: only 3+ digits grow past 30px', async ({ page }) => {
    const b = book(); for (let i = 0; i < 120; i++) b.cards.push(['CHK-' + i, 'check', 'Orders', 'Sample check ' + i, '{}', ago(1)]);
    await sheets(page, b);
    await open(page);
    await expect(page.locator('#n-home')).toHaveText('123');
    await expect(page.locator('#n-home')).toHaveClass(/wide/);
    await expect(page.locator('#n-orders')).not.toHaveClass(/wide/);
    const w = await page.locator('#n-home').evaluate((e) => [e.getBoundingClientRect().width, e.scrollWidth <= e.clientWidth]);
    expect(w[0]).toBeGreaterThan(30); expect(w[1]).toBe(true);
  });

  test('no solid colour fills: counts, badges, date pills, amounts and the chosen filter are rings or light tints', async ({ page }) => {
    const b = book(); b.invoices[1][8] = '2026-01-01';
    await sheets(page, b);
    await open(page, '#/orders');
    await page.locator('[data-ofilter="check"]').click();
    const fills = async () => page.evaluate(() => [...document.querySelectorAll('.cnt, nav.tabs .n, .badge, .datep, .amt, .chip[aria-pressed="true"], .tile .v, .stamp')].filter((e) => e.getBoundingClientRect().width > 1).map((e) => {
      const s = getComputedStyle(e).backgroundColor, m = /\(srgb ([^)]+)\)|\(([^)]+)\)/.exec(s), v = (m[1] || m[2]).split(/[ ,/]+/).filter(Boolean).map(Number), k = m[1] ? 255 : 1;
      const [r, g, bl] = [v[0] * k, v[1] * k, v[2] * k], a = v[3] === undefined ? 1 : v[3];
      return { el: e.className + ' ' + e.textContent.trim().slice(0, 20), a, light: (r + g + bl) / 3 };
    }).filter((x) => x.a > 0 && x.light < 200));   // a fill that is not a light tint
    expect(await fills()).toEqual([]);
    await page.goto('food/#/invoices');
    expect(await fills()).toEqual([]);
    await page.goto('food/#/home');
    expect(await fills()).toEqual([]);
  });

  test('Main: the first card is the Next card (1px ink edge, the late order first), tab counts are rose rings, the payment date pill on Invoices shows how close it is', async ({ page }) => {
    const b = book(); const soon = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10); b.invoices[1][8] = soon;
    await sheets(page, b);
    await open(page);
    const next = page.locator('#view [data-hm="next"]');
    await expect(next).toHaveCount(1);
    await expect(next.locator('h3')).toHaveText('Next');
    await expect(next.locator('.hm-what')).toHaveText('Order #9003: not at GA');   // late beats waiting
    expect(await next.evaluate((e) => getComputedStyle(e).borderTopColor)).toBe(await page.evaluate(() => getComputedStyle(document.body).color));
    await expect(page.locator('#view [data-hm="needs"] .hm-head .cnt.need')).toHaveText('3');
    await expect(page.locator('#n-orders')).toHaveText('2');   // Items differ + Not at GA
    await page.goto('food/#/invoices');
    const tile = page.locator('#view a.tile', { hasText: 'Next GA payment due' });
    await expect(tile.locator('.datep')).toHaveText('in 3 days');
    await expect(tile.locator('.datep')).toHaveClass(/soon/);
  });

  test('friendly empty states: nothing to answer shows ONE "Nothing needs you", unless an order never reached GA (then that is the Next card)', async ({ page }) => {
    const b = book(); b.cards = [];
    await sheets(page, b);
    await open(page);
    await expect(page.locator('#view [data-hm="next"] .hm-what')).toHaveText('Order #9003: not at GA');
    await expect(page.locator('#view [data-hm="next"] .hm-what a')).toHaveAttribute('href', '#/orders?late');
    await expect(page.locator('#view [data-hm="empty"]')).toHaveCount(0);
    await page.goto('food/#/do');
    await expect(page.locator('#view .needs .cnt.ok')).toHaveText('0');
    await expect(page.locator('#view > .card').first()).toContainText('1 order is not at GA');
    await expect(page.locator('#view > .card').first().locator('a.btn')).toHaveAttribute('href', '#/orders?late');
    await expect(page.locator('#view .empty')).toHaveCount(0);
    const c = book(); c.cards = []; c.orders = c.orders.filter((o, i) => i === 0 || o[26] !== 'Not at GA');
    await page.unroute(SHEETS);
    await sheets(page, c);
    await page.goto('food/#/home');
    await page.locator('#refresh').click();
    await expect(page.locator('#view [data-hm="empty"]')).toHaveCount(1);
    await expect(page.locator('#view [data-hm="empty"]')).toContainText('Nothing needs you');
    await expect(page.locator('#view [data-hm="next"]')).toHaveCount(0);
    await page.goto('food/#/do');
    await expect(page.locator('#view > .card .empty')).toContainText('Nothing needs you');
    await page.goto('food/#/orders');
    await page.locator('[data-ofilter="low"]').click();
    await page.locator('[data-ofilter="sub"]').click();
    await page.locator('[data-ofilter="ga"]').click();
    await expect(page.locator('#view .row')).toHaveCount(1);   // only the one waiting
    await page.goto('food/#/products');
    await page.locator('[data-find]').fill('nothing like this');
    await expect(page.locator('#view .empty')).toContainText('No products match');
  });

  test('a phone (390px): no sideways scroll on any tab, every control is 44px tall, tab counts are a dot at the icon\'s top right', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await sheets(page, book());
    await open(page);
    for (const tab of TABS) {
      await page.goto('food/#/' + tab);
      await expect(page.locator(`nav.tabs a[data-nav="${tab}"]`)).toHaveAttribute('aria-current', 'page');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, '#/' + tab).toBeLessThanOrEqual(0);
      const short = await page.evaluate(() => [...document.querySelectorAll('#view button, #view a.btn, #view .chip, header .btn')].filter((e) => e.getBoundingClientRect().width > 1 && e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim()));
      expect(short, '#/' + tab).toEqual([]);
    }
    // the owner's pick b (2 Nov): on a phone the count is an 8px dot just off the icon's top-right corner, and never moves the icon or word.
    const c = await page.locator('#n-home').evaluate((e) => { const r = e.getBoundingClientRect(), t = e.parentElement.getBoundingClientRect(), i = e.parentElement.querySelector('.hic').getBoundingClientRect();
      return { pos: getComputedStyle(e).position, w: r.width, h: r.height, gap: r.left - i.right, top: r.top - i.top, inside: r.right <= t.right, iconMid: Math.abs((i.left + i.right) / 2 - (t.left + t.right) / 2) }; });
    expect(c.pos).toBe('absolute');
    expect([c.w, c.h]).toEqual([8, 8]);
    expect(c.gap).toBeGreaterThanOrEqual(0);
    expect(c.gap).toBeLessThanOrEqual(3);
    expect(Math.abs(c.top)).toBeLessThanOrEqual(2);
    expect(c.inside).toBe(true);
    expect(c.iconMid, 'the icon stays centred').toBeLessThan(1);
  });
  // Roadmap 3 (the owner, 10 Nov 2026): a Brands view in More. Per brand: orders, sales, profit, low-profit orders against the brand's
  // own minimum (MIN_PROFIT_<BRAND>), the recipes sold and their data sheets, and the newest GA price list. Every row is invented.
  test('Brands: one block per brand with orders, sales, profit, low-profit count against MIN_PROFIT_<BRAND>, recipes and price list date', async ({ page }) => {
    const b = book(), h = b.orders[0].concat(['placed_at', 'shop_lines', 'sale_inc_vat', 'profit_est'].filter((c) => !b.orders[0].includes(c)));
    const recent = new Date(Date.now() - 2 * 864e5).toISOString(), old = '2026-01-05T09:00:00Z';
    const row = (no, brand, inc, profit, at, code) => { const r = h.map(() => ''); const set = (c, v) => { r[h.indexOf(c)] = v; };
      set('order_no', no); set('source', 'Shopify'); set('brand', brand); set('status', 'Invoiced'); set('sale_inc_vat', inc); set('profit_est', profit); set('placed_at', at);
      set('shop_lines', JSON.stringify([{ code, qty: 1 }])); return r; };
    b.orders = [h, row('9401', 'DDF', '65.00', '20.00', recent, 'AAA0012KZPSXZZZ'), row('9402', 'DDF', '40.00', '9.00', old, 'AAA0012KZPSXZZZ'),
      row('9403', 'SMP', '50.00', '9.00', recent, 'ZZZ0006KZPSXZZZ')];
    b.codes = [['kind', 'code', 'name', 'discount_codes', 'notes', 'active'], ['brand', 'DDF', 'Designer Dog Foods', '', '', 'Y'], ['brand', 'SMP', 'Sample Brand FAKE', '', '', 'Y']];
    b.settings = b.settings.concat([['MIN_PROFIT_SMP', '5', '']]);
    b.pricelists = [['message_id', 'received', 'from', 'subject', 'file_ids', 'status'], ['m1', '2026-09-01T08:00:00Z', 'x', 'Old SAMPLE list', 'FILEOLD0000000000000000001', 'waiting'],
      ['m2', '2026-10-28T08:00:00Z', 'x', 'SAMPLE price list', 'FILEPL00000000000000000001', 'waiting']];
    b.products[0] = b.products[0].concat(['data_sheet_url']); b.products[1] = b.products[1].concat(['https://example.test/sheet-FAKE.pdf']);
    await sheets(page, b);
    await open(page, '#/brands');
    await expect(page.locator('#view .needs')).toHaveText('Brands');
    const ddf = page.locator('#view .tiles[data-brand="DDF"]'), smp = page.locator('#view .tiles[data-brand="SMP"]');
    await expect(ddf.locator('.tile').nth(0)).toContainText('1last 30 days · 2 in all');
    await expect(ddf.locator('.tile').nth(1)).toContainText('£65.00');
    await expect(ddf.locator('.tile').nth(1)).toContainText('£105.00 in all');
    await expect(ddf.locator('.tile').nth(2)).toContainText('£29.00 in all');
    await expect(ddf.locator('.tile').nth(3)).toContainText('Under £15 profit1');   // MIN_PROFIT 15: the £9 order
    await expect(smp.locator('.tile').nth(3)).toContainText('Under £5 profit0');     // MIN_PROFIT_SMP 5 wins: £9 is fine
    await expect(smp.locator('.tile').nth(3)).toContainText('MIN_PROFIT_SMP');
    await expect(page.locator('#view')).toContainText('Sample Brand FAKE (SMP)');
    const card = page.locator('#view .card').first();
    await expect(card).toContainText('1 recipe sold · data sheet linked for 1');
    await expect(card).toContainText('Sample Doodle');
    await expect(card).toContainText('GA price list: 28/10/26 · SAMPLE price list');
    await expect(card.locator('a', { hasText: 'Price list' })).toHaveAttribute('href', /FILEPL00000000000000000001/);
    await expect(page.locator('#view .card').nth(1)).toContainText('ZZZ0006KZPSXZZZ (no data sheet)');
  });
});
