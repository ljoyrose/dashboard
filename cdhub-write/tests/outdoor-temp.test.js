'use strict';
/**
 * 17 Nov 2026 (the owner: "Clear all failures and ensure this is not repeated"): BLD-outdoor_temp had wx-0584 and wx-0585
 * twice. These tests run the real outdoor-temp/Code.gs against a fake Sheet and prove a new row always takes the
 * next number after the highest ever used, never one already used, and only one run writes at a time.
 * Invented location and tenant only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'outdoor-temp', 'Code.gs'), 'utf8');
const TODAY = '2026-11-17';
// A real date (not "now") is formatted in London time; "now" stays fixed at TODAY.
function londonFmt(d, f) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return f === 'H' ? String(Number(p.hour)) : p.year + '-' + p.month + '-' + p.day;
}
function nowFmt(d, tz, f) { return f === 'yyyy-MM-dd' ? TODAY : TODAY + 'T12:00Z'; }

function makeEnv(rows, opts = {}) {
  const props = Object.assign({ LAT: '50.12345', LON: '-3.12345', LOCATION: 'Test point', LOCATION_KEY: 'TEST', TENANT: 'ten-test', MET_CONTACT: 'example.test' }, opts.props || {});
  const sheet = rows.map((r) => r.slice());
  const triggers = (opts.triggers || []).map((h) => ({ h }));
  const log = [], fetches = [], sleeps = [];
  let locked = !!opts.lockHeld;
  const width = (r) => r.length;
  const range = (r, c, nr, nc) => ({
    setNumberFormat() { return this; },
    setValues(vals) { for (let i = 0; i < nr; i++) { while (sheet.length < r + i) sheet.push([]); const row = sheet[r - 1 + i]; for (let j = 0; j < nc; j++) row[c - 1 + j] = vals[i][j]; } return this; },
    getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((sheet[r - 1 + i] || [])[c - 1 + j] ?? ''); out.push(row); } return out; }
  });
  const sh = {
    getLastRow: () => sheet.length, getMaxRows: () => Math.max(sheet.length, 1000),
    insertRowsAfter() {}, setName() {}, setFrozenRows() {}, appendRow: (r) => sheet.push(r.slice()),
    getRange: range,
    getDataRange: () => range(1, 1, sheet.length, sheet.reduce((m, r) => Math.max(m, width(r)), 0)),
    sort(col) { const [h, ...rest] = sheet; rest.sort((a, b) => String(a[col - 1]).localeCompare(String(b[col - 1]))); sheet.length = 0; sheet.push(h, ...rest); }
  };
  const days = opts.days || [TODAY];
  const daily = {
    time: days, temperature_2m_min: days.map(() => 5), temperature_2m_max: days.map(() => 11),
    apparent_temperature_max: days.map(() => 9), cloud_cover_mean: days.map(() => 50), wind_speed_10m_max: days.map(() => 20),
    precipitation_sum: days.map(() => 1.2), weather_code: days.map(() => 3)
  };
  const ctx = {
    Logger: { log: (s) => log.push(String(s)) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sh, getSheets: () => [sh], setActiveSheet() {}, moveActiveSheet() {}, insertSheet: () => sh }) },
    UrlFetchApp: { fetch: (url, o) => {
      const met = /api\.met\.no/.test(url);
      fetches.push({ url, met, headers: (o && o.headers) || {} });
      const mine = fetches.filter((f) => f.met === met).length;
      const list = met ? (opts.met && opts.met.statuses) : opts.statuses;
      const one = met ? (opts.met && opts.met.status) : opts.status;
      const st = list ? list[Math.min(mine - 1, list.length - 1)] : one;
      if (st && st !== 200) return { getResponseCode: () => st, getContentText: () => '{"error":true}' };
      const body = met ? JSON.stringify((opts.met && opts.met.json) || { properties: { timeseries: [] } })
        : JSON.stringify({ daily, current: { temperature_2m: 7, time: TODAY + 'T12:00' } });
      return { getResponseCode: () => 200, getContentText: () => body };
    } },
    Utilities: { sleep: (ms) => sleeps.push(ms), formatDate: (d, tz, f) => (Math.abs(d - Date.now()) > 86400000 ? londonFmt(d, f) : nowFmt(d, tz, f)), parseCsv: () => [] },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (locked) return false; locked = true; return true; }, releaseLock: () => { locked = false; } }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((t) => ({ getHandlerFunction: () => t.h, _t: t })),
      deleteTrigger: (t) => { const i = triggers.indexOf(t._t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (h) => ({ timeBased: () => ({ everyHours: () => ({ create: () => triggers.push({ h }) }) }) })
    },
    MailApp: { sendEmail() {} }, DriveApp: {}
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, sheet, props, triggers, log, fetches, sleeps };
}

const H = ['id','tenant_id','location','location_key','on_date','reading_kind','min_temp','temp_unit_id','max_temp','realfeel_max_temp',
  'cloud_cover_pct','wind_kmh','rain_value','rain_unit_id','phrase','captured_at','unit_as_returned','source','note','current_temp','current_at','locked'];
const row = (id, date, kind = 'actual') => { const r = H.map(() => ''); r[0] = id; r[4] = date; r[5] = kind; return r; };
const ids = (env) => env.sheet.slice(1).map((r) => r[0]);

test('outdoor temp: a new day takes the next number after the highest id in the sheet, wherever that row sits', () => {
  // rows out of order (an old AccuWeather row with a high id dated earlier), as in the live sheet
  const env = makeEnv([H, row('wx-0584', '2026-11-08'), row('wx-0100', '2026-11-10'), row('wx-0583', '2026-11-16')]);
  env.ctx.run();
  assert.deepEqual(ids(env).sort(), ['wx-0100', 'wx-0583', 'wx-0584', 'wx-0585']);
  assert.equal(env.props.WX_LAST_ID, '585');
});

test('outdoor temp: a deleted top row never gives its number out again (the highest handed out is kept)', () => {
  const env = makeEnv([H, row('wx-0010', '2026-11-10')], { props: { WX_LAST_ID: '600' } });
  env.ctx.run();
  assert.deepEqual(ids(env), ['wx-0010', 'wx-0601']);
});

test('outdoor temp: every new day in one run gets its own number, all above the highest, none repeated', () => {
  const days = ['2026-11-16', TODAY, '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'];
  const env = makeEnv([H, row('wx-0585', '2026-11-15')], { days });
  env.ctx.run();
  const all = ids(env);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(all.slice(1), ['wx-0586', 'wx-0587', 'wx-0588', 'wx-0589', 'wx-0590', 'wx-0591', 'wx-0592', 'wx-0593']);
  // a second run updates the same days in place: no new rows, no new numbers
  env.ctx.run();
  assert.deepEqual(ids(env), all);
});

test('outdoor temp: an existing day keeps its id; a locked row is not touched', () => {
  const locked = row('wx-0005', TODAY, 'today'); locked[21] = 'Y'; locked[6] = '99';
  const env = makeEnv([H, locked]);
  env.ctx.run();
  assert.equal(env.sheet.length, 2);
  assert.equal(env.sheet[1][6], '99');
});

test('outdoor temp: while another run holds the lock, a run writes nothing', () => {
  const env = makeEnv([H, row('wx-0001', '2026-11-10')], { lockHeld: true });
  env.ctx.run();
  assert.equal(env.sheet.length, 2);
  assert.match(env.log.join('\n'), /Another run is writing/);
});

test('outdoor temp: the archive back-fill skips days already there and numbers after the highest (it used to restart at wx-0001)', () => {
  const env = makeEnv([H, row('wx-0700', '2026-11-15')], { days: ['2026-11-14', '2026-11-15', '2026-11-16'] });
  env.ctx.runBackfill();
  assert.deepEqual(ids(env), ['wx-0701', 'wx-0700', 'wx-0702']);
  assert.equal(env.sheet.filter((r) => r[4] === '2026-11-15').length, 1);
});

const om = (env) => env.fetches.filter((f) => !f.met);
const metCalls = (env) => env.fetches.filter((f) => f.met);
// MET Norway timeseries: the day after TODAY hourly to 12:00, then 6-hourly; the day after that 6-hourly only (London = UTC then).
const metJson = () => {
  const ts = [];
  const hour = (iso, temp, extra = {}) => ts.push({ time: iso, data: Object.assign({ instant: { details: { air_temperature: temp, cloud_area_fraction: 50, wind_speed: 5 } } }, extra) });
  hour('2026-11-17T23:00:00Z', 6.5, { next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 9 } } });   // today: used only when Open-Meteo fails
  for (let h = 0; h <= 12; h++) hour('2026-11-18T' + String(h).padStart(2, '0') + ':00:00Z', 3 + h * 0.5,
    { next_1_hours: { summary: { symbol_code: h === 12 ? 'lightrainshowers_day' : 'cloudy' }, details: { precipitation_amount: 0.5 } },
      next_6_hours: { summary: { symbol_code: 'heavyrain' }, details: { precipitation_amount: 50, air_temperature_min: -20, air_temperature_max: 40 } } });
  hour('2026-11-18T18:00:00Z', 6, { next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 2, air_temperature_min: 4, air_temperature_max: 7 } } });
  hour('2026-11-19T00:00:00Z', 2, { next_6_hours: { summary: { symbol_code: 'fair_night' }, details: { precipitation_amount: 0, air_temperature_min: 1, air_temperature_max: 3 } } });
  hour('2026-11-19T12:00:00Z', 8, { next_6_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0, air_temperature_min: 7, air_temperature_max: 10 } } });
  hour('2026-11-30T12:00:00Z', 5, {});   // past FORECAST_DAYS: ignored
  return { properties: { timeseries: ts } };
};
const byDay = (env, d) => env.sheet.find((r) => r[4] === d);

test('outdoor temp: forecast days come from MET Norway, reduced to a daily min/max; yesterday and today from Open-Meteo', () => {
  const env = makeEnv([H], { met: { json: metJson() } });
  env.ctx.run();
  const m = metCalls(env);
  assert.equal(m.length, 1);
  assert.match(m[0].url, /locationforecast\/2\.0\/complete\?lat=50\.1234&lon=-3\.1234$/);   // four decimal places, cut
  assert.match(m[0].headers['User-Agent'], /^bld-outdoor-temp\/2\.0 example\.test$/);
  assert.match(om(env)[0].url, /forecast_days=1/);
  const d18 = byDay(env, '2026-11-18'), d19 = byDay(env, '2026-11-19');
  assert.equal(d18[5], 'forecast');
  assert.equal(d18[6], '3'); assert.equal(d18[8], '9');   // hourly instants 3..9 and the 18:00 6-hour 4..7; overlapping 6-hour values left out
  assert.equal(d18[12], '8.5');                            // 13 hours x 0.5 + 2 (6-hourly)
  assert.equal(d18[11], '18');                             // 5 m/s = 18 km/h
  assert.match(d18[14], /Showers/);                        // symbol nearest midday
  assert.equal(d18[17], 'MET Norway Locationforecast (CC BY 4.0)');
  assert.equal(d19[6], '1'); assert.equal(d19[8], '10');
  assert.match(d19[14], /Clear/);
  assert.equal(byDay(env, TODAY)[17], 'Open-Meteo (free, no key)');
  assert.equal(byDay(env, '2026-11-30'), undefined);
});

test('outdoor temp: Open-Meteo busy (429) on every try: 3 tries (waits 20 s, 60 s); MET days still written; the run fails', () => {
  const env = makeEnv([H, row('wx-0001', '2026-11-10')], { status: 429, met: { json: metJson() } });
  assert.throws(() => env.ctx.run(), /Open-Meteo 429/);
  assert.equal(om(env).length, 3);
  assert.deepEqual(env.sleeps, [20000, 60000]);
  assert.match(byDay(env, TODAY)[17], /^MET Norway/);
  assert.equal(byDay(env, '2026-11-18')[5], 'forecast');
  assert.match(env.log.join('\n'), /Busy \(429\) from api\.open-meteo\.com/);
  const bad = makeEnv([H], { status: 500 });
  assert.throws(() => bad.ctx.run(), /Open-Meteo 500/);
  assert.equal(om(bad).length, 1);
});

test('outdoor temp: Open-Meteo refused: today is filled from MET Norway (no current reading); a today row from Open-Meteo earlier today is kept', () => {
  const env = makeEnv([H], { status: 429, met: { json: metJson() } });
  assert.throws(() => env.ctx.run(), /Open-Meteo 429/);
  const t = byDay(env, TODAY);
  assert.equal(t[5], 'today');
  assert.equal(t[6], '6.5'); assert.equal(t[8], '6.5');
  assert.equal(t[17], 'MET Norway Locationforecast (CC BY 4.0)');
  assert.equal(t[19], '');                                   // no current reading
  const good = row('wx-0001', TODAY, 'today'); good[6] = '2'; good[17] = 'Open-Meteo (free, no key)'; good[15] = TODAY + 'T09:00Z'; good[19] = '4';
  const keep = makeEnv([H, good], { status: 429, met: { json: metJson() } });
  assert.throws(() => keep.ctx.run(), /Open-Meteo 429/);
  assert.equal(byDay(keep, TODAY)[6], '2');
  assert.equal(byDay(keep, TODAY)[19], '4');
  const fine = makeEnv([H], { met: { json: metJson() } });
  fine.ctx.run();
  assert.equal(byDay(fine, TODAY)[17], 'Open-Meteo (free, no key)');   // Open-Meteo answered: today stays on Open-Meteo
});

test('outdoor temp: MET Norway refused or MET_CONTACT missing: Open-Meteo days still written; the run fails', () => {
  const env = makeEnv([H], { met: { status: 403 } });
  assert.throws(() => env.ctx.run(), /MET Norway 403/);
  assert.equal(byDay(env, TODAY)[5], 'today');
  const none = makeEnv([H], { props: { MET_CONTACT: '' } });
  assert.throws(() => none.ctx.run(), /MET_CONTACT missing/);
  assert.equal(metCalls(none).length, 0);
  assert.equal(byDay(none, TODAY)[5], 'today');
  const busy = makeEnv([H], { met: { statuses: [429, 429, 429] } });
  assert.throws(() => busy.ctx.run(), /MET Norway 429/);
  assert.equal(metCalls(busy).length, 3);
});

test('outdoor temp: a 429 then a good answer writes the day after one wait', () => {
  const env = makeEnv([H], { statuses: [429, 200] });
  env.ctx.run();
  assert.equal(om(env).length, 2);
  assert.deepEqual(env.sleeps, [20000]);
  assert.equal(env.sheet.length, 2);
});

test('outdoor temp: MET Norway symbols map to the weather words', () => {
  const env = makeEnv([H]);
  assert.equal(env.ctx.symbolWmo_('heavyrainandthunder_day'), 95);
  assert.equal(env.ctx.symbolWmo_('partlycloudy_night'), 2);
  assert.equal(env.ctx.symbolWmo_('lightsnowshowers_polartwilight'), 85);
  assert.equal(env.ctx.symbolWmo_('unknownthing'), null);
});

test('outdoor temp: a past day still marked forecast or today gets the actual on the first good run; older finished days are kept', () => {
  const kept = row('wx-0010', '2026-11-12'); kept[6] = '42';
  const stale = row('wx-0011', '2026-11-13', 'forecast'); stale[6] = '1';
  const staleToday = row('wx-0012', '2026-11-15', 'today');
  const locked = row('wx-0013', '2026-11-14', 'forecast'); locked[21] = 'Y';
  const days = ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', TODAY];
  const env = makeEnv([H, kept, stale, locked, staleToday], { days });
  env.ctx.run();
  assert.match(om(env)[0].url, /past_days=4&/);          // back to the oldest unlocked stale day (13th), today counted as 1
  assert.equal(byDay(env, '2026-11-12')[6], '42');        // an older finished day is not rewritten
  assert.equal(byDay(env, '2026-11-13')[5], 'actual');
  assert.equal(byDay(env, '2026-11-13')[0], 'wx-0011');   // replaced in place, same id
  assert.equal(byDay(env, '2026-11-13')[6], '5');
  assert.equal(byDay(env, '2026-11-14')[5], 'forecast');  // locked: left alone
  assert.equal(byDay(env, '2026-11-15')[5], 'actual');
  assert.equal(byDay(env, '2026-11-16')[5], 'actual');
  assert.equal(env.sheet.filter((r) => r[4] === '2026-11-13').length, 1);
});

test('outdoor temp: the archive back-fill writes over a stale past forecast row in place and skips finished days', () => {
  const stale = row('wx-0020', '2026-11-15', 'forecast');
  const done = row('wx-0021', '2026-11-16'); done[6] = '42';
  const env = makeEnv([H, stale, done], { days: ['2026-11-15', '2026-11-16'] });
  assert.equal(env.ctx.runBackfill(), 1);
  assert.equal(byDay(env, '2026-11-15')[5], 'actual');
  assert.equal(byDay(env, '2026-11-15')[0], 'wx-0020');
  assert.match(byDay(env, '2026-11-15')[17], /archive/);
  assert.equal(byDay(env, '2026-11-16')[6], '42');
  assert.equal(env.sheet.length, 3);
});

test('outdoor temp: missing location settings stop the run plainly and nothing is written', () => {
  const env = makeEnv([H], { props: { LAT: '' } });
  assert.throws(() => env.ctx.run(), /Script Properties missing: LAT/);
  assert.equal(env.sheet.length, 1);
});

test('outdoor temp: fixTriggers leaves one run trigger and deletes one for a function that no longer exists', () => {
  const env = makeEnv([H], { triggers: ['run', 'writeForecast', 'run'] });
  const gone = env.ctx.fixTriggers();
  assert.deepEqual(env.triggers.map((t) => t.h), ['run']);
  assert.deepEqual([...gone], ['writeForecast', 'run']);
  const none = makeEnv([H], { triggers: ['writeForecast'] });
  none.ctx.fixTriggers();
  assert.deepEqual(none.triggers.map((t) => t.h), ['run']);
});

test('outdoor temp: the script holds no address, Drive id or email (public repo)', () => {
  assert.doesNotMatch(SRC, /@[a-z0-9-]+\.[a-z]/i);
  assert.doesNotMatch(SRC, /\b[A-Za-z0-9_-]{28,}\b/);
  assert.doesNotMatch(SRC, /\b[A-Z]{1,2}\d{1,2}[A-Z]? ?\d[A-Z]{2}\b/);   // a UK postcode
});
