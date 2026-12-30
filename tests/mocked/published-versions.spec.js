const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const LIST = (fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8').match(/^ *cp -r (.*) _site\/$/m) || [])[1].split(' ');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const VA = 'aaaaaaaaaaaa', VB = 'bbbbbbbbbbbb';

test.use({ serviceWorkers: 'allow' });
test.setTimeout(120000);

function site(from, mark, v) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pub-' + mark + '-'));
  for (const f of LIST) if (fs.existsSync(path.join(from, f))) fs.cpSync(path.join(from, f), path.join(dir, f), { recursive: true });
  fs.appendFileSync(path.join(dir, 'cdhub/meds-register.js'), '\nwindow.PUB_MEDS = ' + JSON.stringify(mark) + ';\n');
  const asset = path.join(dir, 'cdhub/asset-types.json');
  const types = JSON.parse(fs.readFileSync(asset, 'utf8'));
  fs.writeFileSync(asset, JSON.stringify(Object.assign(types, { pub_mark: mark })));
  if (!v) {
    fs.rmSync(path.join(dir, 'ver.js'), { force: true });
    const strip = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) strip(q); else if (e.name.endsWith('.html')) fs.writeFileSync(q, fs.readFileSync(q, 'utf8').replace(/<script src="[./]*ver\.js"><\/script>\n?/g, '')); } };
    strip(dir);
    fs.writeFileSync(path.join(dir, 'sw.js'), fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').replace(" 'ver.js',", ''));
  }
  if (v) execSync('node --input-type=module -e ' + JSON.stringify('import { versionSite } from ' + JSON.stringify(path.join(ROOT, 'tools/build-site/version.mjs')) + '; versionSite(' + JSON.stringify(dir) + ', ' + JSON.stringify(v) + ');'));
  return dir;
}

test('three publishes in one browser: the one live now, then two versioned ones; page and scripts always of one publish, with and without signal @regression', async ({ browser }) => {
  const dirs = { 0: site(ROOT, '0', ''), A: site(ROOT, 'A', VA), B: site(ROOT, 'B', VB) };
  expect(fs.existsSync(path.join(dirs[0], 'ver.js'))).toBe(false);
  expect(fs.readFileSync(path.join(dirs[0], 'cdhub/index.html'), 'utf8')).not.toContain('ver.js');
  let live = dirs[0];
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(live, p);
    if (!file.startsWith(live) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': /\.html$/.test(file) ? 'no-cache' : 'max-age=600' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = 'http://localhost:' + server.address().port + '/';
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  const errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (r.url().startsWith(base)) asked.push(r.url().slice(base.length)); });
  await context.route(/^https?:\/\/(?!localhost[:/])/, (r) => r.abort());
  const open = async (where) => { asked.length = 0; await page.goto(base + where); await page.waitForLoadState('load'); };
  const meds = () => page.evaluate(() => medsLib().then(() => window.PUB_MEDS));
  const assets = async () => {
    const got = page.waitForResponse((r) => /\/asset-types\.json(\?|$)/.test(r.url()));
    await page.evaluate(() => { ASSET.types = null; ASSET.err = null; ASSET.pending = null; return Promise.resolve(assetStart()).catch(() => null); });
    return JSON.parse(await (await got).text()).pub_mark;
  };
  const swOn = async (v) => { await expect.poll(() => page.evaluate((m) => caches.keys().then((k) => k.length === 1 && (m ? k[0].endsWith('-' + m) : !/-[0-9a-f]{12}$/.test(k[0])) && !!navigator.serviceWorker.controller), v), { timeout: 30000 }).toBe(true); };
  const ownAsked = (v) => asked.filter((u) => /\.(js|css)(\?|$)/.test(u) && !/(^|\/)sw\.js(\?|$)/.test(u)).filter((u) => (v ? !u.includes('?v=' + v) : /\?v=/.test(u)));

  await open('cdhub/');
  expect(ownAsked('')).toEqual([]);
  expect(await meds()).toBe('0');
  await swOn('');
  await open('cdhub/');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await meds()).toBe('0');

  live = dirs.A;
  await context.setOffline(true);
  await open('cdhub/');
  expect(await page.evaluate(() => typeof BLDVer)).toBe('undefined');
  expect(await meds()).toBe('0');
  await context.setOffline(false);
  await open('cdhub/');
  await swOn(VA);
  expect(await page.evaluate(() => BLDVer.v)).toBe(VA);
  expect(ownAsked(VA)).toEqual([]);
  expect(await meds()).toBe('A');
  expect(asked).toContain('cdhub/meds-register.js?v=' + VA);
  await open('cdhub/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VA);
  expect(await meds()).toBe('A');
  expect(await assets()).toBe('A');
  expect(asked).toContain('cdhub/asset-types.json?v=' + VA);

  await context.setOffline(true);
  await open('cdhub/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VA);
  expect(await meds()).toBe('A');
  await context.setOffline(false);

  live = dirs.B;
  expect(await page.evaluate(() => ckrLib1().then(() => !!window.BLDChecksRegister))).toBe(true);
  await open('cdhub/');
  await swOn(VB);
  await context.setOffline(true);
  await open('cdhub/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VB);
  expect(await meds()).toBe('B');
  await context.setOffline(false);
  await open('cdhub/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VB);
  expect(ownAsked(VB)).toEqual([]);
  expect(await meds()).toBe('B');
  expect(await assets()).toBe('B');

  await open('cdhub/staff/');
  expect(new URL(page.url()).pathname).toBe('/cdhub/staff/');
  expect(new URL(page.url()).search).toBe('');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VB);
  expect(ownAsked(VB)).toEqual([]);
  await context.setOffline(true);
  await open('cdhub/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VB);
  expect(await meds()).toBe('B');
  await context.setOffline(false);

  await open('factory/');
  expect(await page.evaluate(() => BLDVer.v)).toBe(VB);
  expect(ownAsked(VB)).toEqual([]);
  await page.evaluate(() => { const box = document.createElement('div'); box.innerHTML = DashKit.sections([['One', '<p>a</p>'], ['Two', '<p>b</p>']], { id: 'pv' }, () => {}); document.body.appendChild(box); });
  await page.waitForFunction(() => !!window.SectionMenu);
  expect(asked).toContain('section-menu.js?v=' + VB);

  expect(errors).toEqual([]);
  await context.close();
  server.close();
});

test('with ver.js missing or from an older publish, every later load falls back to its plain address and the page still works @regression', async ({ page }) => {
  await page.route(/\/ver\.js(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  const asked = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto('cdhub/');
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => typeof BLDVer)).toBe('undefined');
  expect(await page.evaluate(() => medsLib().then(() => !!window.BLDMedsRegister))).toBe(true);
  expect(await page.evaluate(() => BLDLazy.load(['meds-rows.js']).then(() => true))).toBe(true);
  expect(asked.filter((u) => /meds-register\.js/.test(u))).toEqual([expect.stringMatching(/meds-register\.js$/)]);
});

test('a private hub page with ver.js missing: the shared section menu still loads, from its plain address @regression', async ({ page }) => {
  await page.route(/\/ver\.js(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  const asked = [];
  page.on('request', (r) => { if (/section-menu\.js/.test(r.url())) asked.push(r.url()); });
  await page.goto('factory/');
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => typeof BLDVer)).toBe('undefined');
  await page.evaluate(() => { const box = document.createElement('div'); box.innerHTML = DashKit.sections([['One', '<p>a</p>'], ['Two', '<p>b</p>']], { id: 'pv' }, () => {}); document.body.appendChild(box); });
  await page.waitForFunction(() => !!window.SectionMenu);
  expect(asked).toEqual([expect.stringMatching(/\/section-menu\.js$/)]);
});
