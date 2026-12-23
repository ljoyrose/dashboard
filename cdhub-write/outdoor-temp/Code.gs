/**
 * BLD outdoor temperature log (the script bound to the BLD-outdoor_temp Sheet; Extensions > Apps Script > Code.gs).
 * Sources (no key, no account):
 *  - forecast days: MET Norway Locationforecast 2.0 (api.met.no), CC BY 4.0, "Weather data: MET Norway";
 *  - yesterday, today and the current reading: Open-Meteo.
 *
 * WHAT IT DOES
 *  - Keeps ONE row per day in the first tab ("readings"), in the same columns as the original BLD-outdoor_temp.csv,
 *    plus current_temp, current_at, locked.
 *  - Every 3 hours it updates today's row (min/max so far plus the current reading) from Open-Meteo and the next
 *    6 days as reading_kind = "forecast" from MET Norway (hourly values reduced to a daily min/max in CFG.TZ).
 *    A forecast row is overwritten in place by the real figures once its day has passed.
 *  - It finalises yesterday's row as reading_kind = "actual".
 *  - Rows with locked = Y are never touched, so any value can be hand-edited safely.
 *  - Optional email warning when today's low is below WARN_LOW or the high is above WARN_HIGH.
 *
 * IDS (17 Nov 2026, the owner: "Clear all failures and ensure this is not repeated"; wx-0584 and wx-0585 were used twice)
 *  - A new row takes the next number after the HIGHEST wx- id ever used: the highest in the sheet or the highest
 *    this script has handed out before (Script Property WX_LAST_ID), whichever is larger. A deleted row's number is
 *    never given out again.
 *  - Only one run writes at a time (LockService). A second run that cannot get the lock in 30 s writes nothing.
 *  - The archive back-fill takes ids the same way and skips days already in the sheet.
 *
 * BUSY (429): each fetch is tried again after RETRY_WAIT_MS (20 s, then 60 s). The two sources are written
 *  independently: if one is still refused, the other's rows are still written, then the run throws, so it shows
 *  as Failed in Executions; the next 3-hourly run tries again. Each written row's captured_at is the time of the
 *  successful fetch that wrote it.
 *
 * MET NORWAY TERMS: an identifying User-Agent with a contact (MET_CONTACT), at most one request per run (8 a day),
 *  coordinates cut to four decimal places, attribution where the forecast is shown.
 *
 * SETTINGS (Script Properties; Project Settings > Script Properties. Not in this file: the repo is public.)
 *  LAT, LON        the point to read, e.g. 51.42, -3.21          (needed)
 *  LOCATION        text written in the location column            (needed)
 *  LOCATION_KEY    short location key, e.g. the postcode          (needed)
 *  TENANT          tenant id, e.g. ten-...                        (needed)
 *  MET_CONTACT     contact for the MET Norway User-Agent: a website or email (needed)
 *  ALERT_EMAIL     where the cold/hot warning goes; blank = no emails
 *  OLD_CSV_ID      Drive id of the old AccuWeather CSV, only for setup()'s one-off archive copy
 *  WX_LAST_ID      set by the script: the highest wx- number handed out so far
 *
 * INSTALL / UPDATE
 *  1. Set the Script Properties above (copy the values from the old CFG block before replacing the code).
 *  2. Paste this file over Code.gs, Save (toolbar button).
 *  3. Run fixTriggers() once: one trigger, run() every 3 hours; a trigger for a function that no longer exists
 *     (e.g. writeForecast) is deleted.
 */

var CFG = {
  TZ: 'Europe/London',
  WARN_LOW: 10,
  WARN_HIGH: 27,
  BACKFILL_FROM: '2025-01-01',
  FORECAST_DAYS: 7,                        // today + 6 days ahead; each becomes 'actual' once the day has passed
  TAB: 'readings',
  ARCHIVE_TAB: 'archive_accuweather',
  LOCK_WAIT_MS: 30000,
  RETRY_WAIT_MS: [20000, 60000],
  MAX_PAST_DAYS: 92,                       // Open-Meteo past_days limit
  MET_URL: 'https://api.met.no/weatherapi/locationforecast/2.0/complete',
  MET_AGENT: 'bld-outdoor-temp/2.0'
};

var HEAD = ['id','tenant_id','location','location_key','on_date','reading_kind','min_temp','temp_unit_id',
  'max_temp','realfeel_max_temp','cloud_cover_pct','wind_kmh','rain_value','rain_unit_id','phrase',
  'captured_at','unit_as_returned','source','note','current_temp','current_at','locked'];
var COL = {}; HEAD.forEach(function (h, i) { COL[h] = i; });

var NOTE = 'Open-Meteo modelled values for the postcode point, not a weather station. '
  + '"actual" = finished day; "today" = still updating; "forecast" = future day, overwritten by the actual when it passes.';
var NOTE_MET = 'Weather data: MET Norway (Locationforecast, CC BY 4.0), modelled for the postcode point. '
  + '"forecast" = future day, overwritten by the actual when it passes.';

/* ── entry points ─────────────────────────────────────────────── */

function setup() {
  var sh = sheet_();
  archiveOldCsv_();
  var days = daysBetween_(CFG.BACKFILL_FROM, today_()) + 1;
  withLock_(function () { record_(Math.min(days, 92)); });
  fixTriggers();
  Logger.log('Setup done: ' + (sh.getLastRow() - 1) + ' rows; trigger every 3 hours.');
}

function run() {
  withLock_(function () { record_(2); });   // yesterday (finalise) + today
  alert_();
}

/** Exactly one trigger: run() every 3 hours. Any other time trigger of this project (writeForecast and the like,
 *  whose function no longer exists and so fails every time) is deleted. Returns the handler names deleted. */
function fixTriggers() {
  var gone = [], kept = false;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var h = t.getHandlerFunction();
    if (h === 'run' && !kept) { kept = true; return; }
    ScriptApp.deleteTrigger(t); gone.push(h);
  });
  if (!kept) ScriptApp.newTrigger('run').timeBased().everyHours(3).create();
  Logger.log('Triggers: run every 3 hours' + (gone.length ? '; deleted ' + gone.join(', ') : ''));
  return gone;
}

/* ── core ─────────────────────────────────────────────────────── */

function record_(pastDays) {
  var c = cfg_();
  var today = today_();
  var sh = sheet_(), data = sh.getDataRange().getValues(), byDate = {};
  for (var r = 1; r < data.length; r++) byDate[String(data[r][COL.on_date])] = r + 1;
  var w = { c: c, sh: sh, data: data, byDate: byDate, ids: idMaker_(data), today: today, added: 0 };
  var failed = [];

  var metToday = null;
  try { metDays_(c, today).forEach(function (d) { if (d.date === today) metToday = d; else writeDay_(w, d); }); }
  catch (e) { failed.push(String(e.message || e)); Logger.log(String(e.message || e)); }

  var back = Math.min(Math.max(pastDays, staleSpan_(data, today)), CFG.MAX_PAST_DAYS);
  var yesterday = addDays_(today, -1), omFailed = false;
  try {
    openMeteoDays_(c, back).forEach(function (d) {
      var at = byDate[d.date], k = at ? String(data[at - 1][COL.reading_kind]) : '';
      if (d.date < yesterday && at && k !== 'forecast' && k !== 'today') return;   // an older finished day is kept as it is
      writeDay_(w, d);
    });
  }
  catch (e) { omFailed = true; failed.push(String(e.message || e)); Logger.log(String(e.message || e)); }

  if (omFailed && metToday && !freshToday_(data, byDate, today)) writeDay_(w, metToday);
  w.ids.save();
  sh.sort(COL.on_date + 1, true);   // keep rows in date order
  if (failed.length) throw new Error(failed.join(' | '));
  return w.added;
}

/** True when today's row was already written from Open-Meteo today (it keeps its fuller figures and current reading). */
function freshToday_(data, byDate, today) {
  var at = byDate[today], r = at ? data[at - 1] : null;
  return !!r && /^Open-Meteo/.test(String(r[COL.source])) && String(r[COL.captured_at]).slice(0, 10) === today;
}

/** A past day still marked forecast or today (never finalised) is stale. Returns the days back to the oldest stale,
 *  unlocked day (counting today as 1), or 0 when there is none; a run fetches that far back so the actual is written over it. */
function staleSpan_(data, today) {
  var oldest = '';
  for (var r = 1; r < data.length; r++) {
    var d = String(data[r][COL.on_date]), k = String(data[r][COL.reading_kind]);
    if (d >= today || d < CFG.BACKFILL_FROM || (k !== 'forecast' && k !== 'today')) continue;
    if (String(data[r][COL.locked]).toUpperCase() === 'Y') continue;
    if (!oldest || d < oldest) oldest = d;
  }
  return oldest ? daysBetween_(oldest, today) + 1 : 0;
}

/** Past days from pastDays - 1 days back, and today, from Open-Meteo, as day objects for writeDay_. */
function openMeteoDays_(c, pastDays) {
  var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.LAT + '&longitude=' + c.LON
    + '&current=temperature_2m'
    + '&daily=temperature_2m_min,temperature_2m_max,apparent_temperature_max,cloud_cover_mean,'
    + 'wind_speed_10m_max,precipitation_sum,weather_code'
    + '&timezone=' + encodeURIComponent(CFG.TZ) + '&past_days=' + (pastDays - 1) + '&forecast_days=1';
  var resp = fetchRetry_(url, {});
  var tries = CFG.RETRY_WAIT_MS.length + 1;
  if (resp.getResponseCode() === 429) throw new Error('Open-Meteo 429: busy after ' + tries + ' tries; yesterday and today not written.');
  if (resp.getResponseCode() !== 200) throw new Error('Open-Meteo ' + resp.getResponseCode() + ': ' + resp.getContentText());
  var d = JSON.parse(resp.getContentText()), dl = d.daily, cur = d.current || {}, out = [];
  for (var i = 0; i < dl.time.length; i++) {
    out.push({ date: dl.time[i], min: dl.temperature_2m_min[i], max: dl.temperature_2m_max[i],
      feel: dl.apparent_temperature_max[i], cloud: dl.cloud_cover_mean[i], wind: dl.wind_speed_10m_max[i],
      rain: dl.precipitation_sum[i], code: dl.weather_code[i], source: 'Open-Meteo (free, no key)', note: NOTE,
      cur: cur.temperature_2m != null ? { temp: cur.temperature_2m, at: cur.time } : null });
  }
  return out;
}

/** Today and the forecast days (up to FORECAST_DAYS - 1 ahead) from MET Norway, as day objects for writeDay_.
 *  Today covers only the hours still to come. */
function metDays_(c, today) {
  var contact = String(PropertiesService.getScriptProperties().getProperty('MET_CONTACT') || '').trim();
  if (!contact) throw new Error('Script Property MET_CONTACT missing; forecast days not written.');
  var url = CFG.MET_URL + '?lat=' + cut4_(c.LAT) + '&lon=' + cut4_(c.LON);
  var resp = fetchRetry_(url, { headers: { 'User-Agent': CFG.MET_AGENT + ' ' + contact } });
  var code = resp.getResponseCode();
  if (code === 429) throw new Error('MET Norway 429: busy after ' + (CFG.RETRY_WAIT_MS.length + 1) + ' tries; forecast days not written.');
  if (code !== 200 && code !== 203) throw new Error('MET Norway ' + code + ': ' + resp.getContentText());
  if (code === 203) Logger.log('MET Norway 203: this product version is deprecated; plan the move to its successor.');
  return metReduce_(JSON.parse(resp.getContentText()), today);
}

/** MET Norway timeseries -> one day object per local date from today on: min/max of the hourly (and 6-hourly)
 *  temperatures, mean cloud, top wind in km/h, rain summed over non-overlapping periods, the symbol nearest midday. */
function metReduce_(json, today) {
  var last = addDays_(today, CFG.FORECAST_DAYS - 1), by = {};
  ((json.properties || {}).timeseries || []).forEach(function (t) {
    var at = new Date(t.time), date = Utilities.formatDate(at, CFG.TZ, 'yyyy-MM-dd');
    if (date < today || date > last) return;
    var d = t.data || {}, now = (d.instant || {}).details || {}, h1 = d.next_1_hours, h6 = d.next_6_hours;
    var b = by[date] || (by[date] = { date: date, temps: [], clouds: [], wind: null, rain: 0, sym: '', symGap: 99 });
    if (now.air_temperature != null) b.temps.push(now.air_temperature);
    if (!h1 && h6 && h6.details) {
      if (h6.details.air_temperature_min != null) b.temps.push(h6.details.air_temperature_min);
      if (h6.details.air_temperature_max != null) b.temps.push(h6.details.air_temperature_max);
    }
    if (now.cloud_area_fraction != null) b.clouds.push(now.cloud_area_fraction);
    if (now.wind_speed != null) b.wind = Math.max(b.wind == null ? 0 : b.wind, now.wind_speed * 3.6);
    var p = h1 || h6;
    if (p && p.details && p.details.precipitation_amount != null) b.rain += p.details.precipitation_amount;
    var gap = Math.abs(Number(Utilities.formatDate(at, CFG.TZ, 'H')) - 12), sym = p && p.summary && p.summary.symbol_code;
    if (sym && gap < b.symGap) { b.sym = sym; b.symGap = gap; }
  });
  return Object.keys(by).sort().filter(function (k) { return by[k].temps.length; }).map(function (k) {
    var b = by[k], sum = b.clouds.reduce(function (x, y) { return x + y; }, 0);
    return { date: k, min: Math.min.apply(null, b.temps), max: Math.max.apply(null, b.temps), feel: null,
      cloud: b.clouds.length ? Math.round(sum / b.clouds.length) : null, wind: b.wind, rain: b.rain,
      code: symbolWmo_(b.sym), source: 'MET Norway Locationforecast (CC BY 4.0)', note: NOTE_MET, cur: null };
  });
}

/** One day object into its row (found by on_date, or a new row); a locked row is left as it is. */
function writeDay_(w, day) {
  var date = day.date;
  if (date < CFG.BACKFILL_FROM) return;
  var isToday = date === w.today;
  var rowNum = w.byDate[date];
  var existing = rowNum ? w.data[rowNum - 1] : null;
  if (existing && String(existing[COL.locked]).toUpperCase() === 'Y') return;
  var now = Utilities.formatDate(new Date(), CFG.TZ, "yyyy-MM-dd'T'HH:mmXXX");

  var row = existing ? existing.slice() : new Array(HEAD.length).fill('');
  if (!existing || !/^wx-\d+$/.test(String(row[COL.id]))) row[COL.id] = w.ids.next();   // a row with no proper id gets one too
  row[COL.tenant_id] = w.c.TENANT;
  row[COL.location] = w.c.LOCATION;
  row[COL.location_key] = w.c.LOCATION_KEY;
  row[COL.on_date] = date;
  row[COL.reading_kind] = date < w.today ? 'actual' : isToday ? 'today' : 'forecast';
  row[COL.min_temp] = r1_(day.min);
  row[COL.temp_unit_id] = 'u-c';
  row[COL.max_temp] = r1_(day.max);
  row[COL.realfeel_max_temp] = r1_(day.feel);
  row[COL.cloud_cover_pct] = day.cloud == null ? '' : day.cloud;
  row[COL.wind_kmh] = r1_(day.wind);
  row[COL.rain_value] = r1_(day.rain);
  row[COL.rain_unit_id] = 'u-mm';
  row[COL.captured_at] = now;
  row[COL.unit_as_returned] = 'metric';
  row[COL.source] = day.source;
  row[COL.note] = day.note;
  if (isToday && day.cur) {
    row[COL.current_temp] = r1_(day.cur.temp);
    row[COL.current_at] = day.cur.at;
  }
  row[COL.phrase] = phrase_(row, day.code, isToday);
  row = row.map(function (v) { return v === null || v === undefined ? '' : String(v); });

  if (rowNum) w.sh.getRange(rowNum, 1, 1, HEAD.length).setValues([row]);
  else {
    var at = w.sh.getLastRow() + 1;
    if (at > w.sh.getMaxRows()) w.sh.insertRowsAfter(w.sh.getMaxRows(), 50);
    w.sh.getRange(at, 1, 1, HEAD.length).setNumberFormat('@').setValues([row]);  // text first, so no date auto-convert
    w.byDate[date] = at; w.added++;
    w.data.push(row);
  }
}

/** A MET Norway symbol_code (e.g. lightrainshowers_day) as the nearest WMO weather code, for wmo_(). */
function symbolWmo_(sym) {
  var k = String(sym || '').replace(/_(day|night|polartwilight)$/, '');
  if (/thunder/.test(k)) return 95;
  var m = { clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45,
    lightrain: 61, rain: 63, heavyrain: 65, lightrainshowers: 80, rainshowers: 80, heavyrainshowers: 82,
    lightsleet: 66, sleet: 67, heavysleet: 67, lightsleetshowers: 66, sleetshowers: 67, heavysleetshowers: 67,
    lightsnow: 71, snow: 73, heavysnow: 75, lightsnowshowers: 85, snowshowers: 85, heavysnowshowers: 86 };
  return k in m ? m[k] : null;
}

function cut4_(v) { var n = Number(v); return isNaN(n) ? '' : String(Math.trunc(n * 10000) / 10000); }
function addDays_(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/**
 * Hands out wx- ids: always above the highest number in the sheet (every row, whatever its kind or source) AND above
 * the highest this script has handed out before (WX_LAST_ID), so a number is never used twice, even after a row is
 * deleted. save() records the new highest; call it after the rows are written.
 */
function idMaker_(data) {
  var props = PropertiesService.getScriptProperties();
  var top = parseInt(props.getProperty('WX_LAST_ID') || '0', 10) || 0;
  for (var r = 1; r < data.length; r++) {
    var m = /^wx-(\d+)$/.exec(String(data[r][COL.id]).trim());
    if (m && parseInt(m[1], 10) > top) top = parseInt(m[1], 10);
  }
  return {
    next: function () { top++; return 'wx-' + (top < 10000 ? ('0000' + top).slice(-4) : String(top)); },
    save: function () { props.setProperty('WX_LAST_ID', String(top)); },
    top: function () { return top; }
  };
}

/** One run at a time. Another run already writing = this one writes nothing (the next 3-hourly run catches up). */
/** Fetch, trying again after each CFG.RETRY_WAIT_MS wait while the answer is 429. Returns the last response. */
function fetchRetry_(url, extra) {
  var opts = Object.assign({ muteHttpExceptions: true }, extra || {});
  var resp = UrlFetchApp.fetch(url, opts);
  for (var i = 0; i < CFG.RETRY_WAIT_MS.length && resp.getResponseCode() === 429; i++) {
    Logger.log('Busy (429) from ' + url.split('/')[2] + '; trying again in ' + CFG.RETRY_WAIT_MS[i] / 1000 + ' s.');
    Utilities.sleep(CFG.RETRY_WAIT_MS[i]);
    resp = UrlFetchApp.fetch(url, opts);
  }
  return resp;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(CFG.LOCK_WAIT_MS)) { Logger.log('Another run is writing; skipped.'); return null; }
  try { return fn(); } finally { lock.releaseLock(); }
}

/** The location and tenant settings, from Script Properties (see SETTINGS). Missing ones stop the run, plainly. */
function cfg_() {
  var p = PropertiesService.getScriptProperties(), c = {}, missing = [];
  ['LAT', 'LON', 'LOCATION', 'LOCATION_KEY', 'TENANT'].forEach(function (k) {
    c[k] = String(p.getProperty(k) || '').trim();
    if (!c[k]) missing.push(k);
  });
  if (missing.length) throw new Error('Script Properties missing: ' + missing.join(', ') + '. Nothing was written.');
  c.ALERT_EMAIL = String(p.getProperty('ALERT_EMAIL') || '').trim();
  c.OLD_CSV_ID = String(p.getProperty('OLD_CSV_ID') || '').trim();
  return c;
}

function phrase_(row, code, isToday) {
  var lo = parseFloat(row[COL.min_temp]), hi = parseFloat(row[COL.max_temp]);
  var parts = [];
  if (isToday && row[COL.current_temp] !== '') parts.push('Now ' + row[COL.current_temp] + ' °C');
  if (lo < CFG.WARN_LOW) parts.push('COLD: low under ' + CFG.WARN_LOW + ' °C');
  if (hi > CFG.WARN_HIGH) parts.push('HOT: high over ' + CFG.WARN_HIGH + ' °C');
  parts.push(wmo_(code));
  return parts.join(' · ');
}

function alert_() {
  var email = String(PropertiesService.getScriptProperties().getProperty('ALERT_EMAIL') || '').trim();
  if (!email) return;
  var props = PropertiesService.getScriptProperties(), today = today_();
  if (props.getProperty('alerted') === today) return;
  var data = sheet_().getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][COL.on_date]) !== today) continue;
    var lo = parseFloat(data[r][COL.min_temp]), hi = parseFloat(data[r][COL.max_temp]);
    if (lo < CFG.WARN_LOW || hi > CFG.WARN_HIGH) {
      MailApp.sendEmail(email, 'Outside temp warning ' + today + ': ' + lo + '–' + hi + ' °C',
        'Today: low ' + lo + ' °C, high ' + hi + ' °C.\nThresholds: below ' + CFG.WARN_LOW
        + ' or above ' + CFG.WARN_HIGH + ' °C.\n' + data[r][COL.phrase]);
      props.setProperty('alerted', today);
    }
  }
}

/* ── helpers ──────────────────────────────────────────────────── */

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(CFG.TAB);
  if (!sh) { sh = ss.getSheets()[0]; sh.setName(CFG.TAB); }
  ss.setActiveSheet(sh); ss.moveActiveSheet(1);        // hub exports the FIRST tab only
  if (sh.getLastRow() === 0) sh.appendRow(HEAD);
  sh.getRange(1, 1, sh.getMaxRows(), HEAD.length).setNumberFormat('@');  // plain text: dates stay yyyy-MM-dd
  sh.setFrozenRows(1);
  return sh;
}

function archiveOldCsv_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), id = cfg_().OLD_CSV_ID;
  if (ss.getSheetByName(CFG.ARCHIVE_TAB) || !id) return;
  try {
    var csv = Utilities.parseCsv(DriveApp.getFileById(id).getBlob().getDataAsString());
    var a = ss.insertSheet(CFG.ARCHIVE_TAB);
    a.getRange(1, 1, csv.length, csv[0].length).setNumberFormat('@').setValues(csv);
  } catch (e) { Logger.log('Old CSV not archived (already gone?): ' + e); }
}

function today_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd'); }
function r1_(v) { return v == null ? '' : Math.round(v * 10) / 10; }
function daysBetween_(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }

function wmo_(c) {
  var m = {0:'Clear',1:'Mainly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Freezing fog',
    51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',
    66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',
    80:'Showers',81:'Heavy showers',82:'Violent showers',85:'Snow showers',86:'Snow showers',
    95:'Thunderstorm',96:'Thunderstorm, hail',99:'Thunderstorm, hail'};
  return m[c] || '';
}

/**
 * One-off: actual days from the Open-Meteo archive between two dates. A day already in the sheet is skipped (never a
 * second row for a day) unless it is a stale past forecast or today row, which is replaced in place (keeping its
 * id) when the archive has its figures. New rows take ids after the highest ever used.
 */
function backfillArchive_(start, end) {
  var c = cfg_();
  start = start || CFG.BACKFILL_FROM; end = end || today_();
  var url = 'https://archive-api.open-meteo.com/v1/archive'
    + '?latitude=' + c.LAT + '&longitude=' + c.LON
    + '&start_date=' + start + '&end_date=' + end
    + '&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,cloud_cover_mean,wind_speed_10m_max,precipitation_sum'
    + '&timezone=Europe%2FLondon';
  var resp = fetchRetry_(url, {});
  if (resp.getResponseCode() !== 200) throw new Error('Open-Meteo archive ' + resp.getResponseCode() + ': ' + resp.getContentText());
  var daily = JSON.parse(resp.getContentText()).daily;
  var sh = sheet_(), data = sh.getDataRange().getValues(), have = {};
  var stale = {}, today = today_();
  for (var r = 1; r < data.length; r++) {
    var d0 = String(data[r][COL.on_date]), k0 = String(data[r][COL.reading_kind]);
    if (d0 < today && (k0 === 'forecast' || k0 === 'today') && String(data[r][COL.locked]).toUpperCase() !== 'Y') stale[d0] = r + 1;
    else have[d0] = true;
  }
  var ids = idMaker_(data), now = Utilities.formatDate(new Date(), CFG.TZ, "yyyy-MM-dd'T'HH:mmXXX");
  function n_(v, f) { return v === null || v === undefined ? '' : String(Math.round(v * f) / f); }
  var rows = [], replaced = 0;
  daily.time.forEach(function (date, i) {
    if (have[date]) return;
    if (stale[date] && (daily.temperature_2m_min[i] == null || daily.temperature_2m_max[i] == null)) return;   // archive not ready yet
    var row = new Array(HEAD.length).fill('');
    row[COL.id] = stale[date] ? String(data[stale[date] - 1][COL.id]) : ids.next(); row[COL.tenant_id] = c.TENANT; row[COL.location] = c.LOCATION;
    row[COL.location_key] = c.LOCATION_KEY; row[COL.on_date] = date; row[COL.reading_kind] = 'actual';
    row[COL.min_temp] = n_(daily.temperature_2m_min[i], 10); row[COL.temp_unit_id] = 'u-c';
    row[COL.max_temp] = n_(daily.temperature_2m_max[i], 10); row[COL.realfeel_max_temp] = n_(daily.apparent_temperature_max[i], 10);
    row[COL.cloud_cover_pct] = n_(daily.cloud_cover_mean[i], 1); row[COL.wind_kmh] = n_(daily.wind_speed_10m_max[i], 10);
    row[COL.rain_value] = n_(daily.precipitation_sum[i], 10); row[COL.rain_unit_id] = 'u-mm';
    row[COL.captured_at] = now; row[COL.unit_as_returned] = 'metric'; row[COL.source] = 'Open-Meteo archive (free, no key)';
    row[COL.note] = NOTE;
    if (stale[date]) { sh.getRange(stale[date], 1, 1, HEAD.length).setValues([row]); replaced++; return; }
    rows.push(row);
  });
  if (rows.length) {
    var at = sh.getLastRow() + 1;
    if (at + rows.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), at + rows.length - 1 - sh.getMaxRows());
    sh.getRange(at, 1, rows.length, HEAD.length).setNumberFormat('@').setValues(rows);
    ids.save();
    sh.sort(COL.on_date + 1, true);
  }
  if (replaced && !rows.length) ids.save();
  Logger.log('Backfill done: ' + rows.length + ' days added, ' + replaced + ' stale days replaced (' + start + ' to ' + end + ')');
  return rows.length + replaced;
}

function runBackfill() {
  return withLock_(function () { return backfillArchive_(); });
}
