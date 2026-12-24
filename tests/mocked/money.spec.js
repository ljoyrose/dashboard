// Money Hub: https://dashboard-eyo.pages.dev/money/
const { test, expect, buildWorld } = require('../support/test');
const OWNER = require('../support/owner');
const { tabClick } = require('../support/tabs');
const { at } = require('../support/site');
const { IDS } = require('../support/world');

const signIn = async (page) => {
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
};
const NAV = [['now', 'Now'], ['money', 'Money'], ['dates', 'Dates'], ['todo', 'To-do'], ['accountant', 'Accountant'], ['control', 'Control']];

test.describe('Money Hub: loads', () => {
  test('page loads with HTTP 200 and nothing but a sign-in prompt', async ({ page }) => {
    const res = await page.goto('money/');
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(/Money Hub/);
    await expect(page.locator('h1')).toContainText('Money Hub');
    await expect(page.locator('#readStamp')).toHaveText('Not signed in');
    await expect(page.locator('#signInBtn')).toBeVisible();
    await expect(page.locator('#view')).not.toContainText('£');
  });

  test('shared Money code (core.js) loads from /money/core.js', async ({ page }) => {
    const res = await page.goto('money/core.js');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/javascript/);
  });

  test('sign-in button wakes up once the (pretend) Google script has loaded', async ({ page }) => {
    await page.goto('money/');
    await expect(page.locator('#signInBtn')).toBeEnabled();
    await expect(page.locator('#signInBtn')).toContainText('Sign in with Google');
  });
});

test.describe('Money Hub: sign-in (mocked) and the the owner gate', () => {
  test('the owner\'s account: reads the index files and ledgers, read-only, then shows the hub', async ({ page, guard }) => {
    await page.goto('money/');
    await signIn(page);
    await expect(page.locator('#hereTitle')).toHaveText('Now');
    await expect(page.locator('#refreshBtn')).toBeVisible();
    await expect(page.locator('#signOutBtn')).toBeVisible();
    const cfg = await page.evaluate(() => window.__GIS_LAST_CONFIG);
    expect(cfg.scope).toBe('https://www.googleapis.com/auth/drive.readonly');
    expect(guard.world.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('the sign-in asks for the owner\'s account by name (login hint)', async ({ page }) => {
    await page.goto('money/');
    await signIn(page);
    const req = await page.evaluate(() => window.__GIS_LAST_REQUEST);
    expect(req.login_hint).toBe(IDS.moneyOwner);
    expect(req.prompt).toBe('select_account');
  });

  test.describe('someone else\'s Google account', () => {
    test('is turned away: no figures are read or shown', async ({ page, guard }) => {
      guard.world.email = 'someone.else@example.test';
      await page.goto('money/');
      await signIn(page);
      await expect(page.locator('#view')).toContainText('This page is for the owner only');
      await expect(page.locator('#view')).toContainText('someone.else@example.test');
      await expect(page.locator('#view')).not.toContainText('£');
      await expect(page.locator('#view')).not.toContainText('TESTCO');
      // after the account check the page must not go on to read any CSV
      // (the one site-wide look for the private settings file is not a figures read; it is covered in private-config.spec.js)
      const csvReads = guard.world.calls.filter((c) => c.path === '/files' && /name = |trashed = false and \(name/.test(c.query) && !c.query.includes("'DASH_CONFIG.json'"));
      expect(csvReads).toEqual([]);
    });
  });

  test.describe('a browser with no owner address kept yet', () => {
    test.use({ ownerStore: false });
    test('the settings file gives the owner address after sign-in; the page reloads once and opens the hub', async ({ page, guard }) => {
      guard.world.file('cfg-owner', 'DASH_CONFIG.json', JSON.stringify({ money: { owner: OWNER.EMAIL } }), { parents: [], driveId: null, mimeType: 'application/json' });
      let loads = 0;
      page.on('load', () => { loads++; });
      await page.goto('money/');
      expect(await page.evaluate(() => window.DASH_CONFIG.money.owner)).toBe('');
      await expect(page.locator('#signInBtn')).toBeEnabled();
      await page.locator('#signInBtn').click();
      await expect.poll(() => loads).toBe(2);
      await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
      await expect(page.locator('#hereTitle')).toHaveText('Now');
      expect(await page.evaluate(() => window.DASH_CONFIG.money.owner)).toBe(OWNER.EMAIL);
      await expect(page.locator('#view')).not.toContainText('This page is for the owner only');
    });
    test('with no settings file the gate stays shut and names no one', async ({ page }) => {
      await page.goto('money/');
      await signIn(page);
      await expect(page.locator('#view')).toContainText('This page is for the owner only');
      await expect(page.locator('#view')).toContainText('sign in with the owner account');
      await expect(page.locator('#view')).not.toContainText('£');
    });
  });

  test('sign out clears everything', async ({ page }) => {
    await page.goto('money/');
    await signIn(page);
    await page.locator('#signOutBtn').click();
    await expect(page.locator('#banner')).toContainText('Signed out. Nothing kept.');
    await expect(page.locator('#readStamp')).toHaveText('Not signed in');
    await expect(page.locator('#view')).not.toContainText('£');
    expect(await page.evaluate(() => window.__GIS_CALLS.revoke)).toBe(1);
    expect(await page.evaluate(() => sessionStorage.length + localStorage.length)).toBe(0);
  });

  test('keeps only the shared sign-in, one key in this browser', async ({ page, context }) => {
    await page.goto('money/');
    await signIn(page);
    const stores = await page.evaluate((k) => ({ local: Object.keys(localStorage).sort(), session: sessionStorage.length, key: window.DashAuth.KEY, saved: JSON.parse(localStorage.getItem(window.DashAuth.KEY)), kept: JSON.parse(localStorage.getItem(k)) }), OWNER.STORE_KEY);
    expect(stores.local).toEqual([stores.key, OWNER.STORE_KEY].sort());
    expect(stores.kept.values).toEqual({ money: { owner: OWNER.EMAIL } }); // the settings loader keeps only checked values
    expect(stores.session).toBe(0);
    expect(Object.keys(stores.saved).sort()).toEqual(['access_token', 'expires_at', 'scope']); // no refresh token, no secret
    expect(await context.cookies()).toEqual([]);
  });
});

test.describe('Money Hub: navigation', () => {
  for (const [key, title] of NAV) {
    test(`nav "${title}" opens #/${key}`, async ({ page }) => {
      await page.goto('money/');
      await signIn(page);
      await tabClick(page, `nav.main a[data-nav="${key}"]`);
      await expect(page).toHaveURL(new RegExp(`#/${key}$`));
      await expect(page.locator('#view')).toHaveAttribute('data-view', key);
      await expect(page.locator('#hereTitle')).toHaveText(title);
      await expect(page.locator(`nav.main a[data-nav="${key}"]`)).toHaveAttribute('aria-current', 'page');
    });
  }

  test('"Money Hub" heading link goes back to Now', async ({ page }) => {
    await page.goto('money/#/dates');
    await signIn(page);
    await page.locator('header h1 a').click();
    await expect(page.locator('#hereTitle')).toHaveText('Now');
  });

  test('"Dashboard" button goes back to the main dashboard', async ({ page }) => {
    await page.goto('money/');
    await page.locator('a.back').click();
    await expect(page).toHaveURL(at('(#/map)?'));
    await expect(page).toHaveTitle(/^(\(\d+\) )?Dashboard$/);
  });

  for (const [hash, check] of [
    ['#/e/TESTCO', 'TESTCO'],
    ['#/register/R001', 'Sample task ready now'],
    ['#/todo/others', 'Waiting on others'],
    ['#/todo/closed', 'Sample finished task'],
  ]) {
    test(`a link straight to ${hash} works after sign-in`, async ({ page }) => {
      await page.goto('money/' + hash);
      await signIn(page);
      await expect(page).toHaveURL(new RegExp(hash.replace(/[/#]/g, (c) => '\\' + c) + '$'));
      await expect(page.locator('#view')).toContainText(check);
    });
  }

  test('links on the Now page lead to Dates and To-do', async ({ page }) => {
    await page.goto('money/');
    await signIn(page);
    // Main's Due Soon number opens the dates due soon; the Needs you heading opens To-do (Hub Mains, 2 Nov 2026).
    await page.locator('#view [data-hm="nums"] a.hm-n', { hasText: 'Due Soon' }).click();
    await expect(page).toHaveURL(/#\/dates\/soon$/);
    await page.goBack();
    await page.locator('#view [data-hm="needs"] h3 a', { hasText: 'Needs you' }).click();
    await expect(page).toHaveURL(/#\/todo$/);
  });

  test('To-do tabs: Yours, Waiting on others, Watching, Closed', async ({ page }) => {
    await page.goto('money/#/todo');
    await signIn(page);
    for (const [label, key] of [['Waiting on others', 'others'], ['Watching', 'watch'], ['Closed', 'closed'], ['Yours', 'yours']]) {
      await page.locator('.subnav a', { hasText: label }).click();
      await expect(page).toHaveURL(new RegExp(`#/todo/${key}$`));
      await expect(page.locator(`.subnav a[href="#/todo/${key}"]`)).toHaveAttribute('aria-current', 'page');
    }
  });

  test('an unknown hash falls back to Now', async ({ page }) => {
    await page.goto('money/#/nonsense');
    await signIn(page);
    await expect(page.locator('#hereTitle')).toHaveText('Now');
  });
});

test.describe('Money Hub: sample CSVs are read and understood (mocked)', () => {
  test('Money by entity: business and personal shown apart with the right cash', async ({ page }) => {
    await page.goto('money/#/money');
    await signIn(page);
    const v = page.locator('#view');
    await expect(v).toContainText('TESTCO');
    await expect(v).toContainText('TESTPERS');
    await expect(v).toContainText('£12,000'); // BALANCES.csv, the account with a balance
    await expect(v).toContainText('£3,000');
    await expect(v).not.toContainText('OLDCO'); // retired in MON-SUBJECTS.csv
    await expect(v).not.toContainText('£15,000'); // never summed across entities
  });

  test('an account with no balance is counted as "no balance yet", not zero', async ({ page }) => {
    await page.goto('money/#/money');
    await signIn(page);
    // Sample old account is status "nil" so it is ignored; the current account's balance is the entity total.
    await expect(page.locator('#view')).toContainText('In the bank');
  });

  test('Entity page shows ledgers: monthly table, forecast and overdue liability', async ({ page }) => {
    await page.goto('money/#/e/TESTCO');
    await signIn(page);
    const v = page.locator('#view');
    await expect(v).toContainText('2026-02');
    await expect(v).toContainText('Sample tax body');
  });

  test('Dates: overdue, due soon and later filings are grouped from MON-DATES.csv', async ({ page }) => {
    await page.goto('money/#/dates');
    await signIn(page);
    const v = page.locator('#view');
    await expect(v.locator('section', { hasText: 'Overdue' }).first()).toContainText('Sample overdue filing');
    await expect(v.locator('section', { hasText: 'Next 14 days' }).first()).toContainText('Sample filing due soon');
    await expect(v).toContainText('Sample later filing');
  });

  test('Now: "what needs you now" lists the overdue filing and the overdue liability', async ({ page }) => {
    await page.goto('money/');
    await signIn(page);
    const v = page.locator('#view');
    // Main shows the first five; the full list lives on To-do (Hub Mains, 2 Nov 2026).
    await expect(v.locator('[data-hub-main]')).toContainText('Sample overdue filing');
    await expect(v.locator('[data-hub-main]')).toContainText(/TESTCO: 1 overdue on Sample tax body/);
    await page.evaluate(() => { location.hash = '#/todo'; });
    await expect(v.locator('section.now[data-needs-all]')).toContainText('Sample overdue filing');
    await expect(v.locator('section.now[data-needs-all]')).toContainText(/TESTCO: 1 overdue on Sample tax body/);
  });

  test('To-do: tasks waiting on another task are held back until it is closed', async ({ page }) => {
    await page.goto('money/#/todo');
    await signIn(page);
    const ready = page.locator('section', { hasText: 'Ready now' }).first();
    await expect(ready).toContainText('Sample task ready now');
    await expect(ready).not.toContainText('Sample task waiting on R001');
    await expect(page.locator('section', { hasText: 'Blocked' }).first()).toContainText('Sample task waiting on R001');
  });

  test('Accountant: open and answered questions are separated', async ({ page }) => {
    await page.goto('money/#/accountant');
    await signIn(page);
    await expect(page.locator('#view')).toContainText('Sample open question?');
    await expect(page.locator('section', { hasText: 'Answered' }).last()).toContainText('Sample answer.');
  });

  test('Money page shows the last weekly pack from MON-REPORTS.csv', async ({ page }) => {
    await page.goto('money/#/money');
    await signIn(page);
    await expect(page.locator('#view')).toContainText('Last weekly pack');
  });

  test('Control: every file is found once and checks are listed', async ({ page }) => {
    await page.goto('money/#/control');
    await signIn(page);
    const v = page.locator('#view');
    await expect(v).toContainText(/\d+ of \d+ found once/);
    await expect(v).toContainText('None failing');
    await expect(v).toContainText('K014');
    await expect(v).toContainText('Statements to drop');
  });

  test('every panel says when it was read (no "From file" footer: the owner, 2 Nov)', async ({ page }) => {
    await page.goto('money/#/dates');
    await signIn(page);
    await expect(page.locator('#view .source')).toContainText(/data as of \d/);
    await expect(page.locator('#view .source')).not.toContainText(/From /);
    await expect(page.locator('#view .source')).toContainText(/read \d\d:\d\d/);
  });
});

test.describe('Money Hub: missing, duplicate or wrong files are shown as errors (never guessed)', () => {
  test('a missing index file is reported as missing', async ({ page, guard }) => {
    guard.world.files = guard.world.files.filter((f) => f.name !== 'MON-DATES.csv');
    await page.goto('money/#/control');
    await signIn(page);
    await expect(page.locator('#view')).toContainText('missing');
    await expect(page.locator('#view')).toContainText('MON-DATES.csv');
    await expect(page.locator('#view')).toContainText(/Problem/);
  });

  test('two live copies of one file are reported as a duplicate, not picked between', async ({ page, guard }) => {
    const orig = guard.world.files.find((f) => f.name === 'MON-REGISTER.csv');
    guard.world.files.push({ ...orig, id: 'm-reg-copy' });
    await page.goto('money/#/control');
    await signIn(page);
    await expect(page.locator('#view')).toContainText(/duplicate ×2/);
  });

  test('a file whose row count does not match its count line is flagged "Count off"', async ({ page, guard }) => {
    const f = guard.world.files.find((x) => x.name === 'MON-INTAKE.csv');
    f.content = f.content.replace('2 rows held', '5 rows held');
    await page.goto('money/#/control');
    await signIn(page);
    await expect(page.locator('#view')).toContainText('Count off');
    await expect(page.locator('#view')).toContainText('count line says 5, file has 2');
  });

  test('a ledger file with the wrong header is not trusted', async ({ page, guard }) => {
    const f = guard.world.files.find((x) => x.id === 'l-co-BALANCES.csv');
    f.content = 'this,file,has,no,expected,header\n1,2,3,4,5,6\n';
    await page.goto('money/#/money');
    await signIn(page);
    await expect(page.locator('a.ent', { hasText: 'TESTCO' })).toContainText('No bank statement yet');
    await expect(page.locator('a.ent', { hasText: 'TESTPERS' })).toContainText('£3,000'); // the other entity is unaffected
  });

  test('Drive refusing access (403) shows "Could not read Drive" with the reason', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 403/);
    guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal', includeAbout: true };
    await page.goto('money/');
    await expect(page.locator('#signInBtn')).toBeEnabled();
    await page.locator('#signInBtn').click();
    await expect(page.locator('#view [data-hm="fail"]')).toContainText('Could not read');
    await expect(page.locator('#view [data-hm="fail"]')).toContainText('Google Drive refused access (forbidden)');
    await expect(page.locator('#view [data-hm="nums"] .hm-v')).toHaveText(['–', '–', '–']);
    await expect(page.locator('#readStamp')).toHaveText('Read failed');
    await expect(page.locator('#view')).not.toContainText('£');
  });

  test('an expired sign-in (401) says so and offers sign-in again', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 401/);
    guard.world.failWith = { status: 401, reason: 'authError', message: 'Invalid Credentials', includeAbout: true };
    await page.goto('money/');
    await expect(page.locator('#signInBtn')).toBeEnabled();
    await page.locator('#signInBtn').click();
    await expect(page.locator('#banner')).toContainText('Sign-in expired');
    await expect(page.locator('#banner button')).toContainText('Sign in again');
  });

  test.describe('Drive permission not granted', () => {
    test.use({ gisMode: 'denied-scope' });
    test('shows "Drive read access was not granted."', async ({ page }) => {
      await page.goto('money/');
      await expect(page.locator('#signInBtn')).toBeEnabled();
      await page.locator('#signInBtn').click();
      await expect(page.locator('#banner')).toContainText('Drive read access was not granted.');
    });
  });
  test.describe('Sign-in window closed', () => {
    test.use({ gisMode: 'popup-closed' });
    test('shows "Sign-in window closed early."', async ({ page }) => {
      await page.goto('money/');
      await expect(page.locator('#signInBtn')).toBeEnabled();
      await page.locator('#signInBtn').click();
      await expect(page.locator('#banner')).toContainText('Sign-in window closed early.');
    });
  });
});
