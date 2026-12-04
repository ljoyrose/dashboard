'use strict';
/**
 * 3 Dec 2026 (live 1.5.2: in_convert took 4.6-28.8 s, 85-94% of read_tail, on the 200 rows a reading save reads). Each
 * date cell was turned into London text by its own Utilities.formatDate call. store_isoOf_ now works out London's
 * offset itself; the text must be exactly what Google's formatDate gave, the form the hub and the staff page send.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

/** The expected text from Node's own Europe/London rules (independent of the script and the harness mock). */
function londonIso(ms) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const off = p.timeZoneName === 'GMT' ? '+00:00' : p.timeZoneName.replace('GMT', '');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off}`;
}

test('London dates read from a sheet are made without one Utilities.formatDate call per cell @regression', () => {
  const env = standardEnv();
  let calls = 0;
  const orig = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = function (d, tz, pattern) { if (/XXX/.test(pattern)) calls++; return orig.call(this, d, tz, pattern); };
  const start = Date.UTC(2026, 11, 3, 14, 0, 0);
  for (let i = 0; i < 600; i++) env.ctx.store_isoOf_(new Date(start - i * 3600000));   // 200 rows x 3 date columns
  assert.equal(calls, 0, 'a save reading 200 rows of dates must not call out to Google for each one');
});

test('the London text is exactly the UK rule: every hour 2024-2028, and each second around every clock change', () => {
  const env = standardEnv();
  const iso = (ms) => env.ctx.store_isoOf_(new Date(ms));
  for (let ms = Date.UTC(2024, 0, 1); ms < Date.UTC(2028, 0, 1); ms += 3600000 + 137) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString());
  const changes = [Date.UTC(2024, 2, 31, 1), Date.UTC(2024, 9, 27, 1), Date.UTC(2025, 2, 30, 1), Date.UTC(2025, 9, 26, 1),
    Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)];
  changes.forEach((c) => { for (let ms = c - 7200000; ms <= c + 7200000; ms += 1000) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString()); });
  assert.equal(iso(Date.UTC(2026, 11, 3, 14, 40, 22, 999)), '2026-12-03T14:40:22+00:00', 'milliseconds are dropped, never rounded up');
  assert.equal(iso(Date.UTC(2026, 6, 1, 23, 30)), '2026-07-02T00:30:00+01:00', 'a summer evening is the next London day');
});

test('another time zone, or a year outside the rule, still asks Utilities', () => {
  const env = standardEnv();
  let calls = 0;
  const orig = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = function (d, tz, pattern) { calls++; return orig.call(this, d, tz, pattern); };
  env.ctx.store_isoOf_(new Date(Date.UTC(1990, 5, 1)));
  assert.equal(calls, 1);
});

// 4 Dec 2026 (live 1.5.22: temperature saves 12-32 s, in_convert 5.7-23 s, holding the lock). BLD.TZ is worked out from the
// tenant's locale row, and each read of it asked the script properties for the tenant. store_isoOf_ checks BLD.TZ for
// every date cell, so a temperature save made about 600 slow property calls. Today's zone is now kept for a minute.
test('turning 600 sheet dates into London text asks the script properties at most once, not once per date @regression', () => {
  const env = standardEnv();
  let reads = 0;
  const realGet = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = () => { const p = realGet(); return { getProperty: (k) => { reads++; return p.getProperty(k); }, setProperty: p.setProperty }; };
  env.ctx.tzForget_();
  const start = Date.UTC(2026, 11, 3, 14, 0, 0);
  for (let i = 0; i < 600; i++) env.ctx.store_isoOf_(new Date(start - i * 3600000));
  assert.ok(reads <= 1, 'property reads for 600 dates: ' + reads);
});
test('the kept zone follows a locale change at once and is worked out again after a minute or on a new day', () => {
  const env = standardEnv();
  env.ctx.tzForget_();
  assert.equal(env.ctx.BLD.TZ, env.ctx.tzOn_());
  let calls = 0;
  const realOn = env.ctx.tzOn_;
  env.ctx.tzOn_ = function () { calls++; return realOn.apply(this, arguments); };
  env.ctx.BLD.TZ; env.ctx.BLD.TZ;
  assert.equal(calls, 0, 'kept within the minute');
  env.nowMs += 61000; env.ctx.BLD.TZ;
  assert.equal(calls, 1, 'asked again after a minute');
  env.ctx.tzForget_(); env.ctx.BLD.TZ;
  assert.equal(calls, 2, 'asked again at once after the locale is forgotten');
});
test('with the zone kept, every second around each clock change gives the same London text, from one property read', () => {
  const env = standardEnv();
  let reads = 0;
  const realGet = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = () => { const p = realGet(); return { getProperty: (k) => { reads++; return p.getProperty(k); }, setProperty: p.setProperty }; };
  env.ctx.tzForget_();
  const iso = (ms) => env.ctx.store_isoOf_(new Date(ms));
  [Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)].forEach((c) => {
    for (let ms = c - 3600000; ms <= c + 3600000; ms += 1000) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString());
  });
  assert.ok(reads <= 1, 'property reads: ' + reads);
});

// 4 Dec 2026 (harness on 1.5.26: a list of 38 made ~1,900 Utilities.formatDate calls, most from the duplicate check's day
// comparison). The London day is now worked out in the script; it must be the same day Google gave, so duplicate
// verdicts across midnight and the clock changes are unchanged.
test('the London day used by the duplicate check is the same as Google gave, every 10 minutes 2024-2028 and each minute around each clock change', () => {
  const env = standardEnv();
  const viaGoogle = (ms) => env.ctx.Utilities.formatDate(new Date(ms), 'Europe/London', 'yyyy-MM-dd');
  const day = (ms) => env.ctx.todayLondon_(new Date(ms));
  for (let ms = Date.UTC(2024, 0, 1); ms < Date.UTC(2028, 0, 1); ms += 600000) assert.equal(day(ms), londonIso(ms).slice(0, 10), new Date(ms).toISOString());
  [Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)].forEach((c) => {
    for (let ms = c - 86400000; ms <= c + 86400000; ms += 60000) assert.equal(day(ms), viaGoogle(ms), new Date(ms).toISOString());
  });
  assert.equal(env.ctx.dupDay_('2026-07-01T23:30:00+00:00'), '2026-07-02', 'a summer late evening in UTC is the next London day');
  assert.equal(env.ctx.dupDay_(''), '');
});
test('a list save makes no more date-formatting calls out for 38 taps than for 6 @regression', () => {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  const fx = require('./fixtures');
  const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
  const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
  const t = env.props.TENANT_ID;
  env.addFile('BLD-check_type.csv', TYPE_H.join(',') + '\r\n' + TYPE_H.map((h) => ({ id: 'cty-p-1', tenant_id: t, type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'test' }[h] || '')).join(',') + '\r\n');
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const post = (b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
  const list = (tag, n) => ({ v: 1, request_id: 'r-dl-' + tag + '-01', code: env.codes.staff, action: 'add_many', items: Array.from({ length: n }, (x, i) => ({ request_id: 'r-dl-' + tag + '-' + String(i).padStart(4, '0'), table: 'check_log', fields: { check_type_id: 'cty-p-1', area_id: 'area-t1', subject_id: 'sub-test-a', item: 'pretend-' + tag + '-' + i, outcome: 'recorded', happened_at: new Date(env.nowMs).toISOString(), how_recorded: 'tapped' } })) });
  let calls = 0;
  const orig = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = function (d, tz, p) { if (p === 'yyyy-MM-dd') calls++; return orig.call(this, d, tz, p); };
  const a = post(list('six', 6)); assert.equal(a.ok, true, JSON.stringify(a));
  const six = calls; calls = 0;
  const b = post(list('many', 38)); assert.equal(b.ok, true, JSON.stringify(b));
  b.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  assert.ok(calls <= six, 'day formatting calls: 38 taps ' + calls + ', 6 taps ' + six);
});
