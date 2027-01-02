'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsx = require('node:fs'), pathx = require('node:path');
const CODE = fsx.existsSync(pathx.join(__dirname, '..', 'code')) ? pathx.join(__dirname, '..', 'code') : pathx.join(__dirname, '..');
const BLDSave = require(CODE + '/client/bld-save.js');
const BLDBands = require(CODE + '/client/bands.js');

const GOOD_URL = 'https://script.google.com/macros/s/AKfycbxTESTTESTTEST/exec';

/** A fake fetch that behaves like the Apps Script web app. */
function fakeServer(over = {}) {
  const calls = [];
  const state = Object.assign({
    saveEnabled: true,
    tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'pending' }],
    proposed: ['occupancy_check', 'staff'],
    reply: { ok: true, result: { status: 'queued', id: 'rdg-test-1', pending_id: 'pnd-1' } },
    fail: false
  }, over);
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    if (state.fail) throw new Error('offline');
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: state.saveEnabled, tables: state.tables, proposed: state.proposed }) };
    return { json: async () => state.reply };
  };
  return { f, calls, state };
}

const mk = (srv, extra = {}) => BLDSave.create(Object.assign({ fetch: srv.f, localStorage: null, sessionStorage: null }, extra));

test('ships OFF: no Script URL means no save and the banner says so', async () => {
  const srv = fakeServer();
  const s = mk(srv);
  await s.checkStatus();
  const b = s.banner('area_reading');
  assert.equal(b.kind, 'off');
  assert.equal(b.canSave, false);
  assert.match(b.text, /Saving is off/);
  s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('ABC');
  const r = await s.submit('area_reading', { area_id: 'area-t1', min_c: '20', max_c: '21' });
  assert.equal(r.code, 'SAVE_OFF');
  assert.equal(srv.calls.length, 0); // nothing was even sent
});

test('only a real Apps Script address is accepted as the Script URL', () => {
  const s = mk(fakeServer());
  ['http://script.google.com/macros/s/ABC/exec', 'https://evil.example/macros/s/ABC/exec', 'https://script.google.com/macros/s/ABC/dev',
    'https://script.google.com.evil.example/macros/s/ABC/exec', 'javascript:alert(1)', 'ABC'].forEach((u) => {
    assert.equal(s.setScriptUrl(u).ok, false, u);
    assert.equal(s.getScriptUrlSet(), false);
  });
  assert.equal(s.setScriptUrl(GOOD_URL).ok, true);
  assert.equal(s.getScriptUrlSet(), true);
});

test('a Workspace save address (/a/macros/<domain>/) is accepted too; look-alikes are not (16 Nov 2026)', () => {
  const s = mk(fakeServer());
  ['https://script.google.com/a/macros/example.com/s/ABC/dev', 'https://script.google.com/a/macros/ex ample.com/s/ABC/exec',
    'https://script.google.com/a/example.com/s/ABC/exec', 'https://evil.example/a/macros/example.com/s/ABC/exec'].forEach((u) => {
    assert.equal(s.setScriptUrl(u).ok, false, u);
  });
  assert.equal(s.setScriptUrl('https://script.google.com/a/macros/example.com/s/AKfycbxTEST_1-x/exec').ok, true);
  assert.equal(s.getScriptUrlSet(), true);
});

test('banner follows what the script reports', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  assert.equal(s.banner('area_reading').kind, 'checking');
  await s.checkStatus();
  assert.equal(s.banner('area_reading').kind, 'pending');
  assert.equal(s.banner('area_reading').canSave, true);
  assert.equal(s.banner('staff').canSave, false);
  assert.match(s.banner('staff').text, /only a proposal/);
  srv.state.tables[0].mode = 'direct'; await s.checkStatus();
  assert.equal(s.banner('area_reading').kind, 'on');
  srv.state.saveEnabled = false; await s.checkStatus();
  assert.equal(s.banner('area_reading').kind, 'off');
  srv.state.fail = true; await s.checkStatus();
  assert.match(s.banner('area_reading').text, /Cannot reach/);
});

test('page checks mirror the server and give plain messages', () => {
  const s = mk(fakeServer());
  s.setLookups({ area: [{ id: 'area-t1' }] });
  assert.equal(s.validate('area_reading', { area_id: 'area-t1', min_c: '21.4', max_c: '24' }).ok, true);
  const e = s.validate('area_reading', { area_id: 'area-zz', min_c: '25', max_c: '20', spot_c: '1.234', mitigation_note: '=SUM(A1)' }).errors;
  assert.match(e.area_id, /Not found/);
  assert.match(e.min_c, /The lowest reading cannot be higher than the highest reading/);
  assert.match(e.spot_c, /1 decimal/);
  assert.match(e.mitigation_note, /do not start with/);
  const none = mk(fakeServer());
  assert.match(none.validate('area_reading', { area_id: 'area-t1', min_c: '1', max_c: '2' }).errors.area_id, /list is not loaded/);
});

test('submit sends one POST as plain text with the code in the body, never in the address', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('SECRETCODE1');
  const r = await s.submit('area_reading', { area_id: 'area-t1', min_c: '21.4', max_c: '24.1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.status, 'queued');
  assert.match(r.message, /approvals queue/);
  const post = srv.calls.find((c) => c.init.method === 'POST');
  assert.ok(!post.url.includes('SECRETCODE1'));
  assert.equal(post.init.headers['Content-Type'], 'text/plain;charset=utf-8');
  const body = JSON.parse(post.init.body);
  assert.equal(body.code, 'SECRETCODE1');
  assert.equal(body.table, 'area_reading');
  assert.equal(body.action, 'add');
  assert.match(body.request_id, /^r-/);
});

test('a refusal from the script comes back with its field messages', async () => {
  const srv = fakeServer({ reply: { ok: false, code: 'INVALID', message: 'Some details need fixing', fields: { min_c: 'No.' } } });
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('X');
  const r = await s.submit('area_reading', { area_id: 'area-t1', min_c: '21', max_c: '22' });
  assert.equal(r.ok, false); assert.equal(r.code, 'INVALID'); assert.equal(r.fields.min_c, 'No.');
});

test('a network failure is honest and a retry reuses the same request id', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('X');
  srv.state.fail = true;
  const a = await s.submit('area_reading', { area_id: 'area-t1', min_c: '21', max_c: '22' }, { requestId: 'r-fixed-0001' });
  assert.equal(a.code, 'NETWORK');
  assert.equal(a.kept, true);
  assert.match(a.message, /kept on this device/);
  assert.equal(a.requestId, 'r-fixed-0001');
  srv.state.fail = false;
  await s.submit('area_reading', { area_id: 'area-t1', min_c: '21', max_c: '22' }, { requestId: 'r-fixed-0001' });
  const posts = srv.calls.filter((c) => c.init.method === 'POST').map((c) => JSON.parse(c.init.body).request_id);
  assert.deepEqual(posts, ['r-fixed-0001', 'r-fixed-0001']);
});

test('no staff code, bad fields: nothing is sent', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] });
  assert.equal((await s.submit('area_reading', { area_id: 'area-t1', min_c: '1', max_c: '2' })).code, 'NO_CODE');
  s.setCode('X');
  assert.equal((await s.submit('area_reading', { area_id: 'area-t1', min_c: 'x', max_c: '2' })).code, 'INVALID');
  assert.equal(srv.calls.filter((c) => c.init.method === 'POST').length, 0);
});

test('a correction carries the id it corrects and a reason', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('X');
  await s.submit('area_reading', { area_id: 'area-t1', min_c: '20', max_c: '21' }, { action: 'correct', correctsId: 'rdg-1', reason: 'typo' });
  const body = JSON.parse(srv.calls.find((c) => c.init.method === 'POST').init.body);
  assert.equal(body.action, 'correct'); assert.equal(body.corrects_id, 'rdg-1'); assert.equal(body.reason, 'typo');
});

test('linkAdd / linkEnd: send link_add / link_end with the code and a request reference', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  assert.equal((await s.linkAdd({ from_table: 'subject' })).code, 'NO_CODE');
  s.setCode('X');
  await s.linkAdd({ from_table: 'subject', from_id: 'sub-1', to_table: 'files', to_id: 'fil-1', role: 'gallery' }, 'req-link-0001');
  await s.linkEnd({ id: 'lnk-1' });
  const bodies = srv.calls.filter((c) => c.init.method === 'POST').map((c) => JSON.parse(c.init.body));
  assert.equal(bodies[0].action, 'link_add'); assert.equal(bodies[0].request_id, 'req-link-0001'); assert.equal(bodies[0].fields.to_id, 'fil-1');
  assert.equal(bodies[1].action, 'link_end'); assert.equal(bodies[1].fields.id, 'lnk-1'); assert.equal(bodies[1].code, 'X');
});

test('config file in Drive: only a clean, single, switched-on file with a real Script URL turns saving on', async () => {
  const run = async (list, cfg) => {
    const f = async (url) => (url.includes('alt=media') ? { json: async () => cfg } : { json: async () => ({ files: list }) });
    const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null });
    const r = await s.loadConfigFromDrive('tok', 'FOLDER', undefined);
    return { r, set: s.getScriptUrlSet() };
  };
  assert.deepEqual(await run([], {}), { r: { ok: false, message: 'No save config file in the folder, so saving stays off.' }, set: false });
  assert.equal((await run([{ id: 'a' }, { id: 'b' }], {})).set, false);
  assert.equal((await run([{ id: 'a' }], { saving: 'off', scriptUrl: GOOD_URL })).set, false);
  assert.equal((await run([{ id: 'a' }], { saving: 'on', scriptUrl: 'https://evil.example/exec' })).set, false);
  assert.equal((await run([{ id: 'a' }], { saving: 'on', scriptUrl: GOOD_URL })).set, true);
});

// ------------------------------------------------------------------ bands
const BANDS = BLDBands.parseBands([
  { id: 'tb-u4', band: 'under four weeks', age_from_days: '0', age_to_days: '28', min_temp: '26.0', max_temp: '28.0' },
  { id: 'tb-o4', band: 'four weeks and over', age_from_days: '29', age_to_days: '', min_temp: '10.0', max_temp: '26.0' }
]);
const ACTIONS = BLDBands.parseActions([
  { direction: 'below', threshold_c: '10.0', action: 'EMERGENCY' }, { direction: 'above', threshold_c: '25.0', action: 'shade' },
  { direction: 'above', threshold_c: '26.0', action: 'fans' }, { direction: 'above', threshold_c: '28.0', action: 'hose' }
]);

test('bands: the youngest dog sets the band; no dogs or no dates is said plainly', () => {
  assert.equal(BLDBands.ageDays('2026-10-01', '2026-10-15'), 14);
  const b = BLDBands.bandFor([{ id: 'a', dob: '2020-01-01' }, { id: 'p', dob: '2026-10-01' }], '2026-10-15', BANDS);
  assert.equal(b.band.id, 'tb-u4'); assert.equal(b.dogId, 'p'); assert.equal(b.days, 14);
  assert.equal(BLDBands.bandFor([{ id: 'a', dob: '2020-01-01' }], '2026-10-15', BANDS).band.id, 'tb-o4');
  assert.match(BLDBands.bandFor([], '2026-10-15', BANDS).reason, /room unknown/);
  assert.match(BLDBands.bandFor([{ id: 'x', dob: '' }], '2026-10-15', BANDS).reason, /no date of birth/);
});

test('bands: verdicts and the action ladder', () => {
  const adult = BANDS[1];
  assert.equal(BLDBands.verdict('21.4', adult), 'ok');
  assert.equal(BLDBands.verdict('9.9', adult), 'low');
  assert.equal(BLDBands.verdict('26.1', adult), 'high');
  assert.equal(BLDBands.verdict('', adult), '');
  assert.equal(BLDBands.verdict('20', null), '');
  assert.equal(BLDBands.actionFor('9', ACTIONS), 'EMERGENCY');
  assert.equal(BLDBands.actionFor('26.5', ACTIONS), 'fans');   // highest rung reached
  assert.equal(BLDBands.actionFor('28.5', ACTIONS), 'hose');
  assert.equal(BLDBands.actionFor('20', ACTIONS), '');
});

// ------------------------------------------------------------------ screens (DOM)
// jsdom is a required dev dependency: these screen tests must run, never be skipped. (`npm install` first.)
const { JSDOM } = require('jsdom');
const domTest = test;

function page() {
  const dom = new JSDOM('<!doctype html><body><div id="h"></div></body>');
  return { doc: dom.window.document, host: dom.window.document.getElementById('h') };
}

domTest('temperature screen: saving off disables every Save button and says why', async () => {
  global.BLDBands = BLDBands;
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const save = mk(fakeServer());
  Screens.temperatureEntry(host, { save, document: doc, areas: [{ id: 'area-t1', label: 'T1' }, { id: 'area-t2', label: 'T2' }] });
  assert.match(host.querySelector('.bs-banner').textContent, /Saving is off/);
  const btns = host.querySelectorAll('.bs-btn');
  assert.equal(btns.length, 2);
  btns.forEach((b) => assert.equal(b.disabled, true));
});

domTest('temperature screen: honest empty state when no rooms are loaded', () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  Screens.temperatureEntry(host, { save: mk(fakeServer()), document: doc, areas: [] });
  assert.match(host.querySelector('.bs-empty').textContent, /No rooms are loaded/);
  assert.equal(host.querySelectorAll('.bs-btn').length, 0);
});

domTest('temperature screen: save, show the result, no staff correction path, "Wrong entry? Tell the owner"; out-of-band asks what was done', async () => {
  global.BLDBands = BLDBands;
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = fakeServer({ reply: { ok: true, result: { status: 'queued', id: 'rdg-test-9', pending_id: 'pnd-9' } } });
  const save = mk(srv, { scriptUrl: GOOD_URL });
  await save.checkStatus(); save.setLookups({ area: [{ id: 'area-t1' }] }); save.setCode('CODE');
  const adult = BLDBands.bandFor([{ id: 'a', dob: '2020-01-01' }], '2026-10-15', BANDS);
  Screens.temperatureEntry(host, {
    save, document: doc, areas: [{ id: 'area-t1', label: 'T1' }],
    bandForArea: () => adult, actionFor: (v) => BLDBands.actionFor(v, ACTIONS)
  });
  const card = host.querySelector('[data-area="area-t1"]');
  const [minIn, maxIn] = card.querySelectorAll('.bs-pair .bs-in');
  const btn = card.querySelector('.bs-btn');
  assert.equal(btn.disabled, false);
  assert.match(card.querySelector('.bs-band').textContent, /Band: four weeks and over, 10.0 to 26.0/);

  minIn.value = '21.4'; maxIn.value = '27.5';
  maxIn.dispatchEvent(new (doc.defaultView.Event)('input'));
  const noteField = [...card.querySelectorAll('.bs-field')].find((f) => /What was done/.test(f.textContent));
  assert.equal(noteField.hidden, false);
  assert.match(card.querySelector('.bs-band').textContent, /above the band - fans/);
  btn.click(); // no note yet
  assert.match(card.textContent, /Say what was done about it/);
  assert.equal(srv.calls.filter((c) => c.init.method === 'POST').length, 0);

  noteField.querySelector('input').value = 'fans on, doors open';
  btn.click();
  await new Promise((r) => setTimeout(r, 20));
  const post = JSON.parse(srv.calls.find((c) => c.init.method === 'POST').init.body);
  assert.equal(post.fields.mitigation_note, 'fans on, doors open');
  assert.match(card.querySelector('.bs-result').textContent, /approvals queue/);
  assert.equal(card.querySelector('.bs-link'), null);                                        // no "send a correction" for staff
  assert.equal([...host.querySelectorAll('button')].some((b) => /correction/i.test(b.textContent)), false);
  assert.match(card.querySelector('.bs-wrong').textContent, /Wrong entry\? Tell the owner \u2013 she can fix it\./);
  assert.match(host.querySelector('.bs-sub').textContent, /Wrong entry\? Tell the owner \u2013 she can fix it\./);
  assert.equal(minIn.value, ''); // cleared after a successful send
});

domTest('staff screen: empty state, then a working form that always says it waits for approval', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  let { doc, host } = page();
  Screens.staffInput(host, { save: mk(fakeServer()), document: doc, people: [] });
  assert.match(host.querySelector('.bs-empty').textContent, /No people are loaded/);

  ({ doc, host } = page());
  const srv = fakeServer({ tables: [{ key: 'staff', file: 'BLD-staff.csv', on: true, mode: 'pending' }], proposed: [], reply: { ok: true, result: { status: 'queued', id: 'stf-1', pending_id: 'p' } } });
  const save = mk(srv, { scriptUrl: GOOD_URL });
  await save.checkStatus(); save.setLookups({ person: [{ id: 'per-1' }] }); save.setCode('C');
  Screens.staffInput(host, { save, document: doc, people: [{ id: 'per-1', label: 'Pat Tester' }] });
  const [sel, emp] = host.querySelectorAll('select');
  sel.value = 'per-1'; emp.value = 'part_time';
  const [role, started] = [host.querySelector('input[type=text]'), host.querySelector('input[type=date]')];
  role.value = 'Kennel assistant'; started.value = '2026-09-01';
  host.querySelector('.bs-btn').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.match(host.querySelector('.bs-result').textContent, /approvals queue/);
});

domTest('Board drop-in: opens the temperature screen from tables the Board already loaded; empty occupancy says "room unknown"', () => {
  global.BLDBands = BLDBands;
  const Board = require(CODE + '/wired/board-dropin.js');
  const { doc, host } = page();
  const T = {
    'BLD-area.csv': [{ id: 'area-t1', code: 'T1', grouping: 'T house', group_sort: '1' }],
    'BLD-subject.csv': [{ id: 'sub-a', name: 'A', dob: '2020-01-01' }],
    'BLD-occupancy.csv': [{ subject_id: 'sub-a', area_id: '', moved_out: '' }], // blank area_id, like most live rows
    'BLD-person.csv': [], 'BLD-temperature_band.csv': [], 'BLD-temperature_action.csv': []
  };
  const board = Board.create({ tables: T, today: '2026-10-15', document: doc, save: mk(fakeServer()) });
  board.open('temp', host);
  assert.match(host.querySelector('.bs-band').textContent, /room unknown/);
  assert.equal(board.lookups.roomsWithDogs, 0);
  const h2 = new JSDOM('<div id="s"></div>'); // staff with no people: honest empty state
  const b2 = Board.create({ tables: T, document: h2.window.document, save: mk(fakeServer()) });
  b2.open('staff', h2.window.document.getElementById('s'));
  assert.match(h2.window.document.querySelector('.bs-empty').textContent, /No people are loaded/);
});

// ------------------------------------------------------------------ Bloodline wiring (the screens as they run inside the Bloodline page)
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(CODE, p), 'utf8');

/** A Bloodline-like page: its own palette variables, a #main, and the wiring scripts loaded as the patch loads them. */
function bloodlinePage(fakeFetch) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main id="main"></main></body></html>',
    { runScripts: 'outside-only', url: 'https://dashboard-eyo.pages.dev/bloodline/' });
  const w = dom.window;
  if (fakeFetch) w.fetch = fakeFetch;
  // load exactly the scripts the patch adds to Bloodline, in the order it adds them
  read('wired/bloodline-wiring.patch').split('\n').filter((l) => /^\+<script src="/.test(l))
    .map((l) => /src="([^"]+)"/.exec(l)[1]).forEach((f) => w.eval(read(f)));
  // what Bloodline's render() does for these stages, per the patch
  w.show = (stage) => {
    const pages = { confirm: w.BLDWire.pageConfirm, entertemp: w.BLDWire.pageTemp, staffin: w.BLDWire.pageStaff };
    w.document.getElementById('main').innerHTML = pages[stage]();
    w.BLDWire.mount(stage);
  };
  return w;
}
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

domTest('Bloodline: "Enter temperatures" opens with saving OFF and an honest "no rooms" message', () => {
  const w = bloodlinePage();
  w.show('entertemp');
  const d = w.document;
  assert.match(d.querySelector('h2').textContent, /Enter temperatures/);
  assert.match(d.querySelector('.bs-banner').textContent, /Saving is off/);
  assert.match(d.querySelector('.bs-empty').textContent, /No rooms are loaded/);
  assert.equal(d.querySelectorAll('.bs-btn[aria-disabled]').length, 0); // no room cards, so nothing to press
});

domTest('Bloodline: "Staff input" opens with saving OFF and an honest "no people" message', () => {
  const w = bloodlinePage();
  w.show('staffin');
  assert.match(w.document.querySelector('.bs-banner').textContent, /Saving is off/);
  assert.match(w.document.querySelector('.bs-empty').textContent, /No people are loaded/);
});

domTest('Bloodline: once rooms are provided, each room has a Save button that stays disabled while saving is off', () => {
  const w = bloodlinePage();
  w.show('entertemp');
  w.BLDWire.provide({
    areas: [{ id: 'area-t1', label: 'T1', group: 'Test house' }, { id: 'area-t2', label: 'T2', group: 'Test house' }],
    people: [], subjects: [], bandForArea: () => ({ reason: 'room unknown: nobody is recorded in this room' }), actionFor: () => ''
  });
  const cards = w.document.querySelectorAll('.bs-card[data-area]');
  assert.equal(cards.length, 2);
  cards.forEach((c) => {
    assert.equal(c.querySelector('.bs-btn').disabled, true);
    assert.match(c.querySelector('.bs-band').textContent, /room unknown/);
  });
});

domTest('Bloodline: pasting a wrong address is refused; a right one turns saving on for the screen (pending mode) and a save goes through', async () => {
  const calls = [];
  const fetchFake = async (url, init = {}) => {
    calls.push({ url, init });
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: true, tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'pending' }], proposed: ['occupancy_check', 'staff'] }) };
    return { json: async () => ({ ok: true, result: { status: 'queued', id: 'rdg-test-7', pending_id: 'pnd-7' } }) };
  };
  const w = bloodlinePage(fetchFake);
  w.show('entertemp');
  w.BLDWire.provide({ areas: [{ id: 'area-t1', label: 'T1' }], people: [], subjects: [], bandForArea: null, actionFor: null });
  const d = w.document;
  d.querySelector('#bw-url').value = 'https://evil.example/exec';
  d.querySelector('#bw-on').click();
  assert.match(d.querySelector('#bw-msg').textContent, /does not look like a Script URL/);
  assert.equal(calls.length, 0);

  d.querySelector('#bw-url').value = 'https://script.google.com/macros/s/AKfycbxTESTTEST/exec';
  d.querySelector('#bw-on').click();
  await tick();
  assert.match(d.querySelector('.bs-banner').textContent, /owner approves each entry/);
  const card = d.querySelector('.bs-card[data-area="area-t1"]');
  assert.equal(card.querySelector('.bs-btn').disabled, false);

  d.querySelector('input[type=password]').value = 'CODE123456';
  d.querySelector('input[type=password]').dispatchEvent(new w.Event('input'));
  const [mn, mx] = card.querySelectorAll('.bs-pair .bs-in');
  mn.value = '21.4'; mx.value = '24.1';
  card.querySelector('.bs-btn').click();
  await tick();
  assert.match(card.querySelector('.bs-result').textContent, /approvals queue/);
  const post = calls.find((c) => c.init.method === 'POST');
  const body = JSON.parse(post.init.body);
  assert.equal(body.table, 'area_reading');
  assert.equal(body.fields.min_c, '21.4');
  assert.equal(body.code, 'CODE123456');
  assert.ok(!post.url.includes('CODE123456'));
});

domTest('Bloodline patch: only ADDS lines (two stages, the scripts, one mount call); touches nothing of the owner\'s page', () => {
  const patch = read('wired/bloodline-wiring.patch');
  const body = patch.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
  const removed = body.filter((l) => l.startsWith('-'));
  const added = body.filter((l) => l.startsWith('+'));
  // the only removed line is the one PAGES line, re-added with two extra entries in front
  assert.equal(removed.length, 1);
  assert.match(removed[0], /var PAGES=\{relations:pageRelations/);
  assert.ok(added.some((l) => /\['entertemp','Enter temperatures'/.test(l)));
  assert.ok(added.some((l) => /\['staffin','Staff input'/.test(l)));
  assert.ok(added.some((l) => /BLDWire\.mount\(CUR\)/.test(l)));
  assert.ok(added.some((l) => /var PAGES=\{confirm:.*entertemp:.*staffin:/.test(l) && l.includes('relations:pageRelations')));
  assert.equal(added.filter((l) => /<script src=/.test(l)).length, 6);   // + client/occupancy.js
  assert.ok(added.some((l) => /\['confirm','Where is everyone\?'/.test(l)));
  assert.ok(added.some((l) => /var PAGES=\{confirm:/.test(l) && l.includes('relations:pageRelations')));
});

// ================================================================== daily location check (Where is everyone?)
const BLDOcc = require(CODE + '/client/occupancy.js');
const BLDLook = require(CODE + '/client/drive-lookups.js');
const fxc = require('./fixtures');

/** FAKE tables parsed from the same fake CSVs the script tests use. */
function fakeTables() {
  const files = fxc.csvFiles(), out = {};
  Object.keys(files).forEach((n) => { out[n] = BLDLook.parseCsv(files[n]); });
  return out;
}

test('daily list: dogs on site with their last recorded room; sold, collected, family-owned and unknown dogs are handled honestly', () => {
  const T = fakeTables();
  const d = BLDOcc.dailyList({ area: T['BLD-area.csv'], subject: T['BLD-subject.csv'], subject_status: T['BLD-subject_status.csv'], occupancy: T['BLD-occupancy.csv'] });
  const byId = {}; d.dogs.forEach((x) => { byId[x.id] = x; });
  assert.deepEqual(d.dogs.map((x) => x.id).sort(), ['sub-test-a', 'sub-test-b']);        // C sold, D owned_by_family, E has no row and no status
  assert.equal(d.skipped, 1);                                                             // E is counted, not guessed
  assert.equal(byId['sub-test-a'].areaId, 'area-t2');                                     // latest moved_in beats the earlier t1 row
  assert.equal(byId['sub-test-a'].areaLabel, 'T2');
  assert.equal(byId['sub-test-b'].areaId, 'area-t1');                                     // an undated legacy row still gives a room
  // a dog with no occupancy row but a status of Active is listed with "room not recorded"
  const T2 = { area: T['BLD-area.csv'], subject: T['BLD-subject.csv'], occupancy: T['BLD-occupancy.csv'], subject_status: T['BLD-subject_status.csv'].concat([{ subject_id: 'sub-test-e', state: 'Active' }]) };
  const d2 = BLDOcc.dailyList(T2);
  assert.equal(d2.dogs[0].id, 'sub-test-e');                                              // unknown rooms come first
  assert.equal(d2.dogs[0].known, false);
  // a status of Sold or Collected removes a dog even if its occupancy row says nothing
  const T3 = { area: T2.area, subject: T2.subject, occupancy: T2.occupancy, subject_status: [{ subject_id: 'sub-test-a', state: 'Collected' }, { subject_id: 'sub-test-b', state: 'sold' }] };
  assert.equal(BLDOcc.dailyList(T3).dogs.length, 0);
  // moving a dog (a NEW row with a later moved_in) changes where it is; the old rows are never consulted again
  const moved = T2.occupancy.concat([{ subject_id: 'sub-test-b', area_id: 'area-t3-1', moved_in: '2026-10-15' }]);
  assert.equal(BLDOcc.latestRow(moved, 'sub-test-b').area_id, 'area-t3-1');
  assert.equal(BLDOcc.latestRow(moved, 'sub-test-nobody'), null);
});

test('the same rule in the browser and in the script: latest moved_in, undated rows lowest, ties go to the later row', () => {
  const rows = [
    { subject_id: 'x', area_id: 'a', moved_in: '2026-10-05' },
    { subject_id: 'x', area_id: 'b', moved_in: '' },
    { subject_id: 'x', area_id: 'c', moved_in: '2026-10-05' },
    { subject_id: 'y', area_id: 'a', moved_in: '' },
    { subject_id: 'y', area_id: 'b', moved_in: '' }
  ];
  assert.equal(BLDOcc.latestRow(rows, 'x').area_id, 'c');
  assert.equal(BLDOcc.latestRow(rows, 'y').area_id, 'b');
});

/** A fake Apps Script web app that understands status, saves and reads. */
function scriptFake(over = {}) {
  const calls = [];
  const st = Object.assign({
    saveEnabled: true, readEnabled: true,
    tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'direct' }, { key: 'occupancy', file: 'BLD-occupancy.csv', on: true, mode: 'pending' }, { key: 'occupancy_check', file: 'BLD-occupancy_check.csv', on: true, mode: 'direct' }],
    proposed: ['staff'],
    reads: null, saveReply: { ok: true, result: { status: 'queued', id: 'occ-test-1', pending_id: 'pnd-1' } }
  }, over);
  const T = fakeTables();
  const rd = {
    area: T['BLD-area.csv'].map((a) => ({ id: a.id, code: a.code, grouping: a.grouping, group_sort: a.group_sort })),
    subject: T['BLD-subject.csv'].map((s) => ({ id: s.id, name: s.name, dob: s.dob })),
    occupancy: T['BLD-occupancy.csv'].map((o) => ({ subject_id: o.subject_id, area_id: o.area_id, off_site_kind: o.off_site_kind, moved_in: o.moved_in, classification: o.classification })),
    subject_status: T['BLD-subject_status.csv'].map((x) => ({ subject_id: x.subject_id, state: x.state }))
  };
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    if (st.fail) throw new Error('offline');
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.1.0', saveEnabled: st.saveEnabled, readEnabled: st.readEnabled, tables: st.tables, proposed: st.proposed }) };
    const b = JSON.parse(init.body);
    if (b.action === 'read') {
      if (st.reads && st.reads[b.table]) return { json: async () => st.reads[b.table] };
      if (!rd[b.table]) return { json: async () => ({ ok: false, code: 'NOT_ALLOWED', message: 'The owner has not allowed your role to see this list.' }) };
      return { json: async () => ({ ok: true, result: { table: b.table, fields: Object.keys(rd[b.table][0] || {}), rows: rd[b.table], count: rd[b.table].length, scope: 'all rows' } }) };
    }
    return { json: async () => st.saveReply };
  };
  return { f, calls, st, posts: () => calls.filter((c) => c.init.method === 'POST').map((c) => JSON.parse(c.init.body)) };
}
const mkSave = (srv, extra = {}) => BLDSave.create(Object.assign({ fetch: srv.f, localStorage: null, sessionStorage: null, scriptUrl: GOOD_URL }, extra));

test('read: needs the Script URL, the switch and a code; the code goes in the body never the address; a bad code returns no rows', async () => {
  const none = BLDSave.create({ fetch: scriptFake().f, localStorage: null, sessionStorage: null });
  assert.equal((await none.read('area')).code, 'READ_OFF');                       // no Script URL: nothing is even sent
  const srv = scriptFake({ readEnabled: false });
  const s = mkSave(srv); await s.checkStatus(); s.setCode('SECRETCODE1');
  assert.equal((await s.read('area')).code, 'READ_OFF');                          // the script says reading is off
  assert.equal(srv.posts().length, 0);
  const srv2 = scriptFake();
  const s2 = mkSave(srv2); await s2.checkStatus();
  assert.equal((await s2.read('area')).code, 'NO_CODE');
  s2.setCode('SECRETCODE1');
  const r = await s2.read('area');
  assert.equal(r.ok, true); assert.equal(r.count, 3);
  const post = srv2.calls.find((c) => c.init.method === 'POST');
  assert.ok(!post.url.includes('SECRETCODE1'));
  assert.deepEqual(JSON.parse(post.init.body), { v: 1, action: 'read', code: 'SECRETCODE1', table: 'area' });
  const srv3 = scriptFake({ reads: { area: { ok: false, code: 'BAD_CODE', message: 'That staff code was not recognised.' } } });
  const s3 = mkSave(srv3); await s3.checkStatus(); s3.setCode('WRONG');
  const bad = await s3.read('area');
  assert.equal(bad.ok, false); assert.equal(bad.rows, undefined); assert.equal(bad.code, 'BAD_CODE');
  srv3.st.fail = true;
  assert.equal((await s3.read('area')).code, 'NETWORK');
});

test('readMany: area, subject and occupancy are required; subject_status may be missing or not allowed', async () => {
  const srv = scriptFake({ reads: { subject_status: { ok: false, code: 'NOT_ALLOWED', message: 'no' } } });
  const s = mkSave(srv); await s.checkStatus(); s.setCode('C');
  const ok = await s.readMany(['area', 'subject', 'occupancy', 'subject_status']);
  assert.equal(ok.ok, true); assert.deepEqual(ok.tables.subject_status, []);
  const srv2 = scriptFake({ reads: { occupancy: { ok: false, code: 'NOT_ALLOWED', message: 'The owner has not allowed your role to see this list.' } } });
  const s2 = mkSave(srv2); await s2.checkStatus(); s2.setCode('C');
  const no = await s2.readMany(['area', 'subject', 'occupancy', 'subject_status']);
  assert.equal(no.ok, false); assert.match(no.message, /not allowed/);
});

test('readMany (speed): a wrong code costs one try; the rest go together; the first refusal in list order wins', async () => {
  const bad = scriptFake({ reads: { area: { ok: false, code: 'BAD_CODE', message: 'That staff code was not recognised.' } } });
  const s = mkSave(bad); await s.checkStatus(); s.setCode('WRONG');
  const r = await s.readMany(['area', 'subject', 'occupancy']);
  assert.equal(r.code, 'BAD_CODE');
  assert.equal(bad.posts().length, 1);                                            // never one wrong try per list
  const two = scriptFake({ reads: { subject: { ok: false, code: 'NOT_ALLOWED', message: 'subject no' }, occupancy: { ok: false, code: 'NOT_ALLOWED', message: 'occupancy no' } } });
  const s2 = mkSave(two); await s2.checkStatus(); s2.setCode('C');
  assert.equal((await s2.readMany(['area', 'subject', 'occupancy'])).message, 'subject no');
  let open = 0, most = 0;
  const srv = scriptFake();
  const slow = (url, init) => { open += 1; most = Math.max(most, open); return new Promise((res) => setTimeout(res, 5)).then(() => { open -= 1; return srv.f(url, init); }); };
  const s3 = BLDSave.create({ fetch: slow, localStorage: null, sessionStorage: null, scriptUrl: GOOD_URL }); await s3.checkStatus(); s3.setCode('C');
  most = 0;
  const all = await s3.readMany(['area', 'subject', 'occupancy', 'subject_status']);
  assert.equal(all.ok, true);
  assert.equal(most, 3);                                                          // after the first, the other three at once
});

test('banners for the live occupancy list, the daily check log and the still-proposed staff roster', async () => {
  const srv = scriptFake();
  const s = mkSave(srv); await s.checkStatus();
  assert.equal(s.banner('occupancy').kind, 'pending');
  assert.match(s.banner('occupancy').text, /owner approves each entry/);
  assert.equal(s.banner('occupancy_check').canSave, true);                          // on the allow-list now, straight in
  assert.equal(s.banner('occupancy_check').kind, 'on');
  assert.equal(s.banner('staff').canSave, false);                                      // still only a proposal
  assert.match(s.banner('staff').text, /only a proposal/);
  srv.st.tables[1].on = false; await s.checkStatus();
  assert.equal(s.banner('occupancy').canSave, false);                              // its own switch, off
  assert.match(s.banner('occupancy').text, /not switched on/);
});

const DOGS = [
  { id: 'sub-test-a', label: 'Test A', areaId: 'area-t2', areaLabel: 'T2', known: true },
  { id: 'sub-test-b', label: 'Test B', areaId: 'area-t1', areaLabel: 'T1', known: true },
  { id: 'sub-test-e', label: 'Test E', areaId: '', areaLabel: '', known: false },
  { id: 'sub-test-f', label: 'Test F', areaId: 'area-t1', areaLabel: 'T1', known: true, away: true }
];
const ROOMS = [{ id: 'area-t1', label: 'T1', group: 'T - Test house' }, { id: 'area-t2', label: 'T2', group: 'T - Test house' }, { id: 'area-t3-1', label: 'T3.1', group: 'T - Test cabins' }];
const lookups = (save, dogs) => save.setLookups({ area: ROOMS, subject: (dogs || DOGS).map((d) => ({ id: d.id })) });
const checkPosts = (srv) => srv.posts().filter((x) => x.table === 'occupancy_check');
const restBtn = (host) => host.querySelector('.bs-rest');

domTest('location check: saving off disables every tap and says why; no dogs shows an honest empty state', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  let { doc, host } = page();
  Screens.locationConfirm(host, { save: BLDSave.create({ fetch: scriptFake().f, localStorage: null, sessionStorage: null }), dogs: DOGS, areas: ROOMS, document: doc });
  assert.match(host.querySelector('.bs-banner').textContent, /Saving is off/);
  host.querySelectorAll('button').forEach((b) => assert.equal(b.disabled, true, b.textContent));
  assert.match(host.querySelector('.bs-prog-t').textContent, /0 of 3 dogs done \(1 off-site\)/);
  ({ doc, host } = page());
  Screens.locationConfirm(host, { save: BLDSave.create({ fetch: scriptFake().f, localStorage: null, sessionStorage: null }), dogs: [], areas: ROOMS, document: doc });
  assert.match(host.querySelector('.bs-empty').textContent, /No dogs are loaded/);
});

domTest('location check: each dog shows its last room, pre-filled; only a Moved tap per dog; an unknown room goes straight to picking; Away dogs have no buttons', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = scriptFake(); const save = mkSave(srv); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  const a = host.querySelector('[data-dog="sub-test-a"]'), e = host.querySelector('[data-dog="sub-test-e"]'), f = host.querySelector('[data-dog="sub-test-f"]');
  assert.match(a.querySelector('.bs-dog-was').textContent, /Last recorded: T2/);
  assert.equal(a.querySelector('.bs-yes'), null);                                          // no per-dog "Same" any more
  assert.match(a.querySelector('.bs-no').textContent, /Moved/);
  assert.equal(a.querySelector('.bs-no').disabled, false);
  assert.equal(a.querySelector('.bs-move').hidden, true);                                  // the room picker opens on Moved
  assert.deepEqual([...a.querySelectorAll('select option')].map((o) => o.value), ['', 'area-t1', 'area-t3-1']);   // its own room is not offered
  assert.match(e.querySelector('.bs-dog-was').textContent, /Room not recorded yet/);
  assert.equal(e.querySelector('.bs-no').hidden, true);
  assert.equal(e.querySelector('.bs-move').hidden, false);                                 // goes straight to picking a room
  // Away: shown, keeps its room, no buttons, not counted as something to do
  assert.ok(f.className.includes('bs-away'));
  assert.match(f.textContent, /Off-site/); assert.match(f.textContent, /keeps its room: T1/);
  assert.equal(f.querySelectorAll('button').length, 0);
  assert.match(host.querySelector('.bs-away-h').textContent, /Off-site/);
  // exactly ONE confirm button, with the count of dogs it will confirm (a and b; not e, not the away dog)
  assert.equal(host.querySelectorAll('.bs-rest').length, 1);
  assert.match(restBtn(host).textContent, /All the rest unmoved \(2\)/);
});

domTest('location check: "All the rest unmoved" sends ONE entry listing every dog that did not move; not the unknown-room dog, not the Away dog', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = scriptFake({ saveReply: { ok: true, result: { status: 'saved', id: 'chk-1' } } });
  const save = mkSave(srv); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  assert.equal(restBtn(host).disabled, false);
  restBtn(host).click();
  await new Promise((r) => setTimeout(r, 30));
  const p = srv.posts();
  assert.equal(p.length, 1);
  assert.equal(p[0].table, 'occupancy_check');
  assert.equal(p[0].action, 'add');
  assert.deepEqual(p[0].fields, { dog_ids: ['sub-test-a', 'sub-test-b'], moved_count: 0 });   // no date, no name: the script sets those
  assert.match(host.querySelector('.bs-sticky .bs-result').textContent, /Confirmed 2 dogs unmoved\. 1 dog\(s\) still have no room recorded/);
  assert.ok(host.querySelector('[data-dog="sub-test-a"]').className.includes('bs-done'));
  assert.equal(host.querySelector('[data-dog="sub-test-f"]').className.includes('bs-done'), false);   // the Away dog is not "done"
  assert.equal(restBtn(host).disabled, true);                                              // cannot be sent twice
  assert.equal(host.querySelector('[data-dog="sub-test-a"] .bs-no').disabled, true);
});

domTest('location check: a Moved dog is saved as a move (dog + room only) and is left out of the unmoved list; moved_count says how many', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = scriptFake({ saveReply: { ok: true, result: { status: 'queued', id: 'occ-test-1', pending_id: 'pnd-1' } } });
  const save = mkSave(srv); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  const b = host.querySelector('[data-dog="sub-test-b"]');
  b.querySelector('.bs-no').click();
  assert.equal(b.querySelector('.bs-move').hidden, false);
  b.querySelector('.bs-btn').click();                                                      // no room picked yet
  assert.match(b.querySelector('.bs-err').textContent, /Pick the new room first/);
  assert.equal(srv.posts().length, 0);
  const sel = b.querySelector('select'); sel.value = 'area-t3-1'; sel.dispatchEvent(new (doc.defaultView.Event)('input'));
  b.querySelector('.bs-btn').click();
  await new Promise((r) => setTimeout(r, 30));
  const occ = srv.posts().filter((x) => x.table === 'occupancy');
  assert.equal(occ.length, 1);
  assert.deepEqual(occ[0].fields, { subject_id: 'sub-test-b', area_id: 'area-t3-1' });     // no dates, no moved_out, no file name
  assert.equal(occ[0].action, 'add');
  assert.match(b.querySelector('.bs-result').textContent, /Move to T3\.1 sent.*approvals queue/);
  assert.match(host.querySelector('.bs-prog-t').textContent, /1 of 3 dogs done/);
  assert.match(restBtn(host).textContent, /All the rest unmoved \(1\)/);
  srv.st.saveReply = { ok: true, result: { status: 'saved', id: 'chk-1' } };
  restBtn(host).click();
  await new Promise((r) => setTimeout(r, 30));
  const chk = checkPosts(srv);
  assert.equal(chk.length, 1);
  assert.deepEqual(chk[0].fields, { dog_ids: ['sub-test-a'], moved_count: 1 });            // b moved, so it is not "unmoved"
  assert.match(host.querySelector('.bs-sticky .bs-result').textContent, /Confirmed 1 dog unmoved, 1 moved/);
});

domTest('location check: 150 dogs - the movers are picked, then ONE tap sends ONE entry with all the others', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const many = Array.from({ length: 150 }, (_, i) => ({ id: 'sub-bulk-' + String(i + 1).padStart(4, '0'), label: 'Bulk ' + (i + 1), areaId: i % 2 ? 'area-t1' : 'area-t2', areaLabel: i % 2 ? 'T1' : 'T2', known: true }));
  const srv = scriptFake({ saveReply: { ok: true, result: { status: 'saved', id: 'x-1' } } });
  const save = mkSave(srv); await save.checkStatus(); lookups(save, many); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: many, areas: ROOMS, document: doc });
  assert.equal(host.querySelectorAll('.bs-dog').length, 150);
  assert.match(restBtn(host).textContent, /\(150\)/);
  for (const id of ['sub-bulk-0003', 'sub-bulk-0100']) {                                  // two movers
    const c = host.querySelector('[data-dog="' + id + '"]');
    c.querySelector('.bs-no').click();
    const sel = c.querySelector('select'); sel.value = 'area-t3-1'; sel.dispatchEvent(new (doc.defaultView.Event)('input'));
    c.querySelector('.bs-btn').click();
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.match(restBtn(host).textContent, /\(148\)/);
  restBtn(host).click();
  await new Promise((r) => setTimeout(r, 30));
  const chk = checkPosts(srv);
  assert.equal(chk.length, 1);                                                             // ONE entry
  assert.equal(chk[0].fields.dog_ids.length, 148);
  assert.equal(chk[0].fields.moved_count, 2);
  assert.equal(chk[0].fields.dog_ids.includes('sub-bulk-0003'), false);
  assert.equal(chk[0].fields.dog_ids.includes('sub-bulk-0100'), false);
  assert.equal(srv.posts().filter((x) => x.table === 'occupancy').length, 2);
});

domTest('location check: if the daily log is switched off the button says so and nothing is sent; a network failure keeps the same request id', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  let { doc, host } = page();
  const srv = scriptFake(); srv.st.tables = srv.st.tables.filter((t) => t.key !== 'occupancy_check'); srv.st.proposed = ['staff', 'occupancy_check'];
  let save = mkSave(srv); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  assert.equal(restBtn(host).disabled, true);
  assert.match(host.querySelector('.bs-sticky .bs-result').textContent, /only a proposal|not switched on/);
  assert.equal(srv.posts().length, 0);
  // network failure then retry
  ({ doc, host } = page());
  const srv2 = scriptFake({ saveReply: { ok: true, result: { status: 'saved', id: 'chk-1' } } });
  save = mkSave(srv2); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  srv2.st.fail = true;
  restBtn(host).click();
  await new Promise((r) => setTimeout(r, 30));
  assert.match(host.querySelector('.bs-sticky .bs-result').textContent, /kept on this device/);
  assert.equal(restBtn(host).disabled, false);
  srv2.st.fail = false;
  restBtn(host).click();
  await new Promise((r) => setTimeout(r, 30));
  const ids = [...new Set(srv2.calls.filter((c) => c.init.method === 'POST').map((c) => JSON.parse(c.init.body).request_id))];
  assert.equal(ids.length, 1);                                                             // same request id, so the script cannot save twice
});

domTest('location check: a refused move shows the script\'s plain message and can be tried again', async () => {
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = scriptFake({ saveReply: { ok: false, code: 'INVALID', message: 'Some details need fixing', fields: { area_id: 'That dog is already recorded in that room, so it has not moved.' } } });
  const save = mkSave(srv); await save.checkStatus(); lookups(save); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs: DOGS, areas: ROOMS, document: doc });
  const b = host.querySelector('[data-dog="sub-test-b"]');
  b.querySelector('.bs-no').click();
  const sel = b.querySelector('select'); sel.value = 'area-t2'; sel.dispatchEvent(new (doc.defaultView.Event)('input'));
  b.querySelector('.bs-btn').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.match(b.querySelector('.bs-err').textContent, /has not moved/);
  assert.equal(b.className.includes('bs-done'), false);
  assert.equal(b.querySelector('.bs-btn').disabled, false);
  assert.match(restBtn(host).textContent, /\(2\)/);                                        // a refused move does not take the dog out of the list
});

domTest('away and gone dogs in the daily list (browser side): off_site_temp is Away and keeps its room; deceased, sold, family, collected are dropped', () => {
  const T = fakeTables();
  const subj = T['BLD-subject.csv'].concat([{ id: 'sub-v', name: 'Vet Dog' }, { id: 'sub-g', name: 'Gone Dog' }, { id: 'sub-h', name: 'Dead Dog' }, { id: 'sub-r', name: 'Row Dead' }]);
  const status = T['BLD-subject_status.csv'].concat([{ subject_id: 'sub-v', state: 'off_site_temp' }, { subject_id: 'sub-g', state: 'Active' }, { subject_id: 'sub-h', state: 'deceased' }, { subject_id: 'sub-r', state: 'Active' }]);
  const occ = T['BLD-occupancy.csv'].concat([
    { id: 'o1', subject_id: 'sub-v', area_id: 'area-t1', moved_in: '2026-10-01' },
    { id: 'o2', subject_id: 'sub-g', area_id: 'area-t1', moved_in: '2026-10-01' }, { id: 'o3', subject_id: 'sub-g', off_site_kind: 'deceased', moved_in: '2026-10-09' },
    { id: 'o4', subject_id: 'sub-r', area_id: 'area-t2', moved_in: '2026-10-01' }, { id: 'o5', subject_id: 'sub-r', classification: 'Deceased', moved_in: '2026-10-09' }
  ]);
  const d = BLDOcc.dailyList({ area: T['BLD-area.csv'], subject: subj, subject_status: status, occupancy: occ });
  const ids = d.dogs.map((x) => x.id).sort();
  assert.deepEqual(ids, ['sub-test-a', 'sub-test-b', 'sub-v']);                           // sub-h, sub-g, sub-r (deceased) and sold/family/collected are gone
  const v = d.dogs.filter((x) => x.id === 'sub-v')[0];
  assert.equal(v.away, true); assert.equal(v.areaId, 'area-t1'); assert.equal(v.known, true);   // keeps its room
  assert.equal(d.dogs[d.dogs.length - 1].id, 'sub-v');                                    // Away dogs are listed last
  assert.equal(d.dogs.filter((x) => x.away).length, 1);
  // an Away dog still counts in its room for the temperature band
  const lk = BLDLook.fromTables(Object.assign({}, T, { 'BLD-subject.csv': subj, 'BLD-subject_status.csv': status, 'BLD-occupancy.csv': occ }), '2026-10-15');
  assert.ok(lk.dogs.some((x) => x.away));
});

domTest('off-site from the picker: saves temporary with no room; the dog stays listed as Off-site with a Back button', async () => {
  const occ = [{ id: 'o0', subject_id: 'sub-x', area_id: 'area-t1', moved_in: '2026-10-01' }, { id: 'o1', subject_id: 'sub-x', off_site_kind: 'temporary', moved_in: '2026-10-09' }];
  const d = BLDOcc.dailyList({ area: [{ id: 'area-t1', code: 'T1' }], subject: [{ id: 'sub-x', name: 'Test X' }], subject_status: [], occupancy: occ });
  assert.equal(d.dogs.length, 1); assert.equal(d.dogs[0].out, true); assert.equal(d.dogs[0].away, true); assert.equal(d.dogs[0].known, false);
  const Screens = require(CODE + '/screens/screens.js');
  const { doc, host } = page();
  const srv = scriptFake({ tables: ['occupancy', 'occupancy_check', 'occupancy_out'].map((key) => ({ key, file: 'BLD-occupancy.csv', on: true, mode: 'pending' })), saveReply: { ok: true, result: { status: 'queued', id: 'occ-1' } } });
  const save = mkSave(srv); save.TABLES.occupancy_out = ({ label: 'Dog taken out', file: 'BLD-occupancy.csv', fields: { subject_id: { type: 'ref', lookup: 'subject', required: true }, off_site_kind: { type: 'enum', values: ['temporary'], required: true } } });
  const dogs = [DOGS[0], d.dogs[0]];
  await save.checkStatus(); lookups(save, dogs); save.setCode('CODE');
  Screens.locationConfirm(host, { save, dogs, areas: ROOMS, offSite: true, document: doc });
  const a = host.querySelector('[data-dog="sub-test-a"]'), x = host.querySelector('[data-dog="sub-x"]');
  assert.match(x.textContent, /Off-site/); assert.doesNotMatch(x.textContent, /not recorded/); assert.match(x.querySelector('.bs-no').textContent, /Back/);
  assert.equal([...x.querySelectorAll('option')].some((o) => o.textContent === 'Off-site'), false);
  a.querySelector('.bs-no').click();
  const sel = a.querySelector('select');
  sel.value = [...sel.options].find((o) => o.textContent === 'Off-site').value; sel.dispatchEvent(new doc.defaultView.Event('input'));
  a.querySelector('.bs-move .bs-btn').click();
  await new Promise((r) => setTimeout(r, 30));
  const p = srv.posts().filter((y) => y.table === 'occupancy_out');
  assert.equal(p.length, 1); assert.equal(p[0].fields.subject_id, 'sub-test-a'); assert.equal(p[0].fields.off_site_kind, 'temporary'); assert.equal(p[0].fields.area_id, undefined);
});

domTest('location check look: the CD Hub font and tokens are in the stylesheet, scoped to this screen', () => {
  const css = read('screens/bld-save.css');
  assert.match(css, /--bs-display:var\(--house-font,inherit\)/); assert.match(css, /--bs-body:var\(--house-font,inherit\)/);
  assert.match(css, /\.bs\.bs-board\{/);
  assert.doesNotMatch(css, /--bs-accent:var\(--ljr-3/);          // orange only ever means a warning
  assert.match(css, /min-height:60px/);                          // big yes/no taps
  assert.match(css, /prefers-color-scheme:dark/);
});

domTest('Bloodline: "Where is everyone?" opens OFF with an honest "no dogs" message and loads the Board fonts once', () => {
  const w = bloodlinePage();
  w.show('confirm');
  const d = w.document;
  assert.match(d.querySelector('h2').textContent, /Where is everyone/);
  assert.match(d.querySelector('.bs-banner').textContent, /Saving is off/);
  assert.match(d.querySelector('.bs-empty').textContent, /No dogs are loaded/);
  assert.equal(d.querySelectorAll('#bld-fonts').length, 1);
  assert.match(d.getElementById('bld-fonts').href, /Bricolage\+Grotesque.*Figtree/);
  w.show('confirm');
  assert.equal(d.querySelectorAll('#bld-fonts').length, 1);
});

domTest('Bloodline: with the Drive route, dogs appear pre-filled from their latest occupancy row and taps stay disabled while saving is off', () => {
  const w = bloodlinePage();
  w.show('confirm');
  const T = fakeTables();
  w.BLDWire.provide(w.BLDLookups.fromTables(T, '2026-10-15'));
  const d = w.document;
  assert.equal(d.querySelectorAll('.bs-dog').length, 2);
  assert.match(d.querySelector('[data-dog="sub-test-a"] .bs-dog-was').textContent, /Last recorded: T2/);
  d.querySelectorAll('.bs-dog button, .bs-rest').forEach((b) => assert.equal(b.disabled, true));
});

domTest('Bloodline: staff load the dogs with their personal code, no Google sign-in; only the allowed lists are asked for', async () => {
  const srv = scriptFake();
  const w = bloodlinePage(srv.f);
  w.show('confirm');
  const d = w.document;
  d.querySelector('#bw-url').value = GOOD_URL;
  d.querySelector('#bw-on').click();
  await tick();
  const code = d.querySelector('input[type=password]');
  code.value = 'STAFFCODE12'; code.dispatchEvent(new w.Event('input'));
  const load = [...d.querySelectorAll('.bs-btn')].find((b) => /Load the dogs/.test(b.textContent));
  assert.ok(load, 'a Load button is offered when no dogs are loaded');
  load.click();
  await tick(60);
  const reads = srv.posts().filter((p) => p.action === 'read');
  assert.deepEqual(reads.map((p) => p.table), ['area', 'subject', 'occupancy', 'subject_status', 'requirement']);
  reads.forEach((p) => assert.equal(p.code, 'STAFFCODE12'));
  srv.calls.forEach((c) => assert.ok(!c.url.includes('STAFFCODE12')));
  assert.equal(d.querySelectorAll('.bs-dog').length, 2);
  assert.match(d.querySelector('[data-dog="sub-test-b"] .bs-dog-was').textContent, /Last recorded: T1/);
  assert.equal(d.querySelector('[data-dog="sub-test-a"] .bs-no').disabled, false);    // occupancy is switched on in this fake script
  assert.match(d.querySelector('.bs-rest').textContent, /All the rest unmoved \(2\)/);
  assert.equal(d.querySelector('.bs-rest').disabled, false);
});

test('rooms and bands: after a move the dog is in its NEW room only (the old row is never closed, so it must not count)', () => {
  const T = fakeTables();
  T['BLD-temperature_band.csv'] = [{ id: 'b1', band: 'four weeks and over', age_from_days: '29', age_to_days: '', min_temp: '10.0', max_temp: '26.0' }];
  const before = BLDLook.fromTables(T, '2026-10-15');
  assert.equal(before.bandForArea('area-t2').dogId, 'sub-test-a');                      // Test A is in T2 (latest row)
  assert.equal(before.bandForArea('area-t1').dogId, 'sub-test-b');                      // T1 has Test B (undated legacy row)
  T['BLD-occupancy.csv'] = T['BLD-occupancy.csv'].concat([{ id: 'occ-n', subject_id: 'sub-test-a', area_id: 'area-t3-1', moved_in: '2026-10-15', moved_out: '' }]);
  const after = BLDLook.fromTables(T, '2026-10-15');
  assert.equal(after.bandForArea('area-t3-1').dogId, 'sub-test-a');
  assert.match(after.bandForArea('area-t2').reason, /room unknown/);                      // no longer counted in T2
  assert.equal(after.roomsWithDogs, 2);                                                   // T1 (Test B) and T3.1 (Test A)
});

test('Bloodline patch: no escaped-newline text anywhere, and `git apply --check` accepts it on the page it was made for', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const patch = read('wired/bloodline-wiring.patch');
  // 1. real text, not escaped text: no literal backslash-n / backslash-t / backslash-r pairs (the original page's own
  //    \uXXXX escapes appear only on unchanged context lines, where they must stay exactly as they are)
  assert.equal(/\\[ntr]/.test(patch), false, 'a literal \\n, \\t or \\r in the patch');
  assert.equal(patch.includes('\r'), false);
  patch.split('\n').filter((l) => /^\+/.test(l) && !/^\+\+\+/.test(l)).forEach((l) => assert.equal(/\\u[0-9a-fA-F]{4}/.test(l), false, 'an added line carries an escape: ' + l));
  // 2. rebuild the page the patch expects (every context and removed line at its line number, filler elsewhere) and ask git
  const lines = [], hunks = patch.split('\n').reduce((acc, l) => { const m = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/.exec(l); if (m) acc.push({ start: +m[1], body: [] }); else if (acc.length && /^[ -]/.test(l) && !/^---/.test(l)) acc[acc.length - 1].body.push(l.slice(1)); return acc; }, []);
  assert.equal(hunks.length, 4);
  hunks.forEach((h) => { h.body.forEach((t, i) => { lines[h.start - 1 + i] = t; }); });
  for (let i = 0; i < lines.length; i++) if (lines[i] === undefined) lines[i] = 'filler line ' + (i + 1);
  const dir = fsx.mkdtempSync(pathx.join(os.tmpdir(), 'patchchk-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    fsx.writeFileSync(pathx.join(dir, 'index.html'), lines.join('\n') + '\n');
    fsx.writeFileSync(pathx.join(dir, 'p.patch'), patch);
    execFileSync('git', ['-C', dir, 'apply', '--check', 'p.patch']);          // throws (non-zero exit) if it does not apply
    execFileSync('git', ['-C', dir, 'apply', 'p.patch']);
    const after = fsx.readFileSync(pathx.join(dir, 'index.html'), 'utf8');
    assert.equal((after.match(/<script src="/g) || []).length, 7);           // bld-schema.js (context) + the six added
    assert.match(after, /BLDWire\.mount\(CUR\)/);
  } finally { fsx.rmSync(dir, { recursive: true, force: true }); }
});

test('w(): species words from the last read that carried them, kept on the phone; a read without words keeps them; never had any gives the word in use today @regression', async () => {
  const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const srv = scriptFake({ reads: { area: { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0 } } } });
  const s = mkSave(srv, { localStorage: ls }); await s.checkStatus(); s.setCode('C1');
  assert.equal(s.w('y', 'pups'), 'pups');                     // never had words: today's word, unchanged
  s.dropCache(); await s.read('area');
  assert.equal(s.w('y', 'pups'), 'pups');                     // a cache miss sends none: still today's word
  srv.st.reads.area = { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0, words: { n: 'wordA', y: 'wordB' } } };
  s.dropCache(); await s.read('area');
  assert.equal(s.w('y', 'pups'), 'wordB');
  assert.equal(s.w('g', 'litter'), 'litter');         // a word the reply left out: today's word
  srv.st.reads.area = { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0 } };
  s.dropCache(); await s.read('area');
  assert.equal(s.w('y', 'pups'), 'wordB');                     // a miss never flips back
  s.setCode('C2');
  assert.equal(s.w('n', 'dog'), 'wordA');                    // the words belong to the site, not the code
  const again = mkSave(srv, { localStorage: ls });              // a fresh page on the same phone
  assert.equal(again.w('n', 'dog'), 'wordA');
  store['bld.words'] = 'not json';
  assert.equal(mkSave(srv, { localStorage: ls }).w('n', 'dog'), 'dog');
});

test('banner: the list name follows the species words, unchanged with none @regression', async () => {
  const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const srv = scriptFake({ tables: [] });
  const s = mkSave(srv, { localStorage: ls }); await s.checkStatus();
  assert.equal(s.banner('occupancy').text, 'Saving to "Where the dogs are" is not switched on yet.');   // no words: as today
  store['bld.words'] = JSON.stringify({ n: 'Wordx', p: 'wordys' });
  const t = mkSave(srv, { localStorage: ls }); await t.checkStatus();
  assert.equal(t.banner('occupancy').text, 'Saving to "Where the wordys are" is not switched on yet.');
  store['bld.words'] = JSON.stringify({ n: 'Wordx' });
  const u = mkSave(srv, { localStorage: ls }); await u.checkStatus();
  assert.equal(u.banner('occupancy').text, 'Saving to "Where the wordxs are" is not switched on yet.');   // no plural word: name + s
  assert.equal(u.banner('area_reading').text, 'Saving to "' + BLDSave.TABLES.area_reading.label + '" is not switched on yet.');   // a name with no animal word is untouched
});

test('validate: the too-many-in-one-list message follows the species words, unchanged with none @regression', () => {
  const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const ids = Array.from({ length: 501 }, (_, i) => 'x' + i);
  const msg = (x) => x.validate('occupancy_check', { dog_ids: ids, moved_count: '0' }).errors.dog_ids;
  assert.equal(msg(mkSave(scriptFake(), { localStorage: ls })), 'Too many dogs in one list (the limit is 500).');
  store['bld.words'] = JSON.stringify({ n: 'Wordx', p: 'wordys' });
  assert.equal(msg(mkSave(scriptFake(), { localStorage: ls })), 'Too many wordys in one list (the limit is 500).');
});

test('role(): the role the script reported on the last read, for showing owner-only buttons; cleared with the code (TEMPS, 12 Nov 2026)', async () => {
  const srv = scriptFake({ reads: { area: { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0, role: 'OWNER' } } } });
  const s = mkSave(srv); await s.checkStatus();
  assert.equal(s.role(), '');
  s.setCode('SECRETCODE1');
  assert.equal(s.role(), '');
  await s.read('area');
  assert.equal(s.role(), 'OWNER');
  srv.st.reads.area = { ok: false, code: 'BAD_CODE', message: 'no' };
  await s.read('area');
  assert.equal(s.role(), 'OWNER');   // a refusal does not change it; a new code does
  s.setCode('OTHER');
  assert.equal(s.role(), '');
  srv.st.reads.area = { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0, role: 'STAFF' } };
  await s.read('area');
  assert.equal(s.role(), 'STAFF');
  s.clearCode();
  assert.equal(s.role(), '');
});

test('name(): the name held against this code from the last read (Welcome line); cleared with the code (13 Nov 2026)', async () => {
  const srv = scriptFake({ reads: { area: { ok: true, result: { table: 'area', fields: ['id'], rows: [], count: 0, role: 'STAFF', name: 'Sam Staff' } } } });
  const s = mkSave(srv); await s.checkStatus();
  s.setCode('SECRETCODE1');
  assert.equal(s.name(), '');
  await s.read('area');
  assert.equal(s.name(), 'Sam Staff');
  s.setCode('OTHER');
  assert.equal(s.name(), '');
  await s.read('area');
  s.clearCode();
  assert.equal(s.name(), '');
});

// the owner 16 Nov 2026: saves sent together (the round) all hit the script at once; all but one gave up with BUSY.
// One device now sends its saves one at a time, and a failed save does not stop the next.
test('saves sent together go one at a time; a failed one does not stop the next', async () => {
  let now = 0, most = 0, n = 0;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    now++; most = Math.max(most, now); const mine = ++n;
    await new Promise((r) => setTimeout(r, 30));
    now--;
    return { json: async () => (mine === 2 ? { ok: false, code: 'INVALID', message: 'bad' } : { ok: true, result: { id: 'x' + mine } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const rs = await Promise.all(['a', 'b', 'c'].map((id) => s.act('link_end', { id })));
  assert.deepEqual(rs.map((r) => r.ok), [true, false, true]);
  assert.equal(most, 1);
  assert.equal(s.sending(), 0);   // all answered: leaving the page no longer asks first
});

// OV12 16 Nov 2026: leaving the page while saves wait their turn dropped them. sending() counts the saves not yet answered.
test('saves still waiting are counted until each is answered', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    await gate;
    return { json: async () => ({ ok: true, result: { id: 'x' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const all = Promise.all(['a', 'b'].map((id) => s.act('link_end', { id })));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.sending(), 2);
  release();
  await all;
  assert.equal(s.sending(), 0);
});

// OV12 20 Nov 2026: a round of saves all said "Saving..." for minutes. Each save is told how many are ahead of it,
// again as that changes, and 0 when it is actually sent.
test('each save is told its place in the line: 2 ahead, 1 ahead, then 0 when sent', async () => {
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    await new Promise((r) => setTimeout(r, 15));
    return { json: async () => ({ ok: true, result: { id: 'x' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const seen = { a: [], b: [], c: [] };
  const rs = await Promise.all(['a', 'b', 'c'].map((id) => s.act('link_end', { id }, undefined, (n) => seen[id].push(n))));
  assert.deepEqual(rs.map((r) => r.ok), [true, true, true]);
  assert.deepEqual(seen, { a: [0], b: [1, 0], c: [2, 1, 0] });
});

test('submit passes its place in the line too, and a screen error in onTurn never stops the save', async () => {
  const srv = fakeServer();
  const s = mk(srv, { scriptUrl: GOOD_URL });
  await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }] }); s.setCode('SECRETCODE1');
  const told = [];
  const r = await s.submit('area_reading', { area_id: 'area-t1', min_c: '21.4', max_c: '24.1' }, { onTurn: (n) => { told.push(n); throw new Error('screen bug'); } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(told, [0]);
});

// NEVER LOSE AN ENTRY (OV12 20 Nov 2026: most of a temperature round was still waiting its turn when the app closed).
function memStore() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; }
test('outbox: every save is kept on the phone the moment it is pressed, without the code, and leaves once saved', async () => {
  const local = memStore(); let release; const gate = new Promise((r) => { release = r; });
  const posts = [];
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    posts.push(JSON.parse(init.body)); await gate;
    return { json: async () => ({ ok: true, result: { id: 'x' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('SECRETCODE9');
  const all = Promise.all(['a', 'b', 'c'].map((id) => s.act('link_end', { id })));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.outbox.count(), 3);
  assert.ok(!local.m['bld.outbox'].includes('SECRETCODE9'), 'the code is never kept');
  release(); await all;
  assert.equal(s.outbox.count(), 0);
  assert.equal(local.m['bld.outbox'], undefined);
});

test('outbox: saves dropped when the phone sleeps or the app closes are sent when it opens again, with the same request ids', async () => {
  const local = memStore();
  const hang = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    throw new TypeError('Load failed');   // the phone slept: the browser drops every waiting save (20 Nov 2026)
  };
  const a = BLDSave.create({ fetch: hang, localStorage: local, sessionStorage: null });
  a.setScriptUrl(GOOD_URL); a.setCode('ABC');
  ['r1', 'r2', 'r3'].forEach((id) => a.act('link_end', { id }, 'r-kept-000' + id.slice(1)));
  await new Promise((r) => setTimeout(r, 5));
  const posts = [];
  const ok = async (url, init = {}) => { posts.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: { id: 'x' } }) }; };
  const b = BLDSave.create({ fetch: ok, localStorage: local, sessionStorage: null });
  b.setScriptUrl(GOOD_URL); b.setCode('NEWCODE');
  assert.equal(b.outbox.count(), 3);
  assert.equal(await b.outbox.flush(), 0);
  assert.deepEqual(posts.map((p) => p.request_id), ['r-kept-0001', 'r-kept-0002', 'r-kept-0003']);
  assert.ok(posts.every((p) => p.code === 'NEWCODE'), 'the code held now is added when sent');
});

test('outbox: no answer, busy or saving off keeps it; a refusal is listed as not saved; DUPLICATE counts as saved', async () => {
  const local = memStore();
  const replies = { r1: { ok: false, code: 'BUSY', message: 'busy' }, r2: { ok: false, code: 'SAVE_OFF', message: 'off' }, r3: { ok: false, code: 'INVALID', message: 'Say which room.' }, r4: { ok: false, code: 'DUPLICATE', message: 'dup' } };
  const f = async (url, init = {}) => { const b = JSON.parse(init.body); return { json: async () => replies[b.fields.id] }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const rs = await Promise.all(['r1', 'r2', 'r3', 'r4'].map((id) => s.act('link_end', { id })));
  assert.equal(rs[0].kept, true); assert.match(rs[0].message, /kept on this device/);
  assert.equal(rs[1].kept, true);
  assert.equal(rs[2].kept, false); assert.equal(rs[2].message, 'Say which room.');
  assert.equal(s.outbox.count(), 2);
  assert.deepEqual(s.outbox.refused().map((x) => x.message), ['Say which room.']);
  s.outbox.dismissRefused(s.outbox.refused()[0].id);
  assert.equal(s.outbox.refused().length, 0);
});

test('outbox: after 23 hours an entry is not sent by itself; the person can send it after checking, or remove it', async () => {
  const local = memStore();
  local.setItem('bld.outbox', JSON.stringify([
    { id: 'r-old-00001', at: new Date(Date.now() - 24 * 3600000).toISOString(), body: { v: 1, request_id: 'r-old-00001', action: 'link_end', fields: { id: 'a' } } },
    { id: 'r-old-00002', at: new Date(Date.now() - 24 * 3600000).toISOString(), body: { v: 1, request_id: 'r-old-00002', action: 'link_end', fields: { id: 'b' } } }
  ]));
  const posts = [];
  const f = async (url, init = {}) => { posts.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: {} }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  assert.equal(await s.outbox.flush(), 2);
  assert.equal(posts.length, 0);
  assert.deepEqual(s.outbox.items().map((x) => x.old), [true, true]);
  s.outbox.remove('r-old-00002');
  assert.equal(await s.outbox.flush({ old: true }), 0);
  assert.deepEqual(posts.map((p) => p.request_id), ['r-old-00001']);
});

test('outbox: a save still being sent from this page is not sent a second time by "Send now"', async () => {
  const local = memStore(); let release; const gate = new Promise((r) => { release = r; });
  const posts = [];
  const f = async (url, init = {}) => { posts.push(JSON.parse(init.body).request_id); await gate; return { json: async () => ({ ok: true, result: {} }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const p = s.act('link_end', { id: 'a' }, 'r-once-00001');
  const fl = s.outbox.flush();
  await new Promise((r) => setTimeout(r, 5));
  release(); await p; await fl;
  assert.deepEqual(posts, ['r-once-00001']);
  assert.equal(s.outbox.count(), 0);
});

// the owner 16 Nov 2026: two people saving at once. BUSY means nothing was written, so the same save (same request id) is
// sent again after a pause, up to 3 times; only then is the person told.
test('BUSY (someone else saving) is retried with the same request id and then saves', async () => {
  const sent = [];
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', on: true }], proposed: [] }) };
    const b = JSON.parse(init.body); sent.push(b);
    return { json: async () => (sent.length < 3 ? { ok: false, code: 'BUSY', message: 'Someone else is saving right now.' } : { ok: true, result: { status: 'saved', id: 'r1' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null, busyPauseMs: 5 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const r = await s.act('link_end', { id: 'lnk-1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map((b) => b.request_id)).size, 1, 'the same save, never two');
});

test('BUSY that never clears: after 3 retries the person is told, plainly', async () => {
  let n = 0;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    n++; return { json: async () => ({ ok: false, code: 'BUSY', message: 'Someone else is saving right now. Wait a moment and press save again.' }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: null, sessionStorage: null, busyPauseMs: 5 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const r = await s.act('link_end', { id: 'lnk-1' });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BUSY');
  assert.equal(n, 4);
});

// SIGN IN AGAIN (the owner 22 Nov 2026: owner Google sign-in; she enters every reading and maybe only one saves). A Google
// sign-in lasts about an hour. When it ends mid-round, nothing is lost or refused: every reading stays kept and goes
// once she signs in again, each saved once.
test('owner sign-in ends mid-round: every reading is kept, none refused, and all save once after signing in again', async () => {
  const local = memStore();
  let token = 'ya29.first-sign-in';
  const saved = {}, posts = [];
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body); posts.push(b);
    // the script: the first sign-in has ended on its side once the second reading arrives
    if (b.google_token !== 'ya29.second-sign-in' && posts.length > 1) return { json: async () => ({ ok: false, code: 'GOOGLE_NOT_OWNER', message: 'This Google account is not on the owner list. Enter your staff code. Nothing was saved.' }) };
    saved[b.request_id] = (saved[b.request_id] || 0) + 1;
    return { json: async () => ({ ok: true, result: { status: 'saved', id: 'rdg-' + b.request_id } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, google: () => token });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-1' }, { id: 'area-2' }, { id: 'area-3' }, { id: 'area-4' }] });
  const r1 = await s.submit('area_reading', { area_id: 'area-1', min_c: '18.0', max_c: '21.0' });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  // the script turns down the sign-in: kept, never listed as Not saved, and the person is asked to sign in again
  const r2 = await s.submit('area_reading', { area_id: 'area-2', min_c: '18.5', max_c: '21.5' });
  assert.equal(r2.ok, false); assert.equal(r2.kept, true); assert.equal(r2.signIn, true); assert.match(r2.message, /sign in again/);
  assert.equal(s.outbox.refused().length, 0, 'never refused for an ended sign-in');
  assert.equal(s.outbox.needsSignIn(), true);
  // it is not sent again with the same sign-in
  const before = posts.length; await s.outbox.flush(); assert.equal(posts.length, before);
  // the sign-in ends on the phone too: the next readings are kept without being sent
  token = '';
  const r3 = await s.submit('area_reading', { area_id: 'area-3', min_c: '19.0', max_c: '22.0' });
  const r4 = await s.submit('area_reading', { area_id: 'area-4', min_c: '19.5', max_c: '22.5' });
  assert.equal(r3.kept, true); assert.equal(r3.signIn, true); assert.equal(r4.kept, true);
  assert.equal(posts.length, before, 'nothing is sent while no one is signed in');
  assert.equal(s.outbox.count(), 3);
  assert.ok(!local.m['bld.outbox'].includes('ya29.'), 'the Google sign-in is never kept');
  // signed in again: every kept reading goes, each saved exactly once, and the box is empty
  token = 'ya29.second-sign-in';
  assert.equal(s.outbox.needsSignIn(), false);
  assert.equal(await s.outbox.flush(), 0);
  assert.deepEqual(Object.keys(saved).sort(), [r1.requestId, r2.requestId, r3.requestId, r4.requestId].sort());
  assert.ok(Object.values(saved).every((n) => n === 1), 'each reading saved once');
  assert.equal(s.outbox.refused().length, 0);
});


test('owner sign-in ended: with the shared quiet renewal on the page, waiting readings renew it and go by themselves', async () => {
  const local = memStore(); let tok = ''; const posts = [];
  global.window = {
    DashAuth: { valid: () => (tok ? { access_token: tok } : null) },
    BLDSave: { refreshOwnerToken: async () => { tok = 'ya29.renewed'; return tok; } }
  };
  try {
    const f = async (url, init = {}) => { const b = JSON.parse(init.body); posts.push(b); return { json: async () => ({ ok: true, result: { status: 'saved' } }) }; };
    const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
    s.setScriptUrl(GOOD_URL);
    const r = await s.act('link_end', { id: 'a' });
    assert.equal(r.kept, true); assert.equal(r.signIn, true); assert.equal(posts.length, 0);
    await s.outbox.flush();   // asks for a quiet renewal, then sends with it
    for (let i = 0; i < 20 && s.outbox.count(); i++) await new Promise((res) => setTimeout(res, 5));
    assert.equal(s.outbox.count(), 0);
    assert.equal(posts.length, 1); assert.equal(posts[0].google_token, 'ya29.renewed'); assert.equal(posts[0].request_id, r.requestId);
  } finally { delete global.window; }
});

// OV13 22 Nov 2026: saves took 19-60 s; the first try saved but its answer never came; the resend (same entry) was
// answered DUPLICATE and the page said "Not saved". A DUPLICATE after a try with no answer means that try saved it.
test('first try saved but its answer was lost: the resend answered DUPLICATE counts as saved, with nothing left kept', async () => {
  const local = memStore(); const tries = [];
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body); tries.push(b.request_id);
    if (tries.length === 1) throw new TypeError('Load failed');   // the script saved it, but the answer never reached the phone
    return { json: async () => ({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.' }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, google: false });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-1' }] }); s.setCode('ABC');
  const r1 = await s.submit('area_reading', { area_id: 'area-1', min_c: '18.0', max_c: '21.0' });
  assert.equal(r1.kept, true);
  // the screen keeps the same request id and the person presses Save again
  const r2 = await s.submit('area_reading', { area_id: 'area-1', min_c: '18.0', max_c: '21.0' }, { requestId: r1.requestId });
  assert.equal(r2.ok, true, JSON.stringify(r2)); assert.equal(r2.message, 'Saved.');
  assert.equal(s.outbox.count(), 0); assert.equal(s.outbox.refused().length, 0);
  assert.deepEqual(tries, [r1.requestId, r1.requestId]);
});

test('a DUPLICATE for an entry whose tries were all answered is still told as before (a different entry already saved)', async () => {
  const local = memStore();
  const f = async (url, init = {}) => ({ json: async () => ({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' }) });
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, google: false });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const r = await s.act('link_end', { id: 'a' });
  assert.equal(r.ok, false); assert.equal(r.code, 'DUPLICATE');
  assert.equal(s.outbox.count(), 0);
});

test('a kept entry resent after a lost answer and answered DUPLICATE leaves the box as saved, never as Not saved', async () => {
  const local = memStore(); let n = 0;
  const f = async (url, init = {}) => { n++; if (n === 1) throw new TypeError('Load failed'); return { json: async () => ({ ok: false, code: 'DUPLICATE', message: 'dup' }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, google: false });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const r = await s.act('link_end', { id: 'a' });
  assert.equal(r.kept, true);
  assert.equal(await s.outbox.flush(), 0);
  assert.equal(s.outbox.refused().length, 0);
});

test('outbox: kept temperature readings are sent before older kept entries of other kinds (temps first) @regression', async () => {
  const local = memStore(), posts = [];
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    posts.push(JSON.parse(init.body).request_id); return { json: async () => ({ ok: true, result: { id: 'x' } }) };
  };
  const t0 = Date.now();
  const item = (id, table, m) => ({ id, at: new Date(t0 - m * 60000).toISOString(), body: { v: 1, request_id: id, table, action: 'add', fields: {} } });
  local.setItem('bld.outbox', JSON.stringify([item('r-job-0001', 'check_log', 9), item('r-temp-0001', 'area_reading', 5), item('r-job-0002', 'check_log', 4), item('r-temp-0002', 'area_reading', 1)]));
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  assert.equal(await s.outbox.flush(), 0);
  assert.deepEqual(posts, ['r-temp-0001', 'r-temp-0002', 'r-job-0001', 'r-job-0002']);
});

test('outbox: kept entries are sent at once when the page is shown again (tab back, phone unlocked, page restored) @regression', async () => {
  const local = memStore(), posts = [];
  let online = false;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    if (!online) throw new TypeError('Load failed');   // the phone locked mid-save
    if (init.keepalive) return { json: async () => ({ ok: true }) };   // the send on hide is tested on its own below
    posts.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: { id: 'x' } }) };
  };
  const ev = () => { const h = {}; return { on: h, addEventListener: (n, fn) => { (h[n] = h[n] || []).push(fn); }, fire: (n) => (h[n] || []).forEach((fn) => fn()) }; };
  const doc = Object.assign(ev(), { hidden: true }), win = ev();
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, document: doc, window: win });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  await s.act('link_end', { id: 'r1' }, 'r-wake-0001');
  assert.equal(s.outbox.count(), 1);
  online = true;
  doc.fire('visibilitychange');                 // still hidden: nothing is sent
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(posts.length, 0);
  doc.hidden = false; doc.fire('visibilitychange');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(posts.map((p) => p.request_id), ['r-wake-0001']);
  assert.equal(s.outbox.count(), 0);
  await s.act('link_end', { id: 'r2' }, 'r-wake-0002').then(() => {});   // sent normally
  online = false; await s.act('link_end', { id: 'r3' }, 'r-wake-0003'); online = true;
  win.fire('pageshow');                          // restored from the back/forward cache
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(posts.map((p) => p.request_id), ['r-wake-0001', 'r-wake-0002', 'r-wake-0003']);
  assert.equal(s.outbox.count(), 0);
});

test('outbox: as the page is hidden, kept entries are handed to the browser with keepalive; they stay kept until answered @regression', async () => {
  const local = memStore(), posts = [];
  let online = false;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    posts.push({ keepalive: !!init.keepalive, type: init.headers && init.headers['Content-Type'], body: JSON.parse(init.body) });
    if (!online) throw new TypeError('Load failed');
    const b = JSON.parse(init.body);
    return { json: async () => (b.request_id === 'r-hide-0001' ? { ok: false, code: 'DUPLICATE', message: 'already saved' } : { ok: true, result: { id: 'x' } }) };
  };
  const ev = () => { const h = {}; return { addEventListener: (n, fn) => { (h[n] = h[n] || []).push(fn); }, fire: (n) => (h[n] || []).forEach((fn) => fn()) }; };
  const doc = Object.assign(ev(), { hidden: false }), win = ev();
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, document: doc, window: win });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  await s.act('link_end', { id: 'r1' }, 'r-hide-0001');
  await s.act('dog_photo', { data: 'x'.repeat(20000) }, 'r-hide-0002');   // too big for keepalive: waits for a normal send
  assert.equal(s.outbox.count(), 2);
  posts.length = 0;
  doc.hidden = true; doc.fire('visibilitychange');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(posts.map((p) => [p.body.request_id, p.keepalive, p.body.code]), [['r-hide-0001', true, 'ABC']]);
  assert.equal(posts[0].type, 'text/plain;charset=utf-8');   // a simple request: no pre-flight
  assert.equal(s.outbox.count(), 2, 'a keepalive send never takes an entry out of the box');
  posts.length = 0; win.fire('pagehide');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(posts.length, 1);
  // the keepalive saved it; the next normal send is answered DUPLICATE and counts as saved
  online = true; doc.hidden = false; doc.fire('visibilitychange');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.outbox.count(), 0);
  assert.deepEqual(s.outbox.refused(), [], 'the DUPLICATE after a keepalive is saved, never Not saved');
});

// the owner 29 Nov 2026: 62 kept readings were "not confirmed". The script remembers a request id for 6 hours at most,
// so a kept entry older than that is looked up in the records before it is sent again.
test('outbox: a kept reading older than 6 hours is checked first; found = saved and not sent; missing = sent; no answer = kept, not sent @regression', async () => {
  const run = async (readReply, ageH) => {
    const local = memStore(), posts = [];
    const entry = { id: 'rq-kept-0001', at: new Date(Date.now() - ageH * 3600000).toISOString(),
      body: { v: 1, request_id: 'rq-kept-0001', table: 'area_reading', action: 'add', fields: { area_id: 'area-t1', thermometer_id: 'thm-1', period_start: '2026-11-11T12:00:00+00:00', min_c: '12.0', max_c: '18.0' } } };
    local.m['bld.outbox'] = JSON.stringify([entry]);
    const f = async (url, init = {}) => {
      if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
      const b = JSON.parse(init.body); posts.push(b);
      if (b.action === 'read') { if (readReply === 'offline') throw new Error('offline'); return { json: async () => ({ ok: true, result: { rows: readReply, truncated: false } }) }; }
      return { json: async () => ({ ok: true, result: { status: 'saved', id: 'rdg-new' } }) };
    };
    const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
    s.setScriptUrl(GOOD_URL); s.setCode('ABC');
    await s.outbox.flush({ old: true });
    return { posts, kept: s.outbox.count() };
  };
  const saved = [{ id: 'rdg-1', area_id: 'area-t1', thermometer_id: 'thm-1', period_start: '2026-11-11 12:00', min_c: '12.0', max_c: '18.0' }];
  // already in the records: it leaves the box as saved, nothing is sent
  let r = await run(saved, 30);
  assert.ok(r.posts.length >= 1 && r.posts.every((b) => b.action === 'read'), 'only reads');
  assert.equal(r.posts[0].table, 'area_reading');
  assert.equal(r.posts[0].filter.area_id, 'area-t1');
  assert.equal(r.kept, 0);
  // not in the records: it is sent once
  r = await run([], 30);
  assert.equal(r.posts.filter((b) => b.action === 'add').length, 1);
  assert.equal(r.kept, 0);
  // the records could not be read: kept, not sent
  r = await run('offline', 30);
  assert.equal(r.posts.filter((b) => b.action === 'add').length, 0);
  assert.equal(r.kept, 1);
  // a reading kept for less than 6 hours goes straight away (the script still knows its request id)
  r = await run(saved, 2);
  assert.deepEqual(r.posts.map((b) => b.action), ['add']);
});

test('kept-check: a daily check is found by check type, dog and day; a whole-site tap by any of its dogs; a different slot or day is not found @regression', () => {
  const K = require('../../cdhub/staff/lib/kept-check.js');
  const item = (body, at) => ({ at: at || '2026-11-20T09:00:00Z', body });
  const read = item({ table: 'area_reading', action: 'add', fields: { area_id: 'area-a', thermometer_id: '', period_start: '2026-11-20T00:00:00+00:00' } });
  assert.equal(K.found(read, [{ area_id: 'area-a', thermometer_id: 'thm-1', period_start: '2026-11-20 00:00' }]), true);   // older entry named no thermometer
  assert.equal(K.found(read, [{ area_id: 'area-a', period_start: '2026-11-20 12:00' }]), false);                        // the other slot
  const plain = item({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-1', subject_id: 'sub-a', happened_at: '2026-11-19T12:00:00Z' } });
  assert.equal(K.found(plain, [{ check_type_id: 'cty-1', subject_id: 'sub-a', happened_at: '2026-11-19T12:00:00Z' }]), true);
  assert.equal(K.found(plain, [{ check_type_id: 'cty-1', subject_id: 'sub-b', happened_at: '2026-11-19T12:00:00Z' }]), false);
  assert.equal(K.found(plain, [{ check_type_id: 'cty-1', subject_id: 'sub-a', happened_at: '2026-11-18T12:00:00Z' }]), false);
  const site = item({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'cty-2', dog_ids: 'sub-a|sub-b' } });
  assert.equal(K.found(site, [{ check_type_id: 'cty-2', subject_id: '', covered_ids: 'sub-b', taken_at: '2026-11-20T09:01:00Z' }]), true);
  assert.equal(K.needsCheck(site, Date.parse('2026-11-20T14:00:00Z')), false);   // 5 hours: the script still knows it
  assert.equal(K.needsCheck(site, Date.parse('2026-11-20T15:30:00Z')), true);
  assert.equal(K.needsCheck(item({ table: 'link', action: 'link_end' }), Date.parse('2026-11-25T00:00:00Z')), false);
});

test('kept-check: the row a kept job entry was saved as is named only when dog, place, part of the day and minute all agree @regression', async () => {
  const K = require('../../cdhub/staff/lib/kept-check.js');
  const at = '2026-11-19T09:00:20Z', row = (id, over) => Object.assign({ id, check_type_id: 'cty-1', subject_id: 'sub-a', area_id: '', time_given: 'part:1', happened_at: '2026-11-19T09:00:20+00:00' }, over);
  const plain = { at, body: { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-1', subject_id: 'sub-a', time_given: 'part:1', happened_at: at } } };
  assert.deepEqual(K.rowIds(plain, [row('l1', { happened_at: '2026-11-19T17:00:00Z' }), row('l2', { subject_id: 'sub-b' }), row('l3', { time_given: 'part:2' }), row('l4', { area_id: 'area-a' }), row('l5')]), ['l5']);
  assert.deepEqual(K.rowIds({ at, body: { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-1', subject_id: 'sub-a' } } }, [row('l5')]), []);
  const site = { at, body: { table: 'check_log', action: 'add_site', fields: { check_type_id: 'cty-1', dog_ids: 'sub-a|sub-b', happened_at: at } } };
  assert.deepEqual(K.rowIds(site, [row('m1'), row('m2', { subject_id: 'sub-b' }), row('m3', { subject_id: 'sub-c' }), row('m4', { subject_id: '', covered_ids: 'sub-b|sub-d' })]), ['m1', 'm2', 'm4']);
  assert.deepEqual(K.rowIds({ at, body: { table: 'area_reading', fields: { area_id: 'area-a', period_start: at } } }, [{ id: 'r1', area_id: 'area-a', period_start: at }]), []);
  const hit = {};
  assert.equal(await K.check(plain, async () => ({ ok: true, rows: [row('l5')] }), '2026-11-19', hit), 'found');
  assert.deepEqual(hit.ids, ['l5']);
  assert.equal(await K.check(plain, async () => ({ ok: true, rows: [row('l5')] }), '2026-11-19'), 'found');
});

test('kept-check: two appliances or two medicines of one minute: only the own record is named, none when it is not there or not certain @regression', async () => {
  const K = require('../../cdhub/staff/lib/kept-check.js');
  const at = '2026-11-19T09:00:20Z', base = { check_type_id: 'cty-1', subject_id: '', area_id: 'area-a', item_id: '', item: '', time_given: '', happened_at: at };
  const entry = (over) => ({ at, body: { table: 'check_log', action: 'add', fields: Object.assign({ check_type_id: 'cty-1', area_id: 'area-a', happened_at: at }, over) } });
  const row = (id, over) => Object.assign({}, base, { id }, over);
  const tests = [row('a', { item_id: 'itm-a' }), row('b', { item_id: 'itm-b' }), row('c', { item_id: 'itm-c' })];
  assert.deepEqual(K.rowIds(entry({ item_id: 'itm-b' }), tests), ['b']);
  assert.deepEqual(K.rowIds(entry({ item_id: 'itm-b' }), [tests[0], tests[2]]), []);
  const dog = { subject_id: 'sub-a', area_id: '' }, meds = [row('w', Object.assign({ item: 'Pretend  WORMER' }, dog)), row('f', Object.assign({ item: 'Pretend flea' }, dog))];
  assert.deepEqual(K.rowIds(entry(Object.assign({ item: 'pretend wormer ' }, dog)), meds), ['w']);
  assert.deepEqual(K.rowIds(entry(Object.assign({ item: 'pretend wormer' }, dog)), [meds[1]]), []);
  assert.deepEqual(K.rowIds(entry(dog), meds), []);
  assert.deepEqual(K.rowIds(entry(Object.assign({ item: 'pretend wormer' }, dog)), [meds[0], Object.assign({}, meds[0], { id: 'w2' })]), []);
  const fixed = row('b2', { item_id: 'itm-b', corrects_id: 'b', outcome: 'ok' });
  assert.deepEqual(K.rowIds(entry({ item_id: 'itm-b' }), tests.concat(fixed)), ['b2']);
  assert.deepEqual(K.rowIds(entry({ item_id: 'itm-b' }), tests.concat(Object.assign({}, fixed, { outcome: 'void' }))), []);
  assert.equal(K.sameRecord(entry({ item_id: 'itm-b' }), tests[1]), true);
  assert.equal(K.sameRecord(entry({ item_id: 'itm-b' }), tests[0]), false);
});

// the owner 29 Nov 2026: an import of missed readings sent one request per row (17-37 s each live)
test('submitMany: one add_many request for a list; each item kept until its own answer; old script falls back one by one; no answer keeps all @regression', async () => {
  const local = memStore(); const posts = []; let mode = 'many'; let release; let gate = null;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body); posts.push(b);
    if (gate) await gate;
    if (mode === 'offline') throw new Error('offline');
    if (b.action === 'add_many') {
      if (mode === 'old') return { json: async () => ({ ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' }) };
      return { json: async () => ({ ok: true, result: { status: 'many', items: b.items.map((it, i) => (i === 1 ? { request_id: it.request_id, ok: false, code: 'INVALID', message: 'Say which room.' } : { request_id: it.request_id, ok: true, result: { status: 'saved', id: 'rdg-' + i } })) } }) };
    }
    return { json: async () => ({ ok: true, result: { status: 'saved', id: 'one' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC'); s.setLookups({ area: [{ id: 'area-t1' }] });
  await s.checkStatus();
  const list = ['rq-item-0001', 'rq-item-0002', 'rq-item-0003'].map((id) => ({ fields: { area_id: 'area-t1', min_c: '12.0', max_c: '18.0' }, requestId: id }));
  // kept on the device while the list is in flight, without the code
  gate = new Promise((r) => { release = r; });
  const pending = s.submitMany('area_reading', list);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.outbox.count(), 3);
  assert.ok(!local.m['bld.outbox'].includes('"ABC"'));
  release(); gate = null;
  const rs = await pending;
  assert.equal(posts.length, 1);
  assert.equal(posts[0].action, 'add_many');
  assert.deepEqual(posts[0].items.map((x) => x.request_id), ['rq-item-0001', 'rq-item-0002', 'rq-item-0003']);
  assert.deepEqual(rs.map((r) => r.ok), [true, false, true]);
  assert.equal(rs[1].message, 'Say which room.');
  assert.equal(s.outbox.count(), 0, 'saved and refused items leave the box');
  // a script with no list save yet: the same items go one at a time, same ids
  mode = 'old'; posts.length = 0;
  const again = list.map((x, i) => ({ fields: x.fields, requestId: 'rq-old-000' + i }));
  const rs2 = await s.submitMany('area_reading', again);
  assert.deepEqual(posts.map((b) => b.action), ['add_many', 'add', 'add', 'add']);
  assert.deepEqual(posts.slice(1).map((b) => b.request_id), ['rq-old-0000', 'rq-old-0001', 'rq-old-0002']);
  assert.ok(rs2.every((r) => r.ok));
  // no answer: every item stays kept for a resend
  mode = 'offline';
  const rs3 = await s.submitMany('area_reading', list.map((x, i) => ({ fields: x.fields, requestId: 'rq-off-000' + i })));
  assert.ok(rs3.every((r) => r.ok === false && r.kept === true));
  assert.equal(s.outbox.count(), 3);
});

test('submitMany: an item can be a whole-site add (add_site); it goes in the list with its action, and one by one with it on an old script @regression', async () => {
  const local = memStore(); const posts = []; let mode = 'many';
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body); posts.push(b);
    if (b.action === 'add_many') {
      if (mode === 'old') return { json: async () => ({ ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' }) };
      return { json: async () => ({ ok: true, result: { items: b.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'r-' + i } })) } }) };
    }
    return { json: async () => ({ ok: true, result: { status: 'saved', id: 'one' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC'); s.setLookups({ area: [{ id: 'area-t1' }] });
  await s.checkStatus();
  const fields = { area_id: 'area-t1', min_c: '12.0', max_c: '18.0' };
  const rs = await s.submitMany('area_reading', [{ fields, requestId: 'rq-site-0001', action: 'add_site' }, { fields, requestId: 'rq-site-0002' }]);
  assert.deepEqual(rs.map((r) => r.ok), [true, true]);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].items.map((x) => x.action), ['add_site', 'add']);
  mode = 'old'; posts.length = 0;
  await s.submitMany('area_reading', [{ fields, requestId: 'rq-site-0003', action: 'add_site' }, { fields, requestId: 'rq-site-0004' }]);
  assert.deepEqual(posts.map((b) => b.action), ['add_many', 'add_site', 'add']);
});

// 29 Nov 2026: a photo kept in the phone's outbox could fill its storage (the whole box is one stored value), and then
// nothing new could be kept. Like the CD Hub, an entry over 60,000 characters is not kept, and never claims to be.
test('outbox: a big photo with no answer is not kept and says it was not saved; a small entry is kept; a full store is not claimed as kept @regression', async () => {
  const local = memStore();
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    throw new TypeError('Load failed');
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  const big = await s.act('file_add', { kind: 'photo', mime: 'image/jpeg', data_base64: 'x'.repeat(70000) }, 'r-big-00001');
  assert.equal(big.ok, false);
  assert.equal(big.kept, false);
  assert.match(big.message, /too big to keep on this device, so it was not saved/);
  assert.equal(s.outbox.count(), 0);
  const small = await s.act('link_end', { id: 'lnk-1' }, 'r-small-0001');
  assert.equal(small.kept, true);
  assert.equal(s.outbox.count(), 1);
  // a phone whose storage is full: the entry cannot be written, so it is not claimed as kept
  const full = memStore(); full.setItem = () => { throw new Error('QuotaExceededError'); };
  const s2 = BLDSave.create({ fetch: f, localStorage: full, sessionStorage: null });
  s2.setScriptUrl(GOOD_URL); s2.setCode('ABC');
  const r = await s2.act('link_end', { id: 'lnk-2' }, 'r-full-00001');
  assert.equal(r.kept, false);
  assert.match(r.message, /not saved/);
});

// 29 Nov 2026 (after #864): the send on hide sent every kept entry under 23 h old, but the script remembers a request id
// for 6 h at most (Apps Script cache limit). An older entry that may already have saved was sent blind on every hide
// and could save twice. Entries 6 h old or more now wait for the normal send, which checks the records first.
test('outbox: the send on hide leaves an entry 6 h old or more for the checked normal send @regression', async () => {
  const local = memStore(), posts = [];
  const now = Date.now(), at = (h) => new Date(now - h * 3600000).toISOString();
  const body = (rid) => ({ v: 1, request_id: rid, table: 'area_reading', action: 'add', fields: { area_id: 'area-a', min_c: '12.0', max_c: '15.0' } });
  local.setItem('bld.outbox', JSON.stringify([
    { id: 'r-hide-new01', body: body('r-hide-new01'), at: at(1) },
    { id: 'r-hide-old01', body: body('r-hide-old01'), at: at(7), unsure: true },
  ]));
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) };
    posts.push({ keepalive: !!init.keepalive, rid: JSON.parse(init.body).request_id });
    throw new TypeError('Load failed');
  };
  const ev = () => { const h = {}; return { addEventListener: (n, fn) => { (h[n] = h[n] || []).push(fn); }, fire: (n) => (h[n] || []).forEach((fn) => fn()) }; };
  const doc = Object.assign(ev(), { hidden: false }), win = ev();
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, document: doc, window: win });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  posts.length = 0;
  doc.hidden = true; doc.fire('visibilitychange');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(posts.filter((p) => p.keepalive).map((p) => p.rid), ['r-hide-new01']);
  assert.equal(s.outbox.count(), 2, 'both stay kept');
});

// The owner 1 Dec 2026 (answer A): rooms, thermometers and tags are also kept on the phone, tied to the staff code.
test('lists kept on the phone: only rooms, thermometers and tags; never the code, name or role; another code, sign out or a refusal forgets them', async () => {
  const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const srv = scriptFake({ reads: {
    area: { ok: true, result: { table: 'area', fields: ['id'], rows: [{ id: 'area-1' }], count: 1, role: 'STAFF', name: 'Sam Staff' } },
    subject: { ok: true, result: { table: 'subject', fields: ['id'], rows: [{ id: 'dog-1' }], count: 1 } }
  } });
  const mkPhone = () => BLDSave.create({ fetch: srv.f, localStorage: ls, sessionStorage: null, scriptUrl: GOOD_URL });
  let s = mkPhone(); await s.checkStatus(); s.setCode('SECRETCODE1');
  await s.read('area'); await s.read('subject');
  const kept = store['bld.lists.v1.area'] || '';
  assert.match(kept, /area-1/);
  assert.doesNotMatch(kept, /SECRETCODE1|Sam Staff|STAFF/);
  assert.equal(store['bld.lists.v1.subject'], undefined);   // dogs are never kept on the phone
  // the page opened again with the same code: the kept copy answers at once, and a fresh read still goes out
  s = mkPhone(); await s.checkStatus(); s.setCode('SECRETCODE1');
  const before = srv.posts().filter((b) => b.table === 'area').length;
  const r = await s.read('area');
  assert.equal(r.fromPhone, true);
  assert.deepEqual(r.rows, [{ id: 'area-1' }]);
  await new Promise((res) => setTimeout(res, 10));
  assert.equal(srv.posts().filter((b) => b.table === 'area').length, before + 1);
  // another staff code on the same phone does not get the copy
  s = mkPhone(); await s.checkStatus(); s.setCode('OTHERCODE2');
  assert.notEqual((await s.read('area')).fromPhone, true);
  // a refused read forgets it
  srv.st.reads.area = { ok: false, code: 'NOT_ALLOWED', message: 'no' };
  s = mkPhone(); await s.checkStatus(); s.setCode('OTHERCODE2');
  await s.read('area'); await new Promise((res) => setTimeout(res, 10));
  assert.equal(store['bld.lists.v1.area'], undefined);
  // sign out forgets it
  srv.st.reads.area = { ok: true, result: { table: 'area', fields: ['id'], rows: [{ id: 'area-1' }], count: 1 } };
  await s.read('area', null, { fresh: true });
  assert.match(store['bld.lists.v1.area'] || '', /area-1/);
  s.clearCode();
  assert.equal(store['bld.lists.v1.area'], undefined);
});

// 1 Dec 2026: a live job save came back UNEXPECTED ("may or may not have saved") and was listed as Not saved. It is now
// kept, never sent again blindly: before the next try it is looked up in the records. Found = saved, nothing more sent.
test('outbox: a save answered UNEXPECTED is kept, not refused, and is looked up in the records before any resend @regression', async () => {
  const run = async (readRows) => {
    const local = memStore(), posts = [];
    let first = true;
    const f = async (url, init = {}) => {
      if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
      const b = JSON.parse(init.body); posts.push(b);
      if (b.action === 'read') return { json: async () => ({ ok: true, result: { rows: readRows, truncated: false } }) };
      if (first) { first = false; return { json: async () => ({ ok: false, code: 'UNEXPECTED', message: 'Something went wrong. It may or may not have saved.' }) }; }
      return { json: async () => ({ ok: true, result: { status: 'saved', id: 'rdg-new' } }) };
    };
    const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
    s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }], thermometer: [{ id: 'thm-1' }] }); s.setCode('ABC');
    const r = await s.submit('area_reading', { area_id: 'area-t1', thermometer_id: 'thm-1', period_start: '2026-12-01T00:00:00+00:00', min_c: '12.0', max_c: '18.0' }, { requestId: 'rq-unexp-0001' });
    assert.equal(r.ok, false);
    assert.equal(r.kept, true, 'kept on the phone, not refused');
    assert.deepEqual(s.outbox.refused(), [], 'never listed as Not saved');
    assert.equal(s.outbox.count(), 1);
    posts.length = 0;
    await s.outbox.flush();
    return { posts, kept: s.outbox.count() };
  };
  // the first try did save: found in the records, nothing is sent again
  let r = await run([{ id: 'rdg-1', area_id: 'area-t1', thermometer_id: 'thm-1', period_start: '2026-12-01 00:00', min_c: '12.0', max_c: '18.0' }]);
  assert.ok(r.posts.length >= 1 && r.posts.every((b) => b.action === 'read'), 'only reads');
  assert.equal(r.kept, 0);
  // it did not save: sent once, with the same request id
  r = await run([]);
  const adds = r.posts.filter((b) => b.action === 'add');
  assert.equal(adds.length, 1);
  assert.equal(adds[0].request_id, 'rq-unexp-0001');
  assert.equal(r.kept, 0);
});

test('outbox: a kept job entry that turns out to be saved already tells whoever waits for it which row it is: looked up, or named in the answer @regression', async () => {
  const at = new Date(Date.now() - 7 * 3600000).toISOString();
  const entry = (rid, when, over) => Object.assign({ id: rid, at: when, body: { action: 'add', table: 'check_log', request_id: rid, fields: { check_type_id: 'cty-1', subject_id: 'sub-a', happened_at: at } } }, over);
  const run = async (kept, answer) => {
    const local = memStore(); local.setItem('bld.outbox', JSON.stringify([kept]));
    const f = async (url, init = {}) => {
      if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }], proposed: [] }) };
      return { json: async () => answer(JSON.parse(init.body)) };
    };
    const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
    s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setCode('ABC');
    const told = []; s.outbox.onDelivered((item, j) => told.push([item.id, (j.result.ids || [])[0] || j.result.was || '']));
    await s.outbox.flush({ old: true });
    return { told, kept: s.outbox.count() };
  };
  const row = { id: 'log-own', check_type_id: 'cty-1', subject_id: 'sub-a', area_id: '', happened_at: at };
  assert.deepEqual(await run(entry('rq-old-00001', at), (b) => ({ ok: true, result: { rows: b.filter && b.action === 'read' ? [Object.assign({}, row, { id: 'log-other', happened_at: new Date(Date.parse(at) - 3600000).toISOString() }), row] : [] } })), { told: [['rq-old-00001', 'log-own']], kept: 0 });
  const now = new Date().toISOString();
  assert.deepEqual(await run(entry('rq-new-00001', now, { unsure: true }), () => ({ ok: false, code: 'DUPLICATE', message: 'x', duplicate_of: 'log-was' })), { told: [['rq-new-00001', 'log-was']], kept: 0 });
});

test('kept-check: an entry the script answered UNEXPECTED is checked first at any age @regression', () => {
  const K = require('../../cdhub/staff/lib/kept-check.js');
  const now = Date.parse('2026-12-01T10:00:00Z');
  const item = (checkFirst) => ({ at: '2026-12-01T09:59:00Z', checkFirst, body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-a' } } });
  assert.equal(K.needsCheck(item(false), now), false);   // one minute old: the script still knows its request id
  assert.equal(K.needsCheck(item(true), now), true);
});

// GUARD (1 Dec 2026, with #999): when the script cannot check a Google sign-in (GOOGLE_UNREACHABLE) the staff page keeps
// the save and sends it again with the same request id. It never asks for a code, never says "sign in again", and never
// lists it as Not saved. This already held when written; the test keeps it that way.
test('outbox: a save answered GOOGLE_UNREACHABLE is kept and sent again with the same request id, never asking for a code (guard)', async () => {
  const local = memStore(), posts = [];
  let first = true;
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body); posts.push(b);
    if (first) { first = false; return { json: async () => ({ ok: false, code: 'GOOGLE_UNREACHABLE', message: 'Your Google sign-in could not be checked just now. Nothing was saved. It is kept and sent again.' }) }; }
    return { json: async () => ({ ok: true, result: { status: 'saved', id: 'rdg-new' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-t1' }], thermometer: [{ id: 'thm-1' }] }); s.setCode('ABC');
  const r = await s.submit('area_reading', { area_id: 'area-t1', thermometer_id: 'thm-1', period_start: '2026-12-01T00:00:00+00:00', min_c: '12.0', max_c: '18.0' }, { requestId: 'rq-gunreach-01' });
  assert.equal(r.ok, false);
  assert.equal(r.kept, true, 'kept on the phone');
  assert.ok(!r.signIn, 'not "sign in again"');
  assert.deepEqual(s.outbox.refused(), [], 'never listed as Not saved');
  assert.equal(s.outbox.needsSignIn(), false, 'no code or sign-in is asked for');
  await s.outbox.flush();
  const adds = posts.filter((b) => b.action === 'add');
  assert.deepEqual(adds.map((b) => b.request_id), ['rq-gunreach-01', 'rq-gunreach-01']);
  assert.equal(s.outbox.count(), 0);
});

// 2 Dec 2026 (staff-codes audit): a tap while saving was off (still checking, script not reached, saving or the list
// switched off) was answered "off" and not kept, though the same answer from the script is kept and sent again.
test('a tap while saving is off is kept on the phone and sent by itself once saving is on @regression', async () => {
  const local = memStore();
  const off = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: false, tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'direct' }], proposed: [] }) };
    return { json: async () => ({ ok: false, code: 'SAVE_OFF', message: 'Saving is switched off.' }) };
  };
  const a = BLDSave.create({ fetch: off, localStorage: local, sessionStorage: null });
  a.setScriptUrl(GOOD_URL); a.setCode('ABC');
  await a.checkStatus(); a.setLookups({ area: [{ id: 'area-t1' }] });
  assert.equal(a.banner('area_reading').canSave, false);
  const r = await a.submit('area_reading', { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' }, { requestId: 'r-off-00001' });
  assert.equal(r.code, 'SAVE_OFF');
  assert.equal(r.kept, true, JSON.stringify(r));
  assert.equal(a.outbox.count(), 1);
  // saving is on again: the kept tap goes by itself, with its own request id
  const posts = [];
  const on = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'direct' }], proposed: [] }) };
    posts.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: { status: 'saved', id: 'rdg-1' } }) };
  };
  const b = BLDSave.create({ fetch: on, localStorage: local, sessionStorage: null });
  b.setScriptUrl(GOOD_URL); b.setCode('ABC');
  assert.equal(await b.outbox.flush(), 0);
  assert.deepEqual(posts.map((p) => p.request_id), ['r-off-00001']);
});
test('a tap on a list that is only a proposal, or with no save address, is still not kept', async () => {
  const local = memStore();
  const srv = fakeServer();
  const a = BLDSave.create({ fetch: srv.f, localStorage: local, sessionStorage: null });
  const none = await a.submit('area_reading', { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' });
  assert.equal(none.code, 'SAVE_OFF'); assert.ok(!none.kept);
  a.setScriptUrl(GOOD_URL); a.setCode('ABC');
  await a.checkStatus();
  const prop = await a.submit('occupancy_check', {});
  assert.equal(prop.code, 'SAVE_OFF'); assert.ok(!prop.kept);
  assert.equal(a.outbox.count(), 0);
});

// 3 Dec 2026 (the owner via the overseer; live: an entry kept resending into a busy save script, taking its lock each
// time): after 3 "busy" answers in a row an entry is not sent by itself again until Send now. The stop is kept on the
// phone, so a new page (reload, another tab) does not start again; the entry stays kept and Send now still delivers it.
test('outbox: after 3 busy answers in a row it stops sending by itself, also after a reload, until Send now @regression', async () => {
  const local = memStore();
  let reply = { ok: false, code: 'BUSY', message: 'Someone else is saving right now.' };
  const posts = [];
  const f = async (url, init = {}) => { if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) }; posts.push(JSON.parse(init.body).request_id); return { json: async () => reply }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  await s.act('link_end', { id: 'r1' }, 'r-busy-00001');
  assert.equal(s.outbox.count(), 1);
  for (let i = 0; i < 3; i++) await s.outbox.flush({ auto: true });
  assert.equal(s.outbox.stopped(), 'busy');
  const n = posts.length;
  assert.equal(await s.outbox.flush({ auto: true }), 1, 'kept');
  assert.equal(posts.length, n, 'nothing sent by itself once stopped');
  const again = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });   // a reload
  again.setScriptUrl(GOOD_URL); again.setCode('ABC');
  assert.equal(again.outbox.stopped(), 'busy');
  assert.equal(await again.outbox.flush({ auto: true }), 1);
  assert.equal(posts.length, n, 'still nothing after a reload');
  reply = { ok: true, result: { id: 'x' } };
  assert.equal(await again.outbox.flush(), 0, 'Send now delivers it');
  assert.equal(again.outbox.stopped(), '');
});

test('outbox: a busy answer followed by another answer starts the count again', async () => {
  const local = memStore();
  let reply = { ok: false, code: 'SAVE_OFF' };
  const f = async (url, init = {}) => { if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, saveEnabled: true, tables: [], proposed: [] }) }; return { json: async () => reply }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null, busyPauseMs: 0 });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  await s.act('link_end', { id: 'r1' }, 'r-busy-00002');
  await new Promise((r) => setTimeout(r, 5));
  for (const code of ['BUSY', 'BUSY', 'SAVE_OFF', 'BUSY', 'BUSY']) { reply = { ok: false, code }; await s.outbox.flush({ auto: true }); }
  assert.equal(s.outbox.stopped(), '', 'busy, busy, off, busy, busy is not 3 in a row');
  reply = { ok: false, code: 'BUSY' }; await s.outbox.flush({ auto: true });
  assert.equal(s.outbox.stopped(), 'busy', 'the third in a row stops it');
});

test('outbox: OK, Remove and a full refused list keep entries aside on the phone, never sent; Undo puts them back', async () => {
  const local = memStore(), at = new Date(Date.now() - 24 * 3600000).toISOString();
  const rf = Array.from({ length: 50 }, (_, i) => ({ id: 'r-rf-' + i, at, table: 't', action: 'add', fields: { n: i }, code: 'INVALID', message: 'm' }));
  local.setItem('bld.outbox.refused', JSON.stringify(rf));
  local.setItem('bld.outbox', JSON.stringify([
    { id: 'r-old-00001', at, body: { v: 1, request_id: 'r-old-00001', action: 'link_end', fields: { id: 'a' } } },
    { id: 'r-new-00002', at: new Date().toISOString(), body: { v: 1, request_id: 'r-new-00002', action: 'link_end', fields: { id: 'b' } } }
  ]));
  const posts = [];
  const f = async (url, init = {}) => { const b = JSON.parse(init.body); posts.push(b.request_id); return { json: async () => (b.request_id === 'r-new-00002' ? { ok: false, code: 'INVALID', message: 'no' } : { ok: true, result: {} }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); s.setCode('ABC');
  await s.outbox.flush();                                  // the new one is refused: the list is full, so the oldest goes aside
  assert.equal(s.outbox.refused().length, 50);
  s.outbox.dismissRefused('r-rf-3');                       // OK on one refused entry
  s.outbox.remove('r-old-00001');                          // Remove on an old entry
  const aside = JSON.parse(local.getItem('bld.outbox.aside'));
  assert.deepEqual(aside.map((x) => x.id), ['r-rf-0', 'r-rf-3', 'r-old-00001']);
  assert.ok(aside.every((x) => x.asideAt && x.asideFrom));
  assert.deepEqual(s.outbox.aside().map((x) => x.id), ['r-rf-0', 'r-rf-3', 'r-old-00001']);
  await s.outbox.flush({ old: true });
  assert.ok(!posts.includes('r-old-00001'), 'nothing kept aside is sent');
  s.outbox.undoAside();
  assert.deepEqual(s.outbox.items().map((x) => x.id), ['r-old-00001']);
  assert.ok(s.outbox.refused().some((x) => x.id === 'r-rf-3') && s.outbox.refused().some((x) => x.id === 'r-rf-0'));
  assert.equal(s.outbox.aside().length, 0);
});

test('outbox: a removed reading leaves the line and Undo once the same reading is saved again, and stays kept @regression', async () => {
  const local = memStore(), at = new Date().toISOString(), ps = '2026-12-16T12:00:00+00:00';
  local.setItem('bld.outbox.aside', JSON.stringify([
    { id: 'r-h5-00001', at, asideAt: at, asideFrom: 'box', body: { v: 1, request_id: 'r-h5-00001', table: 'area_reading', action: 'add', fields: { area_id: 'area-h5', thermometer_id: 'th-1', min_c: '15', max_c: '16', period_start: ps } } },
    { id: 'r-h6-00002', at, asideAt: at, asideFrom: 'box', body: { v: 1, request_id: 'r-h6-00002', table: 'area_reading', action: 'add', fields: { area_id: 'area-h6', min_c: '15', max_c: '16', period_start: ps } } }
  ]));
  const posts = [];
  const f = async (url, init = {}) => { if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: true, tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'direct' }], proposed: [] }) }; posts.push(JSON.parse(init.body).request_id); return { json: async () => ({ ok: true, result: { status: 'saved', id: 'x' } }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-h5' }, { id: 'area-h6' }] }); s.setCode('ABC');
  const r = await s.submit('area_reading', { area_id: 'area-h5', thermometer_id: 'th-1', min_c: '15.5', max_c: '16.5', period_start: ps });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(s.outbox.aside().map((x) => x.id), ['r-h6-00002'], 'the H5 copy is covered; H6 is not resent yet');
  assert.equal(JSON.parse(local.getItem('bld.outbox.aside')).length, 2, 'nothing kept aside is dropped');
  s.outbox.undoAside();
  assert.deepEqual(s.outbox.items().map((x) => x.id), ['r-h6-00002'], 'Undo never puts back a reading already saved again');
  assert.ok(!posts.includes('r-h5-00001'));
});

test('outbox: a queued resend covers nothing; a saved one with a thermometer covers a removed copy that named none @regression', async () => {
  const local = memStore(), at = new Date().toISOString(), ps = '2026-12-16T00:00:00+00:00';
  local.setItem('bld.outbox.aside', JSON.stringify([{ id: 'r-h6-00003', at, asideAt: at, asideFrom: 'refused', table: 'area_reading', action: 'add', fields: { area_id: 'area-h6', min_c: '15', max_c: '16', period_start: ps } }]));
  let status = 'queued';
  const f = async (url, init = {}) => { if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: true, tables: [{ key: 'area_reading', file: 'BLD-area_reading.csv', on: true, mode: 'direct' }], proposed: [] }) }; return { json: async () => ({ ok: true, result: { status, id: 'x' } }) }; };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setLookups({ area: [{ id: 'area-h6' }] }); s.setCode('ABC');
  const fields = { area_id: 'area-h6', thermometer_id: 'th-2', min_c: '15.5', max_c: '16.5', period_start: ps };
  await s.submit('area_reading', fields);
  assert.equal(s.outbox.aside().length, 1, 'queued for approval: not in the records yet');
  status = 'saved';
  await s.submit('area_reading', fields);
  assert.equal(s.outbox.aside().length, 0);
});


test('outbox on the staff page: Send on a kept job looks for the same minute and result first, so a Send whose answer was lost is not a second job; a dose goes under its own number; without a look-up a job stays kept and says so @regression', async () => {
  for (const table of ['check_log', 'dispense']) {
    const p = await keptPhone(table, 420, { rows: [], net: {} }), row = () => p.s.outbox.items()[0];
    p.rows.push(Object.assign({ id: 'x1', taken_at: new Date().toISOString() }, p.fields, { outcome: table === 'dispense' ? 'given' : 'concern' }));
    await p.s.outbox.flush({ old: true });
    assert.deepEqual([p.posts.length, row().onFile, row().tried], [0, true, false], table);
    p.net.noRead = table === 'check_log'; p.net.lose = true;
    await p.s.outbox.sendAnyway('r-kept-0001');
    assert.deepEqual([p.posts.length, row().onFile, row().tried], [table === 'check_log' ? 0 : 1, true, true], table + ' no look-up or no answer');
    p.net.noRead = false;
    if (table === 'check_log') { await p.s.outbox.sendAnyway('r-kept-0001'); assert.deepEqual([p.posts.length, row().tried], [1, true], 'the answer is lost'); }
    await p.s.outbox.sendAnyway('r-kept-0001');
    assert.deepEqual([p.posts, p.s.outbox.count()], [table === 'check_log' ? ['r-kept-0001'] : ['r-kept-0001', 'r-kept-0001'], 0], table + ' settled');
  }
});
test('outbox on the staff page: two appliances, or two medicines, the same minute: the waiting one is sent although the other is on file, after 7 hours and after an unclear answer @regression', async () => {
  const unclear = { ok: false, code: 'UNEXPECTED', message: 'Pretend' };
  for (const [k, a, b] of [['item_id', 'itm-a', 'itm-b'], ['item', 'Pretend one', 'Pretend two']]) for (const answer of [null, unclear]) for (const same of [false, true]) {
    const p = await keptPhone('check_log', answer ? 60 : 420, { rows: [], undo: false, answer, more: { [k]: b } });
    p.rows.push(Object.assign({ id: 'x1', taken_at: new Date().toISOString() }, p.fields, { [k]: same ? b : a }));
    await p.s.outbox.flush({ old: true }); if (answer) await p.s.outbox.flush({ old: true });
    assert.deepEqual(p.state(), [(answer ? 1 : 0) + (same ? 0 : 1), 0, 0, 0], [k, !!answer, same].join(' '));
  }
});
test('outbox on the staff page: a job saved with a lost answer and changed since is settled, one taken off since waits for the person; Send past what this code may read still sends, once, with its own number @regression', async () => {
  for (const age of [420, 1300]) for (const [last, kept] of [[{ outcome: 'void' }, true], [{ item: 'Pretend' }, false], [{ happened_at: new Date(Date.now() - (age + 120) * 60000).toISOString() }, false]]) {
    const p = await keptPhone('check_log', age, { rows: [], undo: false });
    p.rows.push(Object.assign({ id: 'x1', taken_at: new Date(Date.now() - 3600000).toISOString() }, p.fields), Object.assign({ id: 'x2', corrects_id: 'x1', taken_at: new Date().toISOString() }, p.fields, last));
    await p.s.outbox.flush({ auto: true }); await p.s.outbox.flush({ old: true });
    assert.deepEqual([p.state(), !!(p.s.outbox.items()[0] || {}).removed], [kept ? [0, 1, 1, 0] : [0, 0, 0, 0], kept], age + ' ' + JSON.stringify(last));
  }
  for (const [table, age, more, undo] of [['area_reading', 1800, {}, false], ['dispense', 420, { given_on: new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10) }, true]]) {
    const p = await keptPhone(table, age, { rows: [], undo, more });
    await p.s.outbox.flush({ auto: true }); await p.s.outbox.flush();
    assert.deepEqual(p.state(), [0, 1, 0, 0], table + ' never by itself');
    await p.s.outbox.flush({ old: true });
    assert.deepEqual([p.posts, p.s.outbox.count()], [['r-kept-0001'], 0], table + ' on Send');
  }
});
const { READS, readAs } = require('../../tests/support/read-shapes.js');
test('the pretend read of the page tests answers as the script itself does for each role: the same columns, days and words for the days @regression', () => {
  const { standardEnv } = require('./harness'), fx = require('./fixtures'), now = Date.UTC(2026, 11, 1, 10);
  Object.keys(READS).forEach((role) => Object.keys(READS[role]).forEach((table) => {
    const e = standardEnv({ nowMs: now, props: { READ_ENABLED: 'true' } }), spec = e.ctx.TABLES[table], head = Array.from(new Set(['id', 'tenant_id'].concat(Array.from(spec.columns), Array.from(spec.moreColumns || []), READS[role][table].columns).filter(Boolean)));
    const at = (d) => new Date(now - d * 86400000).toISOString(), rows = [0.5, 5, 20, 500].map((d, i) => Object.assign(Object.fromEntries(head.map((c) => [c, ''])), { id: 'x' + i, tenant_id: fx.TENANT, area_id: 'area-t1', subject_id: 'sub-test-a', taken_at: at(d), happened_at: at(d), period_start: at(d), given_on: at(d).slice(0, 10), outcome: 'ok', min_c: '19', max_c: '21', product: 'Pretend' }));
    const old = e.drive.findIndex((f) => f.title === spec.file); if (old >= 0) e.drive.splice(old, 1);
    e.addFile(spec.file, [head.join(',')].concat(rows.map((r) => head.map((c) => r[c]).join(','))).join('\r\n') + '\r\n');
    const v = e.file('BLD-field_visibility.csv')[0], aud = role === 'OWNER' ? 'aud-admin' : 'aud-staff', days = READS[role][table].days;
    v.content = fx.VIS_HEADER + '\r\n' + READS[role][table].columns.concat('*').map((c, i) => `fv-${i},${fx.TENANT},${table},${c},${aud},yes,${c === '*' && days ? 'rows_days<=' + days : ''},,t,2026-11-12,t`).join('\r\n') + '\r\n';
    const real = JSON.parse(JSON.stringify(e.ctx.sinkRead_({ v: 1, action: 'read', code: role === 'OWNER' ? e.codes.owner : e.codes.staff, table }))), mine = readAs(role, table, rows, null, now).result;
    assert.deepEqual([real.fields.slice().sort(), real.scope, real.truncated, real.count], [mine.fields.slice().sort(), mine.scope, mine.truncated, mine.count], role + ' ' + table);
    assert.deepEqual(real.rows.map((r) => r.id || r.period_start), mine.rows.map((r) => r.id || r.period_start), role + ' ' + table);
  }));
});

const LOOK_NOW = Date.parse('2026-12-01T18:00:00Z');
const look = (role, table, fields, rows, more = {}) => require('../../cdhub/staff/lib/kept-check.js').check(Object.assign({ id: 'r-kept-0001', at: '2026-12-01T07:00:00Z', body: { table, action: more.action || 'add', fields } }, more.item),
  async (t, q) => { const r = readAs(role, t, rows, q, LOOK_NOW); if (more.answer) more.answer(r.result, q); return Object.assign({ ok: r.ok }, r.result); }, '2026-12-01', more.old ? undefined : Object.assign(more.hit || {}, { asks: true }), LOOK_NOW);
const FEED = { check_type_id: 'feed', subject_id: 'sub-a', outcome: 'ok', happened_at: '2026-12-01T07:00:00Z' }, UNDONE = { item: { undone: true, checkFirst: true } };
const logRow = (o) => Object.assign({ id: 'c1', taken_at: '2026-12-01T17:00:05Z' }, FEED, o);

['OWNER', 'STAFF'].forEach((role) => {
  test('kept-check with what the script gives the ' + role.toLowerCase() + ': jobs. The same entry is found; a waiting morning feed is sent although the evening one is on file; after Undo the person decides @regression', async () => {
    const job = (rows, more, f) => look(role, 'check_log', f || FEED, rows, more), evening = logRow({ happened_at: '2026-12-01T17:00:00Z' });
    assert.equal(await job([logRow({})]), 'found');
    assert.equal(await job([logRow({ happened_at: '2026-12-01T08:00:30+01:00' })]), 'found', 'the same minute');
    assert.equal(await job([evening]), 'missing', 'not on file: it is sent');
    assert.equal(await job([evening], UNDONE), 'alike');
    assert.equal(await job([logRow({ happened_at: '' })]), 'alike', 'no time to compare');
    assert.equal(await job([logRow({ outcome: 'concern' })]), 'alike');
    assert.equal(await job([logRow({ note: 'Pretend' })]), 'alike');
    assert.equal(await job([logRow({ subject_id: 'sub-b' })], UNDONE), 'missing');
    assert.equal(await job([logRow({}), logRow({ id: 'c2', corrects_id: 'c1', outcome: 'void' })], UNDONE), 'alike', 'saved, then taken off: a person decides');
    assert.equal(await job([logRow({}), logRow({ id: 'c2', corrects_id: 'c1', outcome: 'concern' })], UNDONE), 'found', 'saved, then corrected: the correction stands');
    const am = Object.assign({}, FEED, { time_given: 'part:am' });
    assert.equal(await job([logRow({ happened_at: '2026-12-01T17:00:00Z', time_given: 'part:pm' })], UNDONE, am), 'missing', 'another part of the day is another record');
    assert.equal(await job([logRow({ happened_at: '2026-12-01T17:00:00Z', time_given: 'part:am' })], UNDONE, am), 'alike');
    const now = { check_type_id: 'feed', subject_id: 'sub-a', outcome: 'ok' }, taken = (t) => [logRow({ happened_at: '', taken_at: t })];
    assert.equal(await job(taken('2026-12-01T07:01:00Z'), {}, now), 'found', 'pressed now: saved within minutes of the press');
    assert.equal(await job(taken('2026-12-01T06:40:00Z'), {}, now), 'missing', 'on file before the press');
    assert.equal(await job(taken('2026-12-01T07:15:00Z'), {}, now), 'alike', 'cannot tell');
    assert.equal(await job(taken('2026-12-01T10:00:00Z'), {}, now), 'alike', 'pressed without signal, saved hours later: it may be this one');
    assert.equal(await job([logRow({ happened_at: '2026-12-01T10:00:00Z', taken_at: '2026-12-01T10:00:00Z' })], {}, now), 'alike', 'the script gives it the time it was saved');
    assert.equal(await job([logRow({ amount: '5' })], {}, Object.assign({}, FEED, { amount: '6' })), 'alike', 'another amount');
    for (const [k, a, b] of [['item_id', 'itm-a', 'itm-b'], ['item', 'Pretend one', 'Pretend two'], ['litter_id', 'lit-a', 'lit-b'], ['note_for_id', 'clg-a', 'clg-b']]) {
      const mine = Object.assign({}, FEED, { [k]: b });
      for (const more of [{}, UNDONE, { item: { checkFirst: true, unsure: true } }]) {
        assert.equal(await job([logRow({ [k]: a })], more, mine), 'missing', k + ': another one, the same minute');
        assert.equal(await job([logRow({})], more, mine), 'missing', k + ': none named on file');
        assert.equal(await job([logRow({ [k]: a }), logRow({ id: 'c2', [k]: b })], more, mine), 'found', k + ': the same one');
      }
      assert.equal(await job([], { answer: (r) => { r.fields = r.fields.filter((c) => c !== k); } }, mine), 'unknown', k + ' is not given');
    }
    const site = { check_type_id: 'feed', outcome: 'ok', dog_ids: 'sub-a|sub-b', happened_at: FEED.happened_at }, act = (a, u) => Object.assign({ action: a }, u ? UNDONE : {});
    assert.equal(await job([logRow({}), logRow({ id: 'c2', subject_id: 'sub-b' })], act('add_site'), site), 'found');
    assert.equal(await job([logRow({})], act('add_site'), site), 'alike', 'one of the two only');
    assert.equal(await job([logRow({ subject_id: '', covered_ids: 'sub-a|sub-b' })], act('add_session'), site), 'found');
    assert.equal(await job([logRow({ subject_id: '', covered_ids: 'sub-a|sub-b', happened_at: '2026-12-01T17:00:00Z' })], act('add_session'), site), 'missing');
    assert.equal(await job([logRow({ subject_id: '', covered_ids: 'sub-a|sub-b', happened_at: '2026-12-01T17:00:00Z' })], act('add_session', 1), site), 'alike');
    assert.equal(await job([], { answer: (r) => { r.fields = r.fields.filter((c) => c !== 'corrects_id'); } }), 'unknown', 'a column it needs is not given');
    assert.equal(await job([], { answer: (r) => { r.truncated = true; } }), 'unknown', 'cut short');
  });

  test('kept-check with what the script gives the ' + role.toLowerCase() + ': a dose is looked up only after Undo, and then never called saved or missing on a guess @regression', async () => {
    const K = require('../../cdhub/staff/lib/kept-check.js'), dose = { subject_id: 'sub-a', given_on: '2026-12-01', product: 'Pretend tablet', dose_volume: '1 tablet' }, d = (o) => Object.assign({ id: 'd1' }, dose, o), med = (rows, f) => look(role, 'dispense', f || dose, rows, UNDONE);
    const late = Date.parse('2026-12-05T00:00:00Z'), it = (o, f) => Object.assign({ at: '2026-12-01T07:00:00Z', body: { table: 'dispense', action: 'add', fields: Object.assign({}, dose, f) } }, o);
    assert.equal(K.needsCheck(it({ checkFirst: true, unsure: true }), late), false, 'no answer, or an unclear one: sent again with its own number, which the script knows');
    assert.equal(K.needsCheck(it(UNDONE.item), late), true);
    assert.equal(K.needsCheck(it(UNDONE.item, { course_id: 'mcr-1', planned_at: '2026-12-01T08:00' }), late), false, 'the script refuses a second one of a planned dose');
    assert.equal(await med([d({})]), 'alike'); assert.equal(await med([d({ dose_volume: '2 tablets', product: ' pretend  TABLET' })]), 'alike');
    assert.equal(await med([]), 'missing');
    assert.equal(await med([d({}), d({ id: 'd2', corrects_id: 'd1', end_reason: 'Entered in error' })]), 'alike', 'saved, then removed');
    assert.equal(await med([d({}), d({ id: 'd2', corrects_id: 'd1', product: 'Another' })]), 'alike', 'changed to another medicine');
    assert.equal(await med([d({ outcome: 'not_given' })]), 'missing', 'not given');
    const older = Object.assign({}, dose, { given_on: '2026-11-10' });
    assert.equal(await med([d({ given_on: '2026-11-10' })], older), role === 'OWNER' ? 'alike' : 'unknown', 'older than this role may read');
    assert.equal(await med([], older), role === 'OWNER' ? 'missing' : 'unknown');
  });

  test('kept-check with what the script gives the ' + role.toLowerCase() + ': a reading on file for the slot is found only when its numbers can be seen and are the same @regression', async () => {
    const temp = { area_id: 'area-1', min_c: '19', max_c: '21', period_start: '2026-12-01T00:00:00+00:00' }, t = (o) => Object.assign({ id: 't1', taken_at: '2026-12-01T07:00:10Z' }, temp, o), at = (h) => ({ item: { at: h } });
    assert.equal(await look(role, 'area_reading', temp, [t({ min_c: '19.0' })]), role === 'OWNER' ? 'found' : 'alike');
    assert.equal(await look(role, 'area_reading', temp, [t({ max_c: '25' })]), 'alike');
    assert.equal(await look(role, 'area_reading', temp, []), 'missing');
    assert.equal(await look(role, 'area_reading', temp, [], at('2026-11-29T07:00:00Z')), role === 'OWNER' ? 'missing' : 'unknown', 'staff see one day');
  });
});

['OWNER', 'STAFF'].forEach((role) => {
  test('kept-check with what the script gives the ' + role.toLowerCase() + ': a page that cannot ask the person is told "unknown", so an older page keeps the entry and never sends it @regression', async () => {
    const dose = { subject_id: 'sub-a', given_on: '2026-12-01', product: 'Pretend tablet' }, now = { check_type_id: 'feed', subject_id: 'sub-a', outcome: 'ok' };
    for (const [table, f, rows, more] of [['check_log', FEED, [logRow({ outcome: 'concern' })], {}], ['check_log', now, [logRow({ happened_at: '2026-12-01T10:00:00Z' })], {}], ['check_log', FEED, [logRow({}), logRow({ id: 'c2', corrects_id: 'c1', outcome: 'void' })], {}], ['dispense', dose, [Object.assign({ id: 'd1' }, dose)], UNDONE], ['area_reading', { area_id: 'area-1', min_c: '19', max_c: '21', period_start: '2026-12-01T00:00:00+00:00' }, [{ id: 't1', area_id: 'area-1', min_c: '19', max_c: '25', period_start: '2026-12-01T00:00:00+00:00', taken_at: '2026-12-01T07:00:10Z' }], {}]]) {
      assert.equal(await look(role, table, f, rows, more), 'alike', table);
      assert.equal(await look(role, table, f, rows, Object.assign({ old: true }, more)), 'unknown', table);
    }
    assert.equal(await look(role, 'check_log', FEED, [logRow({})], { old: true }), 'found');
    assert.equal(await look(role, 'check_log', FEED, [], { old: true }), 'missing');
  });

  test('kept-check with what the script gives the ' + role.toLowerCase() + ': an entry saved with a lost answer and changed or taken off since is never sent again by itself @regression', async () => {
    const own = Object.assign({}, FEED, { item: 'Pretend one', amount: '5' }), first = (o) => logRow(Object.assign({ item: 'Pretend one', amount: '5' }, o)), later = (o) => Object.assign(first({ id: 'c2', corrects_id: 'c1', taken_at: '2026-12-01T12:00:00Z' }), o);
    const nowJob = { check_type_id: 'feed', subject_id: 'sub-a', outcome: 'ok' }, nowRow = logRow({ happened_at: '2026-12-01T07:01:00Z', taken_at: '2026-12-01T07:01:00Z' });
    const ask = async (rows, f, more) => { const hit = {}; return [await look(role, 'check_log', f || own, rows, Object.assign({ hit }, more)), !!hit.removed]; };
    for (const more of [{}, UNDONE]) {
      assert.deepEqual(await ask([first(), later({ outcome: 'void' })], own, more), ['alike', true], '1 taken off');
      assert.deepEqual(await ask([nowRow, logRow({ id: 'c2', corrects_id: 'c1', outcome: 'void' })], nowJob, more), ['alike', true], '2 taken off, no time of its own');
      assert.deepEqual(await ask([first(), later({ note: 'Pretend' })], own, more), ['found', false], '3 the note');
      assert.deepEqual(await ask([first(), later({ happened_at: '2026-12-01T09:00:00Z' })], own, more), ['found', false], '4 the time');
      assert.deepEqual(await ask([first(), later({ subject_id: 'sub-b' })], own, more), ['found', false], '5 the animal');
      assert.deepEqual(await ask([first(), later({ happened_at: '2026-11-30T07:00:00Z' })], own, more), ['found', false], '6 the day');
      assert.deepEqual(await ask([first(), later({ item: 'Pretend two' })], own, more), ['found', false], 'the item');
      assert.deepEqual(await ask([first(), later({ note: 'Pretend' }), later({ id: 'c3', corrects_id: 'c2', outcome: 'void' })], own, more), ['alike', true], '7 corrected, then taken off');
      const evening = first({ happened_at: '2026-12-01T17:00:00Z', taken_at: '2026-12-01T17:00:00Z' });
      assert.deepEqual(await ask([evening, later({ outcome: 'void', happened_at: '2026-12-01T17:00:00Z' })], own, more), ['missing', false], '8 only the evening one was taken off');
      assert.deepEqual(await ask([first(), later({ outcome: 'void' }), first({ id: 'c4' })], own, more), ['found', false], 'taken off and saved again');
    }
    const dose = { subject_id: 'sub-a', given_on: '2026-12-01', product: 'Pretend tablet', dose_volume: '1 tablet' }, d = (o) => Object.assign({ id: 'd1' }, dose, o), med = async (rows) => { const hit = {}; return [await look(role, 'dispense', dose, rows, Object.assign({ hit }, UNDONE)), !!hit.removed]; };
    assert.deepEqual(await med([d({}), d({ id: 'd2', corrects_id: 'd1', end_reason: 'Entered in error' })]), ['alike', true], '9 the dose was removed');
    assert.deepEqual(await med([d({}), d({ id: 'd2', corrects_id: 'd1', product: 'Another' })]), ['alike', false], '10 the dose was changed');
    const temp = { area_id: 'area-1', min_c: '19', max_c: '21', period_start: '2026-12-01T00:00:00+00:00' }, t = (o) => Object.assign({ id: 't1', taken_at: '2026-12-01T07:00:10Z' }, temp, o);
    assert.equal(await look(role, 'area_reading', temp, [t({}), t({ id: 't2', corrects_id: 't1', max_c: '25' })]), role === 'OWNER' ? 'found' : 'alike', 'a reading changed since');
  });

  test('kept-check with what the script gives the ' + role.toLowerCase() + ': a waiting change is matched by the row it changes; a job over 31 days old is looked for on its own day; past what may be read it is unknown, and says so @regression', async () => {
    const fix = Object.assign({}, FEED, { corrects_id: 'c1', outcome: 'void' }), done = logRow({ id: 'c2', corrects_id: 'c1', outcome: 'void' });
    assert.equal(await look(role, 'check_log', fix, [logRow({}), done]), 'found');
    assert.equal(await look(role, 'check_log', fix, [logRow({})]), 'missing', 'the row to change is not the change');
    assert.equal(await look(role, 'check_log', fix, [logRow({}), logRow({ id: 'c2', corrects_id: 'c1', outcome: 'concern' })]), 'alike');
    const mine = Object.assign({}, FEED, { corrects_id: 'c1', outcome: 'recorded' }), other = (o) => [logRow({}), logRow(Object.assign({ id: 'c2' }, mine, o))];
    assert.equal(await look(role, 'check_log', mine, other({})), 'found', 'the very same change');
    for (const [k, a, b] of [['item', 'present', 'not here'], ['exceptions', 'sub-b:not_here', 'sub-c:not_here'], ['subject_id', 'sub-a', 'sub-b'], ['area_id', 'area-1', 'area-2'], ['item_id', 'itm-a', 'itm-b'], ['litter_id', 'lit-a', 'lit-b'], ['note_for_id', 'clg-a', 'clg-b'], ['time_given', 'part:1', 'part:2'], ['note', 'Pretend', ''], ['amount', '5', '6'], ['happened_at', '2026-12-01T07:00:00Z', '2026-12-01T09:00:00Z']]) {
      const m = Object.assign({}, mine, { [k]: a });
      assert.equal(await look(role, 'check_log', m, other({ [k]: b })), 'alike', k + ': another change of the same row');
      assert.equal(await look(role, 'check_log', m, other({ [k]: a })), 'found', k + ': the same change');
    }
    assert.equal(await look(role, 'check_log', Object.assign({}, mine, { happened_at: '2026-12-01T09:00:00Z' }), other({ subject_id: 'sub-b' })), 'alike', 'one moves the time, the other changed the animal');
    assert.equal(await look(role, 'check_log', Object.assign({}, mine, { exceptions: 'sub-b:not_here' }), other({ exceptions: 'sub-b:not_here' }), { answer: (r) => { r.rows.forEach((x) => delete x.exceptions); } }), 'alike', 'its column is not given');
    const round = { check_type_id: 'feed', outcome: 'recorded', happened_at: FEED.happened_at, dog_ids: 'sub-a|sub-b', exceptions: 'sub-b:not_here' }, done2 = (o) => logRow(Object.assign({ subject_id: '', outcome: 'recorded', covered_ids: 'sub-a', exceptions: 'sub-b:not_here' }, o)), act = { action: 'add_session' };
    assert.equal(await look(role, 'check_log', round, [done2({})], act), 'found', 'a round with one not here');
    assert.equal(await look(role, 'check_log', round, [done2({ exceptions: 'sub-b:not_here:Pretend' })], act), 'alike');
    assert.equal(await look(role, 'check_log', Object.assign({}, round, { dog_ids: 'sub-b' }), [done2({ covered_ids: '' })], act), 'found', 'nobody was there');
    const again = Object.assign({}, round, { corrects_id: 'c1' });
    for (const [m, first, a] of [[mine, logRow({}), {}], [again, done2({}), act]]) {
      const by = (id, on, o) => Object.assign({}, first, { id, corrects_id: on }, o), twin = (o) => Object.assign({}, first, m, { id: 'c2', covered_ids: first.covered_ids || '' }, o), voided = (id, on) => by(id, on, { outcome: 'void' });
      const ask = async (rows, f) => { const hit = {}; return [await look(role, 'check_log', f || m, [first].concat(rows), Object.assign({ hit }, a)), !!hit.removed]; }, off = Object.assign({}, m, { outcome: 'void' });
      assert.deepEqual(await ask([twin()]), ['found', false], 'the same change');
      assert.deepEqual(await ask([by('c2', 'c1', { note: 'Pretend' })]), ['alike', false], 'changed');
      assert.deepEqual(await ask([voided('c2', 'c1')]), ['alike', true], 'removed');
      assert.deepEqual(await ask([by('c2', 'c1', { note: 'Pretend' }), voided('c3', 'c2')]), ['alike', true], 'changed, then removed');
      assert.deepEqual(await ask([twin(), voided('c3', 'c2')]), ['alike', true], 'the same change, then removed');
      assert.deepEqual(await ask([voided('c2', 'c1')], off), ['found', true], 'taken off already');
      assert.deepEqual(await ask([by('c2', 'c1', { note: 'Pretend' }), voided('c3', 'c2')], off), ['found', true], 'changed, then taken off already');
      assert.deepEqual(await ask([by('c2', 'c1', { note: 'Pretend' })], off), ['alike', false], 'taking off a record changed since');
    }
    assert.equal(await look(role, 'check_log', again, [done2({}), done2({ id: 'c2', corrects_id: 'c1' })], act), 'found');
    assert.equal(await look(role, 'check_log', again, [done2({}), done2({ id: 'c2', corrects_id: 'c1', covered_ids: 'sub-c' })], act), 'alike');
    assert.equal(await look(role, 'check_log', again, [done2({})], act), 'missing');
    const old = { check_type_id: 'feed', subject_id: 'sub-a', outcome: 'ok', happened_at: '2026-10-02T07:00:00Z' }, at = { item: { at: '2026-10-02T07:00:00Z' } }, row = logRow(Object.assign({ taken_at: '2026-10-02T07:00:10Z' }, old));
    assert.equal(await look(role, 'check_log', old, [row], at), 'found');
    assert.equal(await look(role, 'check_log', old, [], at), 'missing');
    let reads = 0; const full = { answer: (r, q) => { reads += 1; r.truncated = q.from !== q.to; if (r.truncated) r.rows = []; } };
    assert.equal(await look(role, 'check_log', old, [row], Object.assign({}, at, full)), 'found', 'a full answer is read again a day at a time');
    assert.ok(reads < 100, String(reads));
    const hit = {}, far = { item: { at: '2025-09-01T07:00:00Z' }, hit };
    assert.deepEqual([await look(role, 'check_log', Object.assign({}, old, { happened_at: '2025-09-01T07:00:00Z' }), [], far), hit.far], ['unknown', true]);
  });
});

test('a waiting change of a record someone else changed since: Send makes it the one that stands, once, on the script itself, also after a lost answer @regression', async () => {
  const { standardEnv, req, save } = require('./harness'), fx = require('./fixtures'), now = Date.now();
  for (const [last, session] of [['concern', false], ['concern', true]]) for (const lose of [false, true]) {
    const env = standardEnv({ nowMs: now, props: { READ_ENABLED: 'true', TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } }), T = env.ctx.TABLES, owner = env.codes.owner, tag = last + session + lose;
    env.addFile('BLD-check_type.csv', fx.headerOnly(Array.from(T.check_type.columns))); env.addFile('BLD-check_log.csv', fx.headerOnly(Array.from(T.check_log.columns)));
    env.file('BLD-field_visibility.csv')[0].content = fx.VIS_HEADER + '\r\n' + READS.OWNER.check_log.columns.concat('*').map((c, i) => `fv-${i},${fx.TENANT},check_log,${c},aud-admin,yes,,,t,2020-01-01,t`).join('\r\n') + '\r\n';
    const job = save(env, req(env, { code: owner, table: 'check_type', fields: Object.assign({ type_key: session ? 'round_presence' : 'job_x', label: 'Job x', target: 'none', effective_from: '2020-01-01' }, session ? { site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' } : {}) }));
    assert.equal(job.ok, true, JSON.stringify(job));
    const act = session ? 'add_session' : 'add', at = new Date(now - 7 * 3600000).toISOString(), f = (o) => Object.assign({ check_type_id: job.result.id, outcome: 'ok', happened_at: at }, session ? { dog_ids: 'sub-test-b' } : {}, o);
    const put = (o) => save(env, req(env, { code: owner, table: 'check_log', action: act, fields: f(o) }));
    const c1 = put({}), c2 = put({ corrects_id: c1.result && c1.result.id, note: 'Pretend' }), c3 = put({ corrects_id: c2.result && c2.result.id, outcome: last });
    assert.deepEqual([c1.ok, c2.ok, c3.ok], [true, true, true], tag + JSON.stringify([c1, c2, c3]));
    const local = memStore(), mine = f({ corrects_id: c1.result.id, note: 'Mine' }), posts = []; let lost = lose;
    local.setItem('bld.outbox', JSON.stringify([{ id: 'r-kept-0001', at, body: { v: 1, request_id: 'r-kept-0001', table: 'check_log', action: act, fields: mine } }]));
    const s = BLDSave.create({ localStorage: local, sessionStorage: null, fetch: async (url, init = {}) => {
      if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', file: 'f', on: true, mode: 'direct' }], proposed: [] }) };
      const b = JSON.parse(init.body);
      if (b.action === 'read') { let r; try { r = { ok: true, result: JSON.parse(JSON.stringify(env.ctx.sinkRead_(b))) }; } catch (e) { r = env.ctx.errorBody_(e); } return { json: async () => r }; }
      posts.push(b.fields.corrects_id); const r = save(env, b); if (lost) { lost = false; env.cache = {}; throw new Error('Pretend'); } return { json: async () => r };
    } });
    s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setCode(owner);
    await s.outbox.flush({ old: true });
    assert.deepEqual([posts, s.outbox.items().map((x) => x.onFile)], [[], [true]], tag + ' waits');
    await s.outbox.sendAnyway('r-kept-0001'); if (lose) { assert.equal(s.outbox.count(), 1); await s.outbox.sendAnyway('r-kept-0001'); }
    assert.deepEqual([posts, s.outbox.count(), s.outbox.refused().length], [[c3.result.id], 0, 0], tag);
    const rows = Array.from(env.ctx.csvRecords_(env.text('BLD-check_log.csv')).records), gone = rows.map((r) => r.corrects_id);
    assert.deepEqual(rows.filter((r) => !gone.includes(r.id)).map((r) => r.note), ['Mine'], tag + ' stands alone');
    assert.equal(rows.filter((r) => r.note === 'Mine').length, 1, tag + ' once');
  }
});

const KEPT_KINDS = (when) => ({ check_log: { check_type_id: 'j1', subject_id: 'sub-a', outcome: 'ok', happened_at: when }, dispense: { subject_id: 'sub-a', given_on: when.slice(0, 10), product: 'Pretend tablet', dose_volume: '1 tablet' }, area_reading: { area_id: 'area-1', min_c: '19', max_c: '21', period_start: when.slice(0, 10) + 'T00:00:00+00:00' } });
async function keptPhone(table, ageMin, { rows = [], noRead, answer, undo = true, item, more, net = {} } = {}) {
  const at = new Date(Date.now() - ageMin * 60000).toISOString(), fields = Object.assign(KEPT_KINDS(at)[table], more), local = memStore(), posts = [];
  local.setItem('bld.outbox', JSON.stringify([Object.assign({ id: 'r-kept-0001', at, body: { v: 1, request_id: 'r-kept-0001', table, action: 'add', fields } }, item)]));
  const f = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') return { json: async () => ({ ok: true, version: '1.0.0', saveEnabled: true, readEnabled: true, tables: [{ key: table, file: 'f', on: true, mode: 'direct' }], proposed: [] }) };
    const b = JSON.parse(init.body);
    if (b.action === 'read') return { json: async () => (noRead || net.noRead ? { ok: false, code: 'NOT_ALLOWED', message: 'Pretend' } : readAs('STAFF', b.table, rows, b.filter)) };
    posts.push(b.request_id); if (net.lose) { net.lose = false; rows.push(Object.assign({ id: 'x9', taken_at: new Date().toISOString() }, b.fields)); throw new Error('Pretend'); } return { json: async () => (answer && posts.length === 1 ? answer : { ok: true, result: { status: 'saved', id: 'x' } }) };
  };
  const s = BLDSave.create({ fetch: f, localStorage: local, sessionStorage: null });
  s.setScriptUrl(GOOD_URL); await s.checkStatus(); s.setCode('ABC');
  if (undo) { s.outbox.remove('r-kept-0001'); s.outbox.undoAside(); }
  return { s, posts, fields, at, rows, net, state: () => [posts.length, s.outbox.count(), s.outbox.items().filter((x) => x.onFile).length, s.outbox.refused().length] };
}

test('outbox on the staff page: Remove, typed again, Undo and Send, 1 and 31 minutes, 5 and a half and 7 hours after the first press: nothing goes twice by itself, nothing is dropped, and the person can still send it @regression', async () => {
  for (const table of ['check_log', 'dispense', 'area_reading']) for (const age of [1, 31, 330, 420]) {
    const run = async (change, o) => { const p = await keptPhone(table, age, o); if (change) p.rows.push(Object.assign({ id: 'x1', taken_at: new Date().toISOString() }, p.fields, change)); await p.s.outbox.flush({ old: true }); await p.s.outbox.flush({ old: true }); return p; };
    const tag = table + ' ' + age + ' min';
    assert.deepEqual((await run({}, { rows: [] })).state(), table === 'check_log' ? [0, 0, 0, 0] : [0, 1, 1, 0], tag);
    const p = await run({ outcome: table === 'dispense' ? 'given' : 'concern', max_c: '25' }, { rows: [] });
    assert.deepEqual(p.state(), [0, 1, 1, 0], tag + ' changed');
    await p.s.outbox.sendAnyway('r-kept-0001');
    assert.deepEqual([p.posts, p.s.outbox.count()], [['r-kept-0001'], 0], tag + ' the person decides');
    assert.deepEqual((await run(null, { rows: [] })).state(), [1, 0, 0, 0], tag + ' not in the records');
    assert.deepEqual((await run(null, { rows: [], noRead: true })).state(), [0, 1, 0, 0], tag + ' cannot be read');
  }
});

test('outbox on the staff page: a lost or unclear answer. A dose goes again with its own number; a waiting morning feed goes although the evening one is on file; the same job on file is not sent again @regression', async () => {
  const unclear = { ok: false, code: 'UNEXPECTED', message: 'Pretend' };
  for (const [age, answer] of [[420, null], [60, unclear]]) {
    const go = async (table, row) => { const p = await keptPhone(table, age, { rows: [], undo: false, answer }); if (row) p.rows.push(Object.assign({ id: 'x1', taken_at: new Date().toISOString() }, p.fields, row(p))); await p.s.outbox.flush({ old: true }); if (answer) await p.s.outbox.flush({ old: true }); return p; };
    const n = answer ? 2 : 1, dose = await go('dispense', () => ({}));
    assert.deepEqual([dose.posts, dose.state().slice(1)], [Array(n).fill('r-kept-0001'), [0, 0, 0]], 'dose ' + age);
    const evening = await go('check_log', (p) => ({ happened_at: p.at.slice(0, 11) + (p.at.slice(11, 13) === '23' ? '12:00:00Z' : '23:30:00Z') }));
    assert.deepEqual(evening.state(), [n, 0, 0, 0], 'morning feed ' + age);
    const same = await go('check_log', () => ({}));
    assert.deepEqual(same.state(), [n - 1, 0, 0, 0], 'same job ' + age);
  }
});
