// Profile CD Hub Compliance opening on an emulated device. LOCAL ONLY: every request is answered here
// (site files from the worktree, Drive from the repo's pretend Drive + invented fixtures). Nothing leaves the machine.
// node profile.js [net=slow|4g] [scenario=A|B|C|D|all]
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { chromium } = require('playwright');
const WT = (process.env.WT ? path.resolve(process.env.WT) : path.resolve(__dirname, '..', '..'));
const { FakeDrive } = require(path.join(WT, 'tests/support/fake-drive.js'));
const { IDS } = require(path.join(WT, 'tests/support/world.js'));
const gisStub = require(path.join(WT, 'tests/support/gis-stub.js'));
const FIXDIR = path.join(__dirname, 'fixtures');
const COLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'cols.json'), 'utf8'));

const NETS = {
  slow: { rtt: 400, kbps: 400, conn: { effectiveType: '3g', downlink: 0.4, rtt: 400 } },
  '4g': { rtt: 150, kbps: 1600, conn: { effectiveType: '4g', downlink: 1.6, rtt: 150 } },
};
const NETNAME = process.argv[2] || 'slow';
const NET = NETS[NETNAME];
const ONLY = (process.argv[3] || 'all').toUpperCase();
const ORIGIN = 'http://127.0.0.1:4951', BASE = '/dashboard/';
const DRIVE_SERVER_MS = 250, LIST_SERVER_MS = 400, STATIC_SERVER_MS = 30;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// ---- instrumentation, injected into the SERVED copy of cdhub/index.html only (tracked file untouched)
const INSTR = `<script>(function(){var P=window.__P={ev:[],fn:{},lt:[]};
function rec(l,t,d){var s=P.fn[l]||(P.fn[l]={n:0,ms:0,max:0});s.n++;s.ms+=d;if(d>s.max)s.max=d;P.ev.push(['fn:'+l,Math.round(t),Math.round(d)]);}
function wrap(o,n,l){var f=o&&o[n];if(typeof f!=='function'||f.__w)return;var w=function(){var t=performance.now();try{return f.apply(this,arguments);}finally{rec(l,t,performance.now()-t);}};w.__w=1;o[n]=w;}
['build','showTables','parseCSV','foldAreaReadings','pageCompliance','pageMap','jobCalHtml','compUrgentHtml','compStateHtml','compFindingsHtml','compInspectionsHtml','checksCard','roomAudit','closedAudit','compTempsHtml','compPhotosHtml','compMedsHtml','compChecksRegHtml','compRulesHtml','compRehearsalHtml','compAccessHtml','compJobsV','itmV','bindCompliance','goBody','labelControls','levelHeadings','compTemps','compUrgent','litterGaps','compAsOfHtml','navPatch','copyPut','copyGet','needsToday','chipsDraw','pill','lateJobRows','navHtml','checks','redrawAfterRead'].forEach(function(n){wrap(window,n,n);});
PAGES.compliance=window.pageCompliance;PAGES.map=window.pageMap;
var objs={BLDDue:['forTarget'],BLDJobsView:['complianceHtml','lateJobs','dueItems'],CDItems:['complianceHtml'],BLDJobCal:null,BLDDueList:null};
setInterval(function(){Object.keys(objs).forEach(function(k){var o=window[k];if(!o)return;(objs[k]||Object.keys(o)).forEach(function(m){wrap(o,m,k+'.'+m);});});},5);
function mk(n){P.ev.push([n,Math.round(performance.now())]);}
P.mk=mk;var seen={};
new MutationObserver(function(){var m=document.getElementById('main');if(!m)return;var w=document.getElementById('cdWait');
 if(w){var t=w.textContent.replace(/^Compliance/,'').trim().slice(0,40);if(seen.w!==t){seen.w=t;mk('wait:'+t);}} else seen.w='';
 if(document.getElementById('boot')&&!seen.boot){seen.boot=1;mk('boot');}
 if(m.getAttribute('data-view')==='map'&&!w&&!document.getElementById('boot')&&m.querySelector('.card')&&!seen.home){seen.home=1;mk('home-shown');}
 if(document.getElementById('compUrgent')){if(!seen.c){seen.c=1;mk('compliance-shown');}}else seen.c=0;
}).observe(document.documentElement,{childList:true,subtree:true});
try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){P.lt.push([Math.round(e.startTime),Math.round(e.duration)]);});}).observe({type:'longtask',buffered:true});}catch(e){}
})();</script>`;

function main() { return run(); }

async function run() {
  // header-only files for every other table the page wants (discovered from the page code at runtime)
  const browser = await chromium.launch();
  const results = {};
  const want = await discover(browser);
  const scen = ONLY === 'ALL' ? ['A', 'B', 'C', 'D'] : ONLY.split(',');
  for (const s of scen) results[s] = await scenario(browser, s, want);
  await browser.close();
  const out = path.join(__dirname, 'results-' + NETNAME + (process.env.CPU ? '-cpu' + process.env.CPU : '') + (process.env.PATCH ? '-patch' : '') + (process.env.TAG ? '-' + process.env.TAG : '') + '.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 1));
  console.log('wrote', out);
}

function buildDrive(want) {
  const d = new FakeDrive({ email: 'owner@example.test' });
  d.addDrive('drv-alpha1', 'Test Drive Alpha');
  d.folder(IDS.bld, 'BLD-app-tables (invented)', { parents: ['drv-alpha1'], driveId: 'drv-alpha1' });
  const have = new Set(fs.readdirSync(FIXDIR));
  let i = 0;
  for (const f of have) d.file('bld-f' + (i++), f, fs.readFileSync(path.join(FIXDIR, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' });
  for (const f of want || []) if (!have.has(f)) d.file('bld-h' + (i++), f, ((COLS[f] || ['id', 'tenant_id']).filter(Boolean).join(',')) + '\r\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return d;
}

const gz = new Map();
function gzLen(file, buf) { if (!gz.has(file)) gz.set(file, zlib.gzipSync(buf).length); return gz.get(file); }

async function setup(browser, want, throttle) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' });
  const drive = buildDrive(want);
  const log = [];
  const T0 = { t: Date.now() };
  let pipeFree = 0;
  // one shared downlink: each answer waits RTT (+server time), then its bytes queue on the one pipe
  const deliver = async (route, bytes, serverMs, fulfill, label) => {
    const start = Date.now();
    let end = start;
    if (throttle.on) {
      const first = start + NET.rtt + serverMs;
      const s = Math.max(first, pipeFree);
      end = s + (bytes * 8) / NET.kbps; // kbps -> bits per ms
      pipeFree = end;
      await new Promise((r) => setTimeout(r, end - Date.now()));
    }
    log.push({ url: label, bytes, start: start - T0.t, end: Date.now() - T0.t });
    return fulfill();
  };
  // pretend Drive behind the delay model
  const fakeCtx = { route: async (pat, handler) => { fakeCtx.h = handler; } };
  await drive.install(fakeCtx);
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith(ORIGIN)) {
      const u = new URL(url);
      let rel = decodeURIComponent(u.pathname.slice(BASE.length)); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const file = path.join(WT, rel);
      if (!fs.existsSync(file)) return deliver(route, 200, STATIC_SERVER_MS, () => route.fulfill({ status: 404, body: 'nf' }), rel);
      let buf = fs.readFileSync(file);
      if (process.env.PATCH && rel === 'cdhub/staff/lib/due.js') { buf = Buffer.from(buf.toString('utf8').replace('function londonDate(value) {', 'var LD_MEMO = new Map();\n  function londonDate(value) { var k = String(value); var hit = LD_MEMO.get(k); if (hit !== undefined) return hit; var out = londonDate0(value); if (LD_MEMO.size > 50000) LD_MEMO.clear(); LD_MEMO.set(k, out); return out; }\n  function londonDate0(value) {')); }
      if (rel === 'cdhub/index.html') { const html = buf.toString('utf8'), at = html.lastIndexOf('</body>'); if (at < 0) throw new Error('no </body> in index.html'); buf = Buffer.from(html.slice(0, at) + INSTR + '\n' + html.slice(at)); }   // the probe after every page script (a fixed line broke when the page grew)
      const bytes = /\.(png|jpg)$/.test(rel) ? buf.length : gzLen(rel, fs.readFileSync(file));
      return deliver(route, bytes, STATIC_SERVER_MS, () => route.fulfill({ status: 200, contentType: TYPES[path.extname(rel)] || 'application/octet-stream', body: buf, headers: { 'last-modified': new Date(Date.now() - 864e5).toUTCString() } }), rel);
    }
    if (url === 'https://accounts.google.com/gsi/client') return route.fulfill({ status: 200, contentType: 'text/javascript', body: gisStub });
    if (url.startsWith('https://www.googleapis.com/drive/v3/')) {
      const name = (() => { const m = /\/files\/([^/?]+)/.exec(new URL(url).pathname); if (!m) return 'LIST ' + (new URL(url).searchParams.get('q') || '').slice(0, 40); const f = drive.byId(decodeURIComponent(m[1])); return f ? f.name : m[1]; })();
      const proxy = { request: () => route.request(), fallback: () => route.fallback(), fulfill: (o) => { const b = o.body == null ? '' : String(o.body); return deliver(route, Buffer.byteLength(b) + 300, /^LIST/.test(name) ? LIST_SERVER_MS : DRIVE_SERVER_MS, () => route.fulfill(o), 'drive:' + name); } };
      return fakeCtx.h(proxy);
    }
    if (/^https:\/\/fonts\./.test(url) || /cdn\.jsdelivr/.test(url)) return route.fulfill({ status: 200, contentType: /css/.test(url) || url.includes('googleapis') ? 'text/css' : 'font/woff2', body: '' });
    return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
  });
  await context.addInitScript(({ conn }) => {
    window.__GIS_MODE = 'ok';
    try { Object.defineProperty(navigator, 'connection', { get: () => Object.assign({ addEventListener() {}, removeEventListener() {} }, conn) }); } catch (e) {}
    try { if (!localStorage.getItem('ljr-dash-auth')) localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 3600e3, scope: 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.metadata.readonly openid email profile' })); } catch (e) {}
  }, { conn: NET.conn });
  const page = await context.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle.cpu ? Number(process.env.CPU||4) : 1 });
  return { context, page, cdp, log, T0, errs, drive };
}

async function discover(browser) {
  const { context, page } = await setup(browser, [], { on: false, cpu: false });
  // fix scope: read the page's own SCOPE so the saved token is accepted
  await page.goto(ORIGIN + BASE + 'cdhub/');
  const scope = await page.evaluate(() => SCOPE);
  await page.evaluate((s) => { localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 3600e3, scope: s })); }, scope);
  await page.reload();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING, null, { timeout: 60000 });
  const want = await page.evaluate(() => WANT.slice());
  SCOPE_SAVED = scope;
  await context.close();
  console.log('WANT files:', want.length);
  return want;
}
let SCOPE_SAVED = '';

async function evs(page) { return page.evaluate(() => ({ ev: __P.ev, fn: __P.fn, lt: __P.lt, now: performance.now(), files: WANT.length, later: WANT.filter((t) => LATER[t]).length, slot: readAtOnce() })); }

async function scenario(browser, s, want) {
  const thr = { on: false, cpu: true };
  const env = await setup(browser, want, thr);
  const { page, log, T0, context } = env;
  await page.addInitScript((sc) => { try { localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 3600e3, scope: sc })); } catch (e) {} }, SCOPE_SAVED);
  let r = {};
  const wait = (fn, t = 300000) => page.waitForFunction(fn, null, { timeout: t, polling: 50 });
  if (s === 'A' || s === 'D') {
    if (s === 'D') { // first a full read so the device copy exists, then age it 10 minutes and reopen
      await page.goto(ORIGIN + BASE + 'cdhub/#/map');
      await wait(() => window.LOAD && LOAD.later === 'ok' && !READING && !LOAD.copy);
      await page.waitForTimeout(500);
      await page.evaluate(async () => { const c = await copyGet(); c.at = new Date(Date.now() - 10 * 60000).toISOString(); await copyPut(c); });
      await page.goto('about:blank');
    }
    thr.on = true; log.length = 0; T0.t = Date.now();
    await page.goto(ORIGIN + BASE + 'cdhub/#/compliance', { waitUntil: 'commit' });
    await wait(() => window.__P && __P.ev.some((e) => e[0] === 'compliance-shown') && window.LOAD && LOAD.later === 'ok' && !READING);
    await page.waitForTimeout(300);
    r = await evs(page);
    r.navStartEpochOffset = 0;
  } else {
    // load Home first
    thr.on = true; log.length = 0; T0.t = Date.now();
    await page.goto(ORIGIN + BASE + 'cdhub/#/map', { waitUntil: 'commit' });
    if (s === 'B') await wait(() => window.__P && __P.ev.some((e) => e[0] === 'home-shown'));
    else { await wait(() => window.LOAD && LOAD.later === 'ok' && !READING && !LOAD.copy); await page.waitForTimeout(1000); }
    const tap = await page.evaluate(() => { __P.mk('TAP compliance'); location.hash = '#/compliance'; return performance.now(); });
    await wait(() => __P.ev.some((e) => e[0] === 'compliance-shown') && LOAD.later === 'ok' && !READING);
    await page.waitForTimeout(300);
    r = await evs(page); r.tap = tap;
  }
  // wall clock of page time-origin vs T0 (navigation start ~ T0)
  r.net = log.slice();
  r.errs = env.errs;
  await context.close();
  return r;
}

main().catch((e) => { console.error(e); process.exit(1); });
