/*!
 * BLDPresence - is a record here on a day: one rule for every working view (lists, counts, checks, jobs, due lists,
 * print cards, nav counts). History and registers read the rows themselves and keep every record.
 *
 * States: 'here' | 'away' (away for now, keeps its place) | 'gone' (gone for good). Gone beats away beats here.
 * Every signal is read as it stands on the day: a row in force on the day, the latest dated row winning, never the
 * order of rows in the file.
 *
 * Subjects read: subject.dod; the subject_status row in force (from_date / to_date); the occupancy row in force
 * (latest moved_in on or before the day): off_site_kind, classification, moved_out, area_id.
 * Items read: requirement rows need_type item.in_use (target_table items or item); no rows = in use.
 *
 * Tables use design names { subject, subject_status, occupancy, requirement } (BLDLookups.fromTables maps the
 * BLD-*.csv names). Pure functions; works in a browser (window.BLDPresence) and in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDPresence = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GONE_KIND = { sold: 1, owned_by_family: 1, deceased: 1 };
  var GONE_CLASS = { collected: 1, deceased: 1 };
  var GONE_STATE = { sold: 1, collected: 1, deceased: 1 };
  var AWAY_KIND = 'temporary';
  var AWAY_STATE = 'off_site_temp';
  var ITEM_NEED = 'item.in_use';

  function ymd(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function low(v) { return String(v == null ? '' : v).trim().toLowerCase(); }

  /** The status row in force on `day`: from_date on or before it, to_date blank or on or after it; latest from_date
   *  wins, a tie goes to the later row. A row with no from_date counts from the start. */
  function statusOn(rows, id, day) {
    day = ymd(day);
    var best = null, bestFrom = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var s = rows[i];
      if (!s || s.subject_id !== id) continue;
      var from = ymd(s.from_date), to = ymd(s.to_date);
      if (from && day && from > day) continue;
      if (to && day && to < day) continue;
      if (best === null || from > bestFrom || (from === bestFrom && i >= bestIdx)) { best = s; bestFrom = from; bestIdx = i; }
    }
    return best;
  }
  /** The occupancy row in force on `day`: the latest moved_in on or before it (no moved_in ranks below any dated row;
   *  a tie goes to the later row). A future moved_in is ignored. */
  function occupancyOn(rows, id, day) {
    day = ymd(day);
    var best = null, bestKey = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i];
      if (!r || r.subject_id !== id) continue;
      var mi = ymd(r.moved_in);
      if (mi && day && mi > day) continue;
      if (best === null || mi > bestKey || (mi === bestKey && i >= bestIdx)) { best = r; bestKey = mi; bestIdx = i; }
    }
    return best;
  }
  /** What one occupancy row says by itself: 'gone' (with reason), 'away', or '' (a place, or nothing). */
  function rowSays(row) {
    if (!row) return null;
    var kind = low(row.off_site_kind), cls = low(row.classification);
    if (GONE_KIND[kind]) return { state: 'gone', reason: cls && GONE_CLASS[cls] ? cls : kind };
    if (GONE_CLASS[cls]) return { state: 'gone', reason: cls };
    if (kind === AWAY_KIND) return { state: 'away', reason: kind };
    return null;
  }
  function isGoneWord(word, extra) {
    var w = low(word);
    if (!w) return false;
    if (GONE_STATE[w]) return true;
    return !!(extra && extra.some(function (x) { return low(x) === w; }));
  }
  function byId(rows, id) {
    for (var i = 0; i < (rows || []).length; i++) if (rows[i] && rows[i].id === id) return rows[i];
    return null;
  }

  /**
   * One subject on `day`. opts.goneWords: extra status words that mean gone (a site's own word for Collected).
   * opts.subject: the subject row when the caller has it (else found in T.subject).
   * Answers { state: 'here'|'away'|'gone'|'none', reason, status (row in force or null), row (placement row or null),
   * latest (the occupancy row in force, a leave row included, or null) }.
   * 'none' = not gone or away and not placed in a room that day (no room row in force).
   */
  function subjectOn(T, id, day, opts) {
    T = T || {}; opts = opts || {}; day = ymd(day);
    var subj = opts.subject || byId(T.subject, id);
    var dod = subj ? ymd(subj.dod) : '';
    var st = statusOn(T.subject_status, id, day);
    var row = occupancyOn(T.occupancy, id, day);
    var says = rowSays(row);
    var out = { state: 'none', reason: '', status: st, row: null, latest: row };
    if (dod && (!day || dod <= day)) { out.state = 'gone'; out.reason = 'deceased'; return out; }
    if (st && isGoneWord(st.state, opts.goneWords)) { out.state = 'gone'; out.reason = low(st.state); return out; }
    if (says && says.state === 'gone') { out.state = 'gone'; out.reason = says.reason; return out; }
    var mo = row ? ymd(row.moved_out) : '';
    var placed = row && row.area_id && !says && !(mo && day && mo < day) ? row : null;
    if (st && low(st.state) === AWAY_STATE) { out.state = 'away'; out.reason = AWAY_STATE; out.row = placed; return out; }
    if (says && says.state === 'away') { out.state = 'away'; out.reason = says.reason; return out; }
    if (placed) { out.state = 'here'; out.row = placed; }
    return out;
  }
  /** Gone for good on `day` (any gone signal). */
  function goneOn(T, id, day, opts) { return subjectOn(T, id, day, opts).state === 'gone'; }

  /**
   * One item on `day`: no item.in_use rows = in use; else a row must cover the day. Corrections (corrects_id) share
   * the first row's id. Answers { state: 'here'|'gone', reason (the ending row's source, if any) }.
   */
  function itemOn(T, id, day) {
    day = ymd(day);
    var rs = ((T && T.requirement) || []).filter(function (r) {
      return r && r.need_type === ITEM_NEED && (r.target_table === 'items' || r.target_table === 'item') && String(r.target_id) === String(id);
    });
    if (!rs.length) return { state: 'here', reason: '' };
    var cover = rs.some(function (r) { var f = ymd(r.from_date), t = ymd(r.to_date); return (!f || !day || f <= day) && (!t || !day || day <= t); });
    if (cover) return { state: 'here', reason: '' };
    var last = rs.slice().sort(function (a, b) { return ymd(b.to_date).localeCompare(ymd(a.to_date)); })[0];
    return { state: 'gone', reason: String((last && last.source) || '') };
  }

  /**
   * Waiting rows of the person signed in (queued for approval, or kept on the device) laid over the tables, so a change
   * they made shows at once. pending: [{ table: 'occupancy'|'subject_status'|..., fields: {...} }]. Returns a new tables
   * object; the given one is not changed.
   */
  function overlay(T, pending) {
    if (!pending || !pending.length) return T;
    var out = {};
    Object.keys(T || {}).forEach(function (k) { out[k] = T[k]; });
    pending.forEach(function (p) {
      if (!p || !p.table || !p.fields) return;
      var k = p.table === 'occupancy_out' ? 'occupancy' : p.table;
      out[k] = (out[k] || []).concat([p.fields]);
    });
    return out;
  }

  return { subjectOn: subjectOn, goneOn: goneOn, itemOn: itemOn, statusOn: statusOn, occupancyOn: occupancyOn, rowSays: rowSays, overlay: overlay, AWAY_STATE: AWAY_STATE };
}));
