/*!
 * CDItems (More -> Items), owner page. ITEMS, 14 Nov 2026 (decision 13 Nov option A).
 * The owner's numbered list of things that get tested (plug-in appliances, fire extinguishers, smoke alarms,
 * thermometers...): add, move room, archive (dead or failed), record a test with readings and evidence, and export
 * a report (CSV, or a print page saved as PDF). Nothing here names a kind, a test, a limit or an interval: kinds are
 * BLD-item_kinds rows, tests are BLD-check_type rows (target item, item_kind), measured values are BLD-readings rows
 * (kind from BLD-reading_kinds, linked to the test by a links row reading_for_job; judged by the BLD-reading_limits row in
 * force on the day: TEMPS, OV11 14 Nov), other answers are BLD-check_field / BLD-check_value rows, the room is a shared
 * BLD-links row (role placed_in, set by rule rows link_kind.<role>; STAFF owns links and its link_add / link_end saves), proof photos and
 * certificates are BLD-files rows joined by links (evidence, certificate, main; DOGCARD's file_add), in use / archived is
 * a BLD-requirement row (need_type item.in_use), "due soon" is the test's own due_soon_days (its check_type row), else
 * the rule row items.due_soon_days. Status is worked out on
 * read, never stored.
 * Works in a browser (window.CDItems) and in Node (module.exports) so the maths can be tested.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CDItems = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function hn(t, o) { return typeof BLDShowNote !== 'undefined' ? BLDShowNote.human(t, o) : String(t == null ? '' : t); }   // what a person typed (staff/lib/show-note.js)

  var FILES = ['BLD-items.csv', 'BLD-item_kinds.csv', 'BLD-links.csv', 'BLD-check_field.csv', 'BLD-check_value.csv',
    'BLD-readings.csv', 'BLD-reading_kinds.csv', 'BLD-reading_limits.csv', 'BLD-files.csv'];
  var NEED = 'item.in_use', PLACE = 'placed_in', LINKS = 'BLD-links.csv';
  var PLACES = [PLACE, 'item_placed_in'];   // one of the two survives when STAFF and TEMPS settle the kind row
  // order best to worst (the owner 9 Nov): filters and sorts run All, In date ... Overdue, Archived last
  var RANK = { ok: 0, none: 1, soon: 2, due: 3, fail: 4, expired: 5 };
  var WORD = { ok: 'In date', none: 'No test set', soon: 'Due soon', due: 'Overdue', fail: 'Failed', expired: 'Expired' };
  var PILL = { ok: 'itm-g', none: '', soon: 'w', due: 'no', fail: 'no', expired: 'no' };
  var S = { filter: 'all', q: '', open: '', form: '', msg: '', busy: false, ticks: {}, retry: {}, fileNo: {}, gal: '' };

  function rows(T, f) { return (T && T[f]) || []; }
  function t(x) { return String(x == null ? '' : x).trim(); }
  function addDays(ymd, n) {
    var p = String(ymd).split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }
  function day(x) { return t(x).slice(0, 10); }
  /** A typed number as stored: a decimal comma (0,09: much of Europe) becomes a point; spaces go. '' if not a number. */
  function num(x) {
    var s0 = t(x).replace(/\s/g, '');
    if (/^-?\d+,\d+$/.test(s0)) s0 = s0.replace(',', '.');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(s0) ? s0 : '';
  }

  /** Items as the owner sees them now: one per first row id, showing its latest change. */
  function current(T) {
    var first = {}, out = [];
    rows(T, 'BLD-items.csv').forEach(function (r) {
      var key = t(r.corrects_id) || r.id;
      var have = first[key];
      if (!have) { first[key] = { id: key, row: r, firstAt: r.created_at || '' }; out.push(first[key]); return; }
      if (t(r.corrects_id) && t(r.created_at) >= t(have.row.created_at)) have.row = r;
      if (!t(r.corrects_id)) { have.firstAt = r.created_at || have.firstAt; if (!t(have.row.corrects_id)) have.row = r; }
    });
    return out.map(function (x) { return Object.assign({}, x.row, { id: x.id, first_at: x.firstAt }); });
  }

  /** In use on a day: no item.in_use rows = always (S4.15); else a row must cover the day. */
  function inUse(T, id, on) {
    var rs = rows(T, 'BLD-requirement.csv').filter(function (r) { return r.need_type === NEED && (r.target_table === 'items' || r.target_table === 'item') && r.target_id === id; });
    if (!rs.length) return { yes: true, row: null };
    var cover = rs.filter(function (r) { return t(r.from_date) <= on && (!t(r.to_date) || t(r.to_date) >= on); })[0];
    if (cover) return { yes: true, row: cover };
    var last = rs.slice().sort(function (a, b) { return t(b.to_date).localeCompare(t(a.to_date)); })[0];
    return { yes: false, row: last };
  }

  /* Shared links (STAFF, PR 563): from_table/from_id -> to_table/to_id, role, from_date/to_date. Table words are
     compared without a plural s, so check_log and check_logs are the same table until the rename sitting. */
  function tbl(x) { return t(x).replace(/s$/, ''); }
  function lk(l) { return t(l.role); }
  function live(l, on) { return t(l.from_date) <= on && (!t(l.to_date) || t(l.to_date) >= on); }
  function linksFrom(T, fromTable, fromId, kinds, on) {
    return rows(T, LINKS).filter(function (l) {
      return tbl(l.from_table) === tbl(fromTable) && l.from_id === fromId && kinds.indexOf(lk(l)) >= 0 && (!on || live(l, on));
    }).sort(function (a, b) { return (+a.sort || 0) - (+b.sort || 0) || t(a.from_date).localeCompare(t(b.from_date)); });
  }
  /** The room on a day: the latest placed_in link starting on or before it; a to_date ends it. */
  function placeOn(T, id, on) {
    var r = linksFrom(T, 'items', id, PLACES).filter(function (l) { return t(l.from_date) <= on; })
      .sort(function (a, b) { return t(b.from_date).localeCompare(t(a.from_date)); })[0];
    return r && live(r, on) ? r : null;
  }
  /** Files joined to a record by the given link kinds (newest last), as {href, label}. */
  function filesFor(T, fromTable, fromId, kinds) {
    var byId = {};
    rows(T, 'BLD-files.csv').forEach(function (f) { byId[f.id] = f; });
    return linksFrom(T, fromTable, fromId, kinds).filter(function (l) { return tbl(l.to_table) === 'file' && byId[l.to_id] && !t(l.to_date); })
      .map(function (l) { var f = byId[l.to_id]; return { id: t(f.drive_file_id), on: day(f.taken_on || f.set_on), href: fileHref(f.drive_file_id || f.url), label: lk(l) === 'certificate' ? 'Certificate' : f.mime === 'application/pdf' ? 'PDF' : 'Photo' }; });
  }

  /** Test rows in force on a day for an item kind: latest effective_from per type_key, active, target item. */
  function testsFor(T, kindKey, on) {
    var latest = {};
    rows(T, 'BLD-check_type.csv').forEach(function (r) {
      if (!t(r.effective_from) || r.effective_from > on) return;
      if (!latest[r.type_key] || r.effective_from > latest[r.type_key].effective_from) latest[r.type_key] = r;
    });
    return Object.keys(latest).map(function (k) { return latest[k]; }).filter(function (r) {
      return r.target === 'item' && r.active !== 'false' && (!t(r.item_kind) || r.item_kind === kindKey);
    }).sort(function (a, b) { return t(a.label).localeCompare(t(b.label)); });
  }
  /** The version of a test (by type_key) in force on a day. */
  function typeOn(T, key, on) {
    var best = null;
    rows(T, 'BLD-check_type.csv').forEach(function (r) { if (r.type_key === key && t(r.effective_from) && r.effective_from <= on && (!best || r.effective_from > best.effective_from)) best = r; });
    return best;
  }
  /** Questions (readings) of a test in force on a day, in order. */
  function fieldsOn(T, key, on) {
    var now = {};
    rows(T, 'BLD-check_field.csv').forEach(function (r) {
      if (r.type_key !== key || !t(r.effective_from) || r.effective_from > on) return;
      if (!now[r.field_key] || r.effective_from > now[r.field_key].effective_from) now[r.field_key] = r;
    });
    return Object.keys(now).map(function (k) { return now[k]; }).filter(function (r) { return r.active !== 'false'; })
      .sort(function (a, b) { return (+a.sort || 0) - (+b.sort || 0) || t(a.label).localeCompare(t(b.label)); });
  }
  /** Reading kinds a test measures: reading_kinds rows linked to it (reading_for_job, to the type_key or any of its row ids). */
  function readingKindsFor(T, key, on) {
    var ids = {}, kinds = {};
    rows(T, 'BLD-check_type.csv').forEach(function (r) { if (r.type_key === key) ids[r.id] = 1; });
    ids[key] = 1;
    rows(T, 'BLD-reading_kinds.csv').forEach(function (k) { kinds[k.id] = k; });
    return rows(T, LINKS).filter(function (l) {
      return tbl(l.from_table) === 'reading_kind' && lk(l) === 'reading_for_job' && tbl(l.to_table) === 'check_type' && ids[l.to_id] && live(l, on) && kinds[l.from_id];
    }).sort(function (a, b) { return (+a.sort || 0) - (+b.sort || 0); }).map(function (l) { return kinds[l.from_id]; });
  }
  /** The reading_limits row in force on a day for a kind: the item's own row beats its kind's, which beats an unscoped one. */
  function limitOn(T, kindId, it, on) {
    var best = null, bestRank = -1;
    rows(T, 'BLD-reading_limits.csv').forEach(function (r) {
      if (r.kind_id !== kindId || !t(r.from_date) || r.from_date > on || (t(r.to_date) && r.to_date < on)) return;
      var st = tbl(r.scope_table), rank = !st ? 0 : st === 'item_kind' && it && (r.scope_id === it.kind_key) ? 1 : st === 'item' && it && r.scope_id === it.id ? 2 : -1;
      if (rank < 0) return;
      if (rank > bestRank || (rank === bestRank && r.from_date > best.from_date)) { best = r; bestRank = rank; }
    });
    return best;
  }
  /** Is a number inside a limit row (low / high, either blank)? null = no limit or not a number. */
  function inLimit(f, v) {
    f = f || {};
    var n = num(v) === '' ? NaN : parseFloat(num(v)), lo = t(f.low), hi = t(f.high);
    if (isNaN(n) || (lo === '' && hi === '')) return null;
    return (lo === '' || n >= parseFloat(lo)) && (hi === '' || n <= parseFloat(hi));
  }

  /** Records for one item, newest first; a corrected record gives way to its correction. Each record's values are its
      check_value answers and its readings rows, as {key, label, value, unit, inr} (inr false = outside the limit). */
  function records(T, id, kindKey) {
    var byType = {}, replaced = {}, vals = {}, rds = {}, rkind = {}, it = { id: id, kind_key: kindKey || '' };
    rows(T, 'BLD-check_type.csv').forEach(function (r) { byType[r.id] = r; });
    rows(T, 'BLD-check_log.csv').forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = true; });
    rows(T, 'BLD-check_value.csv').forEach(function (v) { (vals[v.check_log_id] = vals[v.check_log_id] || []).push(v); });
    rows(T, 'BLD-reading_kinds.csv').forEach(function (k) { rkind[k.id] = k; });
    var rrep = {}; rows(T, 'BLD-readings.csv').forEach(function (r) { if (r.corrects_id) rrep[r.corrects_id] = true; });
    rows(T, 'BLD-readings.csv').forEach(function (r) { if (t(r.check_log_id) && !rrep[r.id]) (rds[r.check_log_id] = rds[r.check_log_id] || []).push(r); });
    return rows(T, 'BLD-check_log.csv').filter(function (l) { return l.item_id === id && !replaced[l.id] && byType[l.check_type_id]; })
      .map(function (l) {
        var ty = byType[l.check_type_id], on = day(l.happened_at || l.taken_at), fs = {};
        fieldsOn(T, ty.type_key, on).forEach(function (f) { fs[f.field_key] = f; });
        var values = (vals[l.id] || []).map(function (v) { return { key: v.field_key, label: (fs[v.field_key] || {}).label || v.field_key, value: v.value, unit: '', inr: null }; })
          .concat((rds[l.id] || []).map(function (r) {
            var k = rkind[r.kind_id] || {}, inr = r.in_range === 'false' ? false : r.in_range === 'true' ? true : inLimit(limitOn(T, r.kind_id, it, on), r.value);
            return { key: k.kind_key || r.kind_id, label: k.label || k.kind_key || 'Reading', value: r.value, unit: r.unit_id || k.unit_id || '', inr: inr };
          }));
        var files = filesFor(T, 'check_logs', l.id, ['evidence', 'certificate']);
        if (t(l.photo)) files.unshift({ href: fileHref(l.photo), label: 'Evidence' });
        return { id: l.id, on: on, type: ty, outcome: l.outcome, note: l.note || '', by: l.taken_by || '', files: files, values: values };
      })
      .sort(function (a, b) { return b.on.localeCompare(a.on); });
  }

  function dueSoonDays(T, on) { return ruleDays(T, on, 'items.due_soon_days'); }
  /* PER TEST (owner 4 Dec 2026: "a setting in the item in the app, not a code decision"). The test's own due_soon_days, on
     its check_type row in force, is its due-soon window: shared by every item of that kind. Blank: items.due_soon_days.
     0: never amber for that test. The expiry date always keeps items.due_soon_days. */
  function testSoon(ty, soon) {
    var own = t(ty && ty.due_soon_days);
    if (own === '') return soon;
    var n = parseInt(own, 10);
    return isNaN(n) || n < 0 ? soon : n;
  }
  /** A whole-number rule row in force on a day (latest effective_from on or before it); null when there is none. */
  function ruleDays(T, on, key) {
    var best = null;
    rows(T, 'BLD-breeding_rule.csv').forEach(function (r) {
      var k = r.rule_key || r.key || r.rule || '';
      if (k !== key) return;
      var f = t(r.effective_from || r.from_date);
      if (f && f > on) return;
      if (t(r.to_date) && t(r.to_date) < on) return;
      if (!best || f >= t(best.effective_from || best.from_date)) best = r;
    });
    var n = best ? parseInt(best.value, 10) : NaN;
    return isNaN(n) ? null : n;   // no row = no amber (nothing invented)
  }

  /** Status of one item on a day: worst of each test and the expiry date. */
  function status(T, it, on) {
    var soon = dueSoonDays(T, on), recs = records(T, it.id, it.kind_key), lines = [];
    testsFor(T, it.kind_key, on).forEach(function (ty) {
      var mine = recs.filter(function (r) { return r.type.type_key === ty.type_key && r.outcome !== 'note'; });
      var last = mine[0], pass = mine.filter(function (r) { return r.outcome === 'ok'; })[0];
      var every = parseInt((pass ? typeOn(T, ty.type_key, pass.on) || ty : ty).every_days, 10);
      var next = pass && !isNaN(every) ? addDays(pass.on, every) : '';
      var st, win;
      if (last && last.outcome === 'concern') st = 'fail';
      else if (!pass) st = isNaN(parseInt(ty.every_days, 10)) ? 'none' : 'due';
      else if (!next) st = 'ok';
      else if (next < on) st = 'due';
      else if ((win = testSoon(ty, soon)) !== null && win > 0 && addDays(on, win) >= next) st = 'soon';
      else st = 'ok';
      lines.push({ key: ty.type_key, label: ty.label, sop: ty.sop || '', last: last ? last.on : '', next: next, st: st, own: t(ty.due_soon_days) });
    });
    var exp = t(it.expires_on), est = '';
    if (exp) est = exp < on ? 'expired' : (soon !== null && addDays(on, soon) >= exp ? 'soon' : 'ok');
    var worst = lines.map(function (l) { return l.st; }).concat(est ? [est] : []).reduce(function (a, b) { return RANK[b] > RANK[a] ? b : a; }, lines.length || est ? 'ok' : 'none');
    var nexts = lines.map(function (l) { return l.next; }).concat(exp ? [exp] : []).filter(Boolean).sort();
    // which tests were never done (16 Nov 2026: an extinguisher with a service but no monthly look said "never tested")
    var never = lines.filter(function (l) { return !l.last && l.st === 'due'; }).map(function (l) { return l.label; });
    var all = never.length && never.length === lines.length;
    return { st: worst, lines: lines, next: nexts[0] || '', never: all ? true : never.length ? never : false, expiry: est, soon: soon };
  }

  /** Every item with its kind, room, use and status on a day, best to worst. */
  function list(T, on) {
    var kinds = {};
    rows(T, 'BLD-item_kinds.csv').forEach(function (k) { if (!kinds[k.kind_key] || t(k.set_on) >= t(kinds[k.kind_key].set_on)) kinds[k.kind_key] = k; });
    var areas = {};
    rows(T, 'BLD-area.csv').forEach(function (a) { areas[a.id] = a; });
    return current(T).map(function (it) {
      var use = inUse(T, it.id, on), pl = placeOn(T, it.id, on), a = pl ? areas[pl.to_id] : null;
      return { it: it, kind: kinds[it.kind_key] ? kinds[it.kind_key].label : it.kind_key, place: pl ? (a ? (a.code || a.name || a.id) : pl.to_id) : '', placeRow: pl,
        archived: !use.yes, useRow: use.row, s: use.yes ? status(T, it, on) : { st: 'none', lines: [], next: '' } };
    }).sort(function (a, b) {
      return (a.archived - b.archived) || (RANK[a.s.st] - RANK[b.s.st]) || t(a.kind).localeCompare(t(b.kind)) || t(a.it.item_no).localeCompare(t(b.it.item_no), undefined, { numeric: true });
    });
  }

  function filtered(all) {
    var q = S.q.toLowerCase();
    return all.filter(function (x) {
      if (S.filter === 'archived') { if (!x.archived) return false; }
      else if (x.archived) return false;
      if (S.filter === 'ok' && x.s.st !== 'ok') return false;
      if (S.filter === 'soon' && x.s.st !== 'soon') return false;
      if (S.filter === 'due' && !(x.s.st === 'due' || x.s.st === 'fail' || x.s.st === 'expired')) return false;
      if (!q) return true;
      return [x.it.item_no, x.it.name, x.kind, x.place, x.it.make, x.it.model, x.it.serial_no, x.it.size].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }

  /** CSV (owner export): one line per item and test, the same layout the import reads. */
  function csv(T, on) {
    var q = function (x) { x = String(x == null ? '' : x); return /[",\n]/.test(x) || /^[=+\-@]/.test(x) ? '"' + (/^[=+\-@]/.test(x) ? "'" : '') + x.replace(/"/g, '""') + '"' : x; };
    var out = [['item_no', 'name', 'kind', 'room', 'size', 'made_on', 'expires_on', 'status', 'archived', 'test', 'last', 'next', 'test_status', 'readings'].join(',')];
    list(T, on).forEach(function (x) {
      var base = [x.it.item_no, x.it.name, x.kind, x.place, x.it.size, x.it.made_on, x.it.expires_on, WORD[x.s.st], x.archived ? 'yes' : ''];
      var lines = x.s.lines.length ? x.s.lines : [null];
      lines.forEach(function (l) {
        var rec = l ? records(T, x.it.id, x.it.kind_key).filter(function (r) { return r.type.type_key === l.key; })[0] : null;
        var rd = rec ? rec.values.map(function (v) { return v.key + '=' + v.value + (v.unit ? ' ' + v.unit : '') + (v.inr === false ? ' (outside)' : ''); }).join('; ') : '';
        out.push(base.concat(l ? [l.label, l.last, l.next, WORD[l.st], rd] : ['', '', '', '', '']).map(q).join(','));
      });
    });
    return out.join('\r\n') + '\r\n';
  }

  /** Test history CSV (More > Import & export): one line per test record, every item, newest first within each item. */
  function history(T, on) {
    var q = function (x) { x = String(x == null ? '' : x); if (/^[=+\-@\t]/.test(x)) x = "'" + x; return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    var out = [['item_no', 'name', 'kind', 'room', 'archived', 'test', 'done_on', 'outcome', 'readings', 'note', 'by'].join(',')];
    list(T, on).forEach(function (x) {
      var base = [x.it.item_no, x.it.name, x.kind, x.place, x.archived ? 'yes' : ''];
      var recs = records(T, x.it.id, x.it.kind_key);
      if (!recs.length) out.push(base.concat(['', '', '', '', '', '']).map(q).join(','));   // never tested: still listed
      recs.forEach(function (r) {
        var rd = r.values.map(function (v) { return v.key + '=' + v.value + (v.unit ? ' ' + v.unit : '') + (v.inr === false ? ' (outside)' : ''); }).join('; ');
        out.push(base.concat([r.type.label || r.type.type_key, r.on, r.outcome, rd, r.note, r.by]).map(q).join(','));
      });
    });
    return out.join('\r\n') + '\r\n';
  }

  /* ------------------------------------------------------------------ drawing */
  var I = {   // Tabler outline paths
    item: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
    plus: 'M12 5v14M5 12h14', archive: 'M3 4h18v4H3zM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4',
    test: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6v4H9zM9 14l2 2l4-4',
    report: 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 17h6M9 13h6',
    csv: 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM12 11v6M9 14l3 3l3-3',
    place: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 10m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    tick: 'M5 12l5 5L20 7',
    camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z'
  };
  function ic(k, cls) { return '<svg class="ti' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + I[k] + '"/></svg>'; }
  (function () {
    if (typeof document === 'undefined' || document.getElementById('itm-css')) return;
    var st = document.createElement('style'); st.id = 'itm-css';
    st.textContent = [
      '.itm-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0}.itm-bar input[type=search]{flex:1;min-width:160px;min-height:40px}',
      '.itm-f{all:unset;cursor:pointer;padding:6px 10px;border:1px solid var(--line);border-radius:999px;font-size:var(--fs-small)}#main .itm-f:hover{background:var(--hov)}.itm-f[aria-pressed=true]{font-weight:600;background:var(--sel-fill);outline:1px solid var(--sel-bd);outline-offset:-1px;box-shadow:inset var(--sel-side-w) 0 0 var(--hc-bar)}',
      '.itm-row{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:8px;align-items:center;width:100%;padding:8px 10px;border-left:3px solid var(--ljr-2-icon);border-bottom:1px solid var(--line)}#main .itm-row:hover{background:var(--hov)}',
      '.itm-row b{min-width:56px}.itm-row span.mut{flex:1}.ti{width:20px;height:20px;flex:none}.ti.c2{color:var(--ljr-2-icon)}',
      '.itm-btns{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.itm-btns .btn{display:inline-flex;gap:6px;align-items:center}',
      '.itm-form{display:grid;gap:8px;max-width:520px;margin:8px 0}.itm-form label{display:grid;gap:2px;font-size:var(--fs-small);color:var(--muted)}.itm-form input,.itm-form select{min-height:40px;color:var(--ink)}',
      '.itm-lim{font-size:var(--fs-small)}.itm-lim.ok{color:var(--ljr-5-icon)}.itm-lim.no{color:var(--ljr-2-icon);font-weight:600}',
      '.itm-tick{color:var(--ljr-5-icon);font-weight:600}.pill.itm-g{border-color:var(--ljr-5-text)}',
      '.itm-row{flex-wrap:wrap}.itm-row>span:nth-child(2){flex:1 1 140px}.itm-row span.mut{flex:1 1 160px}.itm-row .pill{margin-left:auto}',
      '.itm-form input[type=file]{min-height:44px;padding:6px 0}',
      '.itm-proof{border:0;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.itm-proof legend{padding:0;margin-bottom:2px;font-size:var(--fs-small);color:var(--muted)}',
      '.itm-li{display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding-left:6px}.itm-li .itm-row{border-bottom:0;flex:1 1 auto;min-width:0}',
      '.itm-gal{padding:0 10px 8px}.itm-head{display:flex;gap:10px;align-items:center}',
      '.itm-form .itm-proof label.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;color:var(--ink);cursor:pointer}.itm-proof label.btn:focus-within{outline:2px solid var(--ink)}'
    ].join('\n');
    document.head.appendChild(st);
  }());

  /* Photos (1 Dec 2026): the item's main photo as a small thumbnail that opens its gallery, or "Add photo" with none.
     Both come from the hub (v.photos: the dog card gallery with table 'items'); without it nothing is drawn. */
  function thumb(v, id) { return v.photos ? v.photos.thumb(id) : ''; }
  function gallery(v, id) { return v.photos && S.gal === id ? '<div class="itm-gal">' + v.photos.gallery(id, true) + '</div>' : ''; }

  function pill(st) { return '<span class="pill ' + (PILL[st] || '') + '">' + WORD[st] + '</span>'; }

  function page(v) {
    var e = v.esc, on = v.today, all = list(v.T, on);
    if (!rows(v.T, 'BLD-item_kinds.csv').length && !rows(v.T, 'BLD-items.csv').length) {
      return '<section class="card" id="itmPage"><h2 class="adm-h">' + ic('item', 'c2') + 'Items</h2><p class="mut">No items yet.</p></section>';
    }
    if (S.open) return cardHtml(v, all.filter(function (x) { return x.it.id === S.open; })[0]);
    var counts = { all: 0, ok: 0, soon: 0, due: 0, archived: 0 };
    all.forEach(function (x) { if (x.archived) { counts.archived++; return; } counts.all++; if (x.s.st === 'ok') counts.ok++; else if (x.s.st === 'soon') counts.soon++; else if (x.s.st === 'due' || x.s.st === 'fail' || x.s.st === 'expired') counts.due++; });
    var shown = filtered(all), byKind = {};
    shown.forEach(function (x) { (byKind[x.kind] = byKind[x.kind] || []).push(x); });
    var h = '<section class="card" id="itmPage"><h2 class="adm-h">' + ic('item', 'c2') + 'Items</h2>'
      + '<div class="itm-btns"><button type="button" class="btn" data-itm-form="add">' + ic('plus') + 'Add</button>'
      + '<button type="button" class="btn" data-itm-report="print">' + ic('report') + 'Report</button>'
      + '<button type="button" class="btn" data-itm-report="csv">' + ic('csv') + 'CSV</button></div>'
      + (S.form === 'add' ? addForm(v) : '') + stat(e)
      + '<div class="itm-bar" role="group" aria-label="Show">'
      + [['all', 'All'], ['ok', 'In date'], ['soon', 'Due soon'], ['due', 'Overdue'], ['archived', 'Archived']].map(function (f) {
        return '<button type="button" class="itm-f" data-itm-filter="' + f[0] + '" aria-pressed="' + (S.filter === f[0]) + '">' + f[1] + ' ' + counts[f[0]] + '</button>';
      }).join('') + '<input type="search" data-itm-q placeholder="Search" aria-label="Search items" value="' + e(S.q) + '"></div>';
    Object.keys(byKind).forEach(function (k) {
      var xs = byKind[k], bad = xs.filter(function (x) { return RANK[x.s.st] >= RANK.due; }).length;
      h += '<details class="compfold" open><summary><h3>' + e(k) + ' <span class="mut">' + xs.length + '</span>' + (bad ? ' <span class="pill no">' + bad + '</span>' : '') + '</h3></summary>'
        + xs.map(function (x) {
          return '<div class="itm-li" data-itm="' + e(x.it.id) + '">' + thumb(v, x.it.id) + '<button type="button" class="itm-row" data-itm-open="' + e(x.it.id) + '"><b>' + e(x.it.item_no) + '</b><span>' + e(x.it.name) + (x.it.size ? ' · ' + e(x.it.size) : '') + '</span>'
            + '<span class="mut">' + e(x.place || 'no room') + (x.s.never === true ? ' · never tested' : (x.s.never ? ' · ' + x.s.never.map(e).join(', ') + ' never done' : '') + (x.s.next ? (x.s.next < v.today ? ' · Overdue since ' : ' · next ') + e(v.dmy(x.s.next)) : '')) + '</span>'
            + (x.archived ? '<span class="pill">Archived</span>' : pill(x.s.st)) + (S.ticks[x.it.id] ? '<span class="itm-tick" aria-label="saved">' + ic('tick') + '</span>' : '') + '</button></div>' + gallery(v, x.it.id);
        }).join('') + '</details>';
    });
    if (!shown.length) h += '<p class="mut">None.</p>';
    return h + '</section>';
  }

  function kindOptions(v, sel) {
    var seen = {};
    return rows(v.T, 'BLD-item_kinds.csv').filter(function (k) { if (seen[k.kind_key]) return false; seen[k.kind_key] = 1; return true; })
      .map(function (k) { return '<option value="' + v.esc(k.kind_key) + '"' + (k.kind_key === sel ? ' selected' : '') + '>' + v.esc(k.label) + '</option>'; }).join('');
  }
  // every room (cabins, corridors, site rooms) in its group, sorted by the group's order then code, so a moved item finds its new room fast
  // A room is offered while it is in use today (room.in_use rows; a room with none is in use) or while a room.items row
  // says it holds items only (site rooms kept off dog rounds). Retired rooms (in use ended) drop out; the item's own room stays.
  function roomOpen(T, id, on) {
    var req = rows(T, 'BLD-requirement.csv');
    var cover = function (need, absent) {
      var rs = req.filter(function (r) { return r.need_type === need && r.target_table === 'area' && t(r.target_id) === id; });
      if (!rs.length) return absent;
      return rs.some(function (r) { var f = day(r.from_date), to = day(r.to_date); return (!f || f <= on) && (!to || on <= to); });
    };
    return cover('room.in_use', true) || cover('room.items', false);
  }
  function areaOptions(v, sel, noBlank) {
    var e = v.esc, groups = {}, order = [];
    rows(v.T, 'BLD-area.csv').filter(function (a) { return a.id === sel || roomOpen(v.T, a.id, v.today); }).slice().sort(function (a, b) {
      return (Number(a.group_sort) || 0) - (Number(b.group_sort) || 0) || t(a.grouping).localeCompare(t(b.grouping)) || t(a.code || a.name).localeCompare(t(b.code || b.name), undefined, { numeric: true });
    }).forEach(function (a) { var g = t(a.grouping); if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(a); });
    return (noBlank ? '<option value="">Pick a room</option>' : '<option value="">No room</option>') + order.map(function (g) {
      var o = groups[g].map(function (a) { return '<option value="' + e(a.id) + '"' + (a.id === sel ? ' selected' : '') + '>' + e(a.code || a.name || a.id) + '</option>'; }).join('');
      return g ? '<optgroup label="' + e(g) + '">' + o + '</optgroup>' : o;
    }).join('');
  }
  function addForm(v, it) {
    var e = v.esc; it = it || {};
    return '<form class="itm-form" data-itm-save="' + (it.id ? 'edit' : 'add') + '">'
      + '<label>Number<input name="item_no" required value="' + e(it.item_no || '') + '"></label>'
      + '<label>Name<input name="name" required value="' + e(it.name || '') + '"></label>'
      + '<label>Kind<select name="kind_key" required>' + kindOptions(v, it.kind_key) + '</select></label>'
      + (it.id ? '' : '<label>Room<select name="area_id">' + areaOptions(v, '') + '</select></label><label>In use from<input type="date" name="from_date" value="' + e(v.today) + '"></label>')
      + '<label>Size<input name="size" value="' + e(it.size || '') + '" placeholder="e.g. 2.2 kg"></label>'
      + '<label>Make<input name="make" value="' + e(it.make || '') + '"></label><label>Model<input name="model" value="' + e(it.model || '') + '"></label>'
      + '<label>Serial<input name="serial_no" value="' + e(it.serial_no || '') + '"></label>'
      + '<label>Made<input type="date" name="made_on" value="' + e(it.made_on || '') + '"></label><label>Expiry<input type="date" name="expires_on" value="' + e(it.expires_on || '') + '"></label>'
      + proofPick(v, 'Photo')
      + '<label>or a link to it<input name="link" placeholder="https://"></label>'
      + '<label>Note<input name="note" value="' + e(it.note || '') + '"></label>'
      + '<div class="itm-btns"><button type="submit" class="btn yes">Save</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
  }

  function cardHtml(v, x) {
    var e = v.esc;
    if (!x) { S.open = ''; return page(v); }
    var it = x.it, recs = records(v.T, it.id, it.kind_key), pics = filesFor(v.T, 'items', it.id, ['main']);
    var h = '<section class="card" id="itmCard"><p><button type="button" class="btn" data-itm-open="">Items</button></p>'
      + (v.photos ? '<div class="itm-head">' + thumb(v, it.id) + (v.photos.edit ? v.photos.edit(it.id) : '') + '</div>' + gallery(v, it.id) : '')
      + '<h2 class="adm-h">' + ic('item', 'c2') + e(it.item_no) + ' ' + e(it.name) + ' ' + (x.archived ? '<span class="pill">Archived</span>' : pill(x.s.st)) + (S.ticks[it.id] ? ' <span class="itm-tick" aria-label="saved">' + ic('tick') + '</span>' : '') + '</h2>'
      + '<p class="mut">' + [x.kind, it.size, it.make, it.model, it.serial_no ? 'serial ' + it.serial_no : ''].filter(Boolean).map(e).join(' · ') + '</p>'
      + '<p>' + ic('place') + ' ' + e(x.place || 'No room') + (x.placeRow ? ' <span class="mut">since ' + e(v.dmy(x.placeRow.from_date)) + '</span>' : '') + '</p>'
      + (it.made_on || it.expires_on ? '<p class="mut">' + (it.made_on ? 'Made ' + e(v.dmy(it.made_on)) + ' ' : '') + (it.expires_on ? 'Expiry ' + e(v.dmy(it.expires_on)) : '') + '</p>' : '')
      + (pics.length || it.photo ? '<p><a href="' + e(pics.length ? pics[pics.length - 1].href : fileHref(it.photo)) + '" target="_blank" rel="noopener">Photo</a>' + (pics.length && pics[pics.length - 1].on ? ' <span class="mut">' + e(v.dmy(pics[pics.length - 1].on)) + '</span>' : '') + '</p>' : '')
      + (x.archived && x.useRow ? '<p class="mut">Last in use ' + e(v.dmy(x.useRow.to_date)) + (x.useRow.source ? ': ' + e(BLDDisplay.hideSource(x.useRow.source)) : '') + '</p>' : '')
      + stat(e);
    if (!x.archived) {
      h += '<div class="itm-btns"><button type="button" class="btn" data-itm-form="photo">' + ic('camera') + 'Photo</button>' + x.s.lines.map(function (l) { return '<button type="button" class="btn" data-itm-form="test:' + e(l.key) + '">' + ic('test') + e(l.label) + '</button>'; }).join('')
        + '<button type="button" class="btn" data-itm-form="move">' + ic('place') + 'Move</button>'
        + '<button type="button" class="btn" data-itm-form="edit">Edit</button>'
        + '<button type="button" class="btn" data-itm-form="archive">' + ic('archive') + 'Archive</button></div>';
    }
    if (S.form.indexOf('test:') === 0) h += testForm(v, it, S.form.slice(5));
    else if (S.form === 'move') h += '<form class="itm-form" data-itm-save="move"><p class="mut">Now: ' + e(x.place || 'no room') + (x.placeRow ? ' since ' + e(v.dmy(x.placeRow.from_date)) : '') + '</p><label>Move to<select name="area_id" required>' + areaOptions(v, '', true) + '</select></label><label>From<input type="date" name="from_date" required value="' + e(v.today) + '"></label><div class="itm-btns"><button type="submit" class="btn yes">Save</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
    else if (S.form === 'archive') h += '<form class="itm-form" data-itm-save="archive"><label>Out of use from<input type="date" name="out_on" required value="' + e(v.today) + '" max="' + e(v.today) + '"></label><label>Why<select name="why"><option>Dead</option><option>Failed test</option><option>Replaced</option><option>Gone</option><option>Other</option></select></label><label>Note<input name="note"></label>' + proofPick(v, 'Proof (optional): a photo or PDF, e.g. the failed test') + '<div class="itm-btns"><button type="submit" class="btn yes">Archive</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
    else if (S.form === 'edit') h += addForm(v, it);
    // one tap for a photo and its date, any item (the owner 18 Nov 2026); saves the file and its link only, never an item change
    else if (S.form === 'photo') h += '<form class="itm-form" data-itm-save="photo">' + proofPick(v, 'Photo') + '<label>Date taken<input type="date" name="on" required value="' + e(v.today) + '" max="' + e(v.today) + '"></label><div class="itm-btns"><button type="submit" class="btn yes">Save</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
    if (x.s.lines.length) {
      h += '<h3>Tests</h3><table><thead><tr><th>test</th><th>last</th><th>next</th><th></th></tr></thead><tbody>' + x.s.lines.map(function (l) {
        return '<tr><td>' + e(l.label) + '</td><td>' + e(l.last ? v.dmy(l.last) : '—') + '</td><td>' + e(l.next ? v.dmy(l.next) : '—') + '</td><td>' + pill(l.st) + '</td></tr>';
      }).join('') + '</tbody></table>'
        // each test's due-soon window, under the table so it fits a phone (owner 4 Dec 2026)
        + '<div class="itm-soon">' + x.s.lines.map(function (l) {
          return '<div class="dcs-row" data-itm-soon="' + e(l.key) + '"><b>' + e(l.label) + '</b><span class="mut">Due soon: ' + e(soonWords(l.own, x.s.soon)) + '</span>'
            + (x.archived ? '' : '<button type="button" class="btn" data-itm-form="soon:' + e(l.key) + '" aria-label="' + e('Change due soon: ' + l.label) + '">Change</button>') + '</div>';
        }).join('') + '</div>';
      if (S.form.indexOf('soon:') === 0) h += soonForm(v, x, S.form.slice(5));
    }
    h += '<h3>Records</h3>' + (recs.length ? recs.map(function (r) {
      return '<div class="dcs-row"><span class="mut">' + e(v.dmy(r.on)) + '</span><b>' + e(r.type.label) + '</b>' + (r.outcome === 'ok' ? '<span class="pill itm-g">Pass</span>' : r.outcome === 'concern' ? '<span class="pill no">Fail</span>' : '<span class="pill">' + e(r.outcome) + '</span>')
        + r.values.map(function (val) { return '<span class="mut">' + e(val.label) + ' ' + e(val.value) + (val.unit ? ' ' + e(val.unit) : '') + (val.inr === false ? ' <b class="itm-lim no">outside</b>' : '') + '</span>'; }).join('')
        + (S.retry[r.id] ? '<b class="itm-lim no">Values not all saved</b><button type="button" class="btn" data-itm-retry="' + e(r.id) + '">Retry</button>' : '')
        + (hn(r.note) ? '<span class="mut">' + e(hn(r.note)) + '</span>' : '') + r.files.map(function (f) { return '<a href="' + e(f.href) + '" target="_blank" rel="noopener">' + e(f.label) + '</a>'; }).join('') + '</div>';
    }).join('') : '<p class="mut">No records.</p>');
    return h + '</section>';
  }

  /* Due soon per test (owner 4 Dec 2026): what the Tests table says, and the form that changes it. The value is on the test
     (its check_type row), so it changes every item of that kind; a change is a new check_type row from today. */
  function soonWords(own, soon) {
    if (own === '') return soon === null ? 'not set' : soon + ' days before (general)';
    var n = parseInt(own, 10);
    return n === 0 ? 'never' : n + (n === 1 ? ' day' : ' days') + ' before';
  }
  function soonForm(v, x, key) {
    var e = v.esc, line = x.s.lines.filter(function (l) { return l.key === key; })[0] || { label: key, own: '' };
    return '<form class="itm-form" data-itm-save="soon" data-key="' + e(key) + '"><h3>Due soon: ' + e(line.label) + '</h3>'
      + '<p class="mut">Days before the next ' + e(line.label) + ' that it shows as due soon. This changes the test for every '
      + e(x.kind || 'item') + ', not only this one. Blank: the general setting' + (x.s.soon === null ? '' : ' (' + x.s.soon + ' days)') + '. 0: never shown as due soon.</p>'
      + '<label>Days before<input name="due_soon_days" type="number" inputmode="numeric" min="0" max="999" step="1" value="' + e(line.own) + '"></label>'
      + '<div class="itm-btns"><button type="submit" class="btn yes">Save</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
  }
  /* the check_type columns a new version copies from the row in force (set_at, set_by and the id are the save's own) */
  var TYPE_COPY = ['type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency',
    'active', 'note', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];

  function fileHref(p) { p = t(p); if (/^https:\/\//.test(p)) return p; return /^[A-Za-z0-9_\-]{20,}$/.test(p) ? 'https://drive.google.com/file/d/' + p + '/view' : '#'; }

  function testForm(v, it, key) {
    var e = v.esc, on = S.testOn || v.today, fs = fieldsOn(v.T, key, on), ty = typeOn(v.T, key, on) || {}, rks = readingKindsFor(v.T, key, on);
    return '<form class="itm-form" data-itm-save="test" data-key="' + e(key) + '"><h3>' + e(ty.label || key) + '</h3>'
      + '<label>Date<input type="date" name="on" required value="' + e(on) + '" max="' + e(v.today) + '" data-itm-teston></label>'
      + rks.map(function (k) {
        var L = limitOn(v.T, k.id, it, on) || {}, lim = [t(L.low) ? '≥ ' + L.low : '', t(L.high) ? '≤ ' + L.high : ''].filter(Boolean).join(' ');
        return '<label>' + e(k.label || k.kind_key) + (k.unit_id ? ' (' + e(k.unit_id) + ')' : '') + (lim ? ' <span class="mut">' + e(lim) + '</span>' : '')
          + '<input name="r_' + e(k.id) + '" inputmode="decimal" data-itm-num data-lo="' + e(L.low || '') + '" data-hi="' + e(L.high || '') + '"><span class="itm-lim" aria-live="polite"></span></label>';
      }).join('')
      + fs.map(function (f) {
        var input = f.kind === 'choice' ? '<select name="v_' + e(f.field_key) + '"' + (f.required === 'true' ? ' required' : '') + '><option value=""></option>' + String(f.choices || '').split('|').map(function (c) { return '<option>' + e(c) + '</option>'; }).join('') + '</select>'
          : f.kind === 'yesno' ? '<select name="v_' + e(f.field_key) + '"><option value=""></option><option>yes</option><option>no</option></select>'
          : '<input name="v_' + e(f.field_key) + '"' + (f.kind === 'number' ? ' inputmode="decimal"' : f.kind === 'date' ? ' type="date"' : '') + (f.required === 'true' ? ' required' : '') + '>';
        return '<label>' + e(f.label) + input + '</label>';
      }).join('')
      + '<label>Result<select name="outcome" required><option value="ok">Pass</option><option value="concern">Fail</option></select></label>'
      // the owner 1 Dec 2026: the contractor is "GA Fire" (short, no person's name); offered, still free to type another
      + '<label>Who tested<input name="by" list="itm-by" placeholder="e.g. GA Fire"><datalist id="itm-by"><option value="GA Fire"></option></datalist></label>'
      + proofPick(v, 'Evidence: photo or certificate (PDF)')
      + '<label>This file is<select name="file_kind"><option value="evidence">A photo</option><option value="certificate">The certificate</option></select></label>'
      + '<label>or a link to it<input name="link" placeholder="https://"></label>'
      + '<label>Note (needed for a Fail)<input name="note"></label>'
      + '<div class="itm-btns"><button type="submit" class="btn yes">Save</button><button type="button" class="btn" data-itm-form="">Cancel</button></div></form>';
  }

  /* ------------------------------------------------------------------ saving */
  function remember(v, file, fields, res) {
    if (!res || !res.ok || !res.result || !res.result.id) return;
    var row = Object.assign({ id: res.result.id, created_at: new Date().toISOString(), set_on: new Date().toISOString() }, fields);
    (v.T[file] = v.T[file] || []).push(row);
  }
  function post(v, table, fields, extra) {
    var body = Object.assign({ table: table, action: 'add', fields: fields }, extra || {});
    return (v.sinkSend ? v.sinkSend(body) : v.sinkPost(table, fields)).then(function (r) {
      if (r && r.ok) remember(v, 'BLD-' + (table === 'requirement' ? 'requirement' : table) + '.csv', fields, r);
      return r;
    });
  }
  /* Proof on a phone (the owner 29 Nov 2026: "take image as well as upload"): an input with capture opens only the
     camera on many phones, so every proof spot has two: Take photo (camera) and Choose photo or PDF (gallery, files).
     Both are name="file"; the one last chosen is sent, and its data-src says how the file was got. */
  /* What may be chosen and how big come from the owner's Settings rows file.types and file.max_bytes (29 Nov 2026,
     "Settings rows, never code"); the page passes them as v.fileRules() -> {types, maxBytes}. No row: photos and PDFs. */
  var EXT = { 'application/pdf': 'pdf', 'image/heic': 'heic', 'image/heif': 'heif', 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg',
    'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
  function rulesOf(v) { var r = null; try { r = v && v.fileRules ? v.fileRules() : null; } catch (x) { r = null; } return { types: r && r.types && r.types.length ? r.types : null, maxBytes: r && r.maxBytes > 0 ? r.maxBytes : 0 }; }
  function mimeOf(file) {
    if (file.type) return String(file.type).toLowerCase();
    var end = String(file.name || '').split('.').pop().toLowerCase();
    return Object.keys(EXT).filter(function (m) { return EXT[m] === end; })[0] || '';
  }
  function proofPick(v, label) {
    var r = rulesOf(v), t = r.types;
    var accept = t ? t.concat(t.map(function (x) { return EXT[x] ? '.' + EXT[x] : ''; }).filter(Boolean)).join(',') : 'image/*,application/pdf';
    var word = t && t.some(function (x) { return !/^image\/|^application\/pdf$/.test(x); }) ? 'Choose photo or file' : 'Choose photo or PDF';
    return '<fieldset class="itm-proof" data-proof-pick><legend>' + v.esc(label) + '</legend>'
      + '<label class="btn">Take photo<input type="file" name="file" data-src="camera" accept="image/*" capture="environment" class="sr"></label>'
      + '<label class="btn">' + word + '<input type="file" name="file" data-src="upload" accept="' + v.esc(accept) + '" class="sr"></label>'
      + '<span class="mut" data-proof-name aria-live="polite"></span></fieldset>';
  }
  /** The file to send from a form: the input last chosen, else the first that holds one. */
  function chosenFile(form) {
    var all = form.querySelectorAll ? form.querySelectorAll('input[type=file][name=file]') : [form.querySelector && form.querySelector('input[type=file][name=file]')];
    var els = Array.prototype.slice.call(all).filter(function (x) { return x && x.files && x.files[0]; });
    var el = els.filter(function (x) { return x.hasAttribute('data-picked'); })[0] || els[0];
    return el ? { el: el, file: el.files[0] } : null;
  }
  /** A photo is shrunk to 1600px JPEG on the device; a PDF goes as it is. Resolves {mime, b64} or null. */
  function readFile(file, rules) {
    if (!file) return Promise.resolve(null);
    var r = rules || { types: null, maxBytes: 0 }, mime = mimeOf(file);
    var asB64 = function (blob) { return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); }; fr.onerror = no; fr.readAsDataURL(blob); }); };
    if (r.types && mime && r.types.indexOf(mime) < 0) return Promise.reject(new Error('That kind of file is not allowed (Settings: file types).'));
    if (r.maxBytes && file.size > r.maxBytes && !/^image\/(jpeg|png|webp)$/.test(mime)) return Promise.reject(new Error('That file is too large (Settings: file size).'));
    // a PDF, an iPhone HEIC (most browsers cannot draw it; Drive shows it) or an allowed document is kept as it is
    if (mime === 'application/pdf' || /^image\/hei[cf]$/.test(mime) || (r.types && mime && !/^image\//.test(mime))) return asB64(file).then(function (b) { return { mime: mime, b64: b, raw: true }; });
    if (!/^image\//.test(mime)) return Promise.reject(new Error(r.types ? 'That kind of file is not allowed (Settings: file types).' : 'Choose a photo or a PDF.'));
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok({ mime: 'image/jpeg', b64: c.toDataURL('image/jpeg', 0.8).split(',')[1] });
      };
      img.onerror = function () { no(new Error('That photo could not be read.')); };
      img.src = url;
    });
  }
  /* Shared saves, each behind its own switch on the save script (off until the owner's yes):
     link_add (STAFF), file_add (DOGCARD, PR 567: stores the file and writes the files row; the link is a separate
     link_add), readings (TEMPS; STAFF builds the save). Shapes as agreed with them on 14 Nov. */
  function act(v, action, fields, file, row) {
    if (!v.sinkSend) return Promise.resolve({ ok: false, message: 'Saving is not set up on this device.' });
    return v.sinkSend({ action: action, fields: fields }).then(function (r) {
      if (r && r.ok && r.result && file && row) (v.T[file] = v.T[file] || []).push(Object.assign({ id: r.result.id || '' }, row(r.result)));
      return r;
    });
  }
  function linkAdd(v, f) { return act(v, 'link_add', f, LINKS, function () { return f; }); }
  /** An item's open main link to a file today, or null. */
  function mainLink(v, id) {
    return linksFrom(v.T, 'items', id, ['main'], v.today).filter(function (l) { return tbl(l.to_table) === 'file'; })[0] || null;
  }
  /** Send the chosen photo or PDF (or the typed link), then join it to a record: file_add (DOGCARD, PR 567) stores the
      file and returns its files id; link_add (STAFF) joins it. If the link fails the file waits unlinked and sending again
      re-uses it (same bytes = same id). An item's photo (kindKey main) joins its gallery, and also becomes main when the
      item has no open main link, in the same flow (1 Dec 2026: a files row saved with no links row showed nowhere).
      Resolves null when there is nothing to send. */
  function fileAdd(v, form, d, fromTable, fromId, kindKey) {
    var pk = chosenFile(form), el = pk && pk.el, file = pk && pk.file;
    if (!file && !d.link) return Promise.resolve(null);
    if (!v.sinkSend) return Promise.resolve({ ok: false, message: 'Saving is not set up on this device.' });
    var send = v.fileAdd || function (f) { return v.sinkSend({ action: 'file_add', fields: f }); };
    var join = function (r, kind) {
      if (!r || !r.ok || !r.result || !r.result.id) return r || { ok: false };
      var res = r.result;
      if (!rows(v.T, 'BLD-files.csv').some(function (f) { return f.id === res.id; })) (v.T['BLD-files.csv'] = v.T['BLD-files.csv'] || []).push({ id: res.id, kind: kind, drive_file_id: res.drive_file_id || '', url: d.link || '', mime: res.mime || (file ? file.type : ''), taken_on: file ? (d.on || v.today) : '', set_on: v.today, created_at: new Date().toISOString() });
      var link = function (role) { return { from_table: fromTable, from_id: fromId, to_table: 'files', to_id: res.id, role: role, from_date: v.today }; };
      // a web link or a PDF keeps its one link as before; a photo goes to the gallery (and main when there is none)
      var roles = tbl(fromTable) === 'item' && kindKey === 'main' && kind === 'photo' ? ['gallery'].concat(mainLink(v, fromId) ? [] : ['main']) : [kindKey];
      return roles.reduce(function (p, role) {
        return p.then(function (prev) {
          if (prev && !prev.ok) return prev;
          var want = link(role), had = linksFrom(v.T, fromTable, fromId, [role], v.today).filter(function (l) { return tbl(l.to_table) === tbl(want.to_table) && l.to_id === want.to_id; })[0];
          if (had) return { ok: true, result: { id: had.id || '' } };   // already joined (sent before, or written by hand): never a second link
          return linkAdd(v, want).then(function (lr) {
            if (lr && !lr.ok && lr.code === 'DUPLICATE') return { ok: true, result: { id: '' } };   // the save script already has it
            return lr && lr.ok ? lr : { ok: false, message: 'The file is saved, but it is not linked yet: ' + why(lr) };
          });
        });
      }, Promise.resolve(null));
    };
    if (!file) return /^https:\/\//.test(d.link) ? send({ kind: 'link', url: d.link, source: 'link' }).then(function (r) { return join(r, 'link'); }) : Promise.resolve({ ok: false, message: 'A link starts with https://' });
    var rules = rulesOf(v), fkind = '';
    // the item's own photo opens the hub's crop and edit step first (Save, or Skip for the whole photo; Cancel sends nothing)
    var crop = tbl(fromTable) === 'item' && kindKey === 'main' && v.photos && v.photos.crop && /^image\/(jpeg|png|webp|gif)$/.test(mimeOf(file));
    var got = crop ? v.photos.crop(file).then(function (pic) {
      if (!pic) throw new Error('Nothing was saved.');
      if (pic.error) throw new Error(pic.error);
      return { mime: pic.mime, b64: pic.b64 };
    }) : readFile(file, rules);
    return got.then(function (f) {
      if (!rules.maxBytes && f.b64.length > 1800000) throw new Error('That file is too large. Use a smaller photo or PDF.');
      S.msg = 'Sending the file…'; v.redraw();
      fkind = /^image\//.test(f.mime) ? 'photo' : 'upload';
      return send({ kind: fkind, mime: f.mime, data_base64: f.b64, name: file.name || '', taken_on: d.on || v.today, source: el.getAttribute('data-src') || 'upload' });
    }).then(function (r) { return join(r, fkind); });
  }
  /* the save line; one that names what was not saved is in the warning colour */
  /* a save's line is never hidden: shown on another item or the list, it starts with the name of the item it was for */
  /* (also when it finishes after going back to the list; an add's own line on the list needs no name, its
     form is there; away from its item, the Retry button is on the item, so the line says so) */
  function stat(e) { var away = S.msgOf && S.msgOf !== S.open && !(S.msgOf === '+' && !S.open) && S.msgName, m = away ? S.msgName + ': ' + S.msg.replace('Retry below', 'open the item to retry') : S.msg; return S.msg ? '<p role="status"' + (/^Not saved/.test(S.msg) ? ' class="itm-lim no"' : '') + '>' + e(m) + '</p>' : ''; }
  function nameOf(v, id) { var x = id && list(v.T, v.today).filter(function (z) { return z.it.id === id; })[0]; return x ? (String(x.it.item_no || '') + ' ' + String(x.it.name || '')).trim() : ''; }
  function why(r) { if (!r) return 'Not saved.'; if (r instanceof Error) return r.message; if (r.fields) return Object.keys(r.fields).map(function (k) { return r.fields[k]; }).join(' '); return r.message || 'Not saved.'; }
  /** After the main row saved: run the follow-on saves. Any that failed are named as not saved, and the item gets no tick. */
  function after(steps, id, done) {
    return Promise.all(steps.map(function (p) { return p.then(function (r) { return r; }, function (x) { return x; }); })).then(function (rs) {
      var bad = rs.filter(function (x) { return x && (x instanceof Error || x.ok === false); }).map(why);
      done(id, bad.length ? 'Not saved: ' + bad.join(' ') + ' The rest is saved.' : 'Saved.');
    });
  }

  /** Send readings rows for a saved test; each has its own request id (<test>-r<n>) so a resend is safe. Rows that
      fail wait in S.retry for the Retry button, which resends only them, never the test row. Resolves the count left. */
  /* The time on a test record (4 Dec 2026): now for today; for an earlier day 12:00 London on that day, with confirm_unusual,
     since an old date is normal here (a service or a certificate). Before, an earlier day was noon UTC and only marked when
     over 7 days by the calendar, so a day exactly 7 days back could still be stopped by the save script. */
  function londonNoon(on) {
    var p = String(on || '').split('-').map(Number);
    if (p.length < 3 || !(p[0] > 0)) return '';
    var guess = Date.UTC(p[0], p[1] - 1, p[2], 12, 0), g = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess)).forEach(function (x) { g[x.type] = Number(x.value); });
    return new Date(guess - (Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - guess)).toISOString();
  }
  function testAt(on, today, nowIso) {
    if (!on || on === today) return { at: nowIso || new Date().toISOString(), earlier: false };
    return { at: londonNoon(on), earlier: true };
  }
  function sendReads(v, logId, reads) {
    return Promise.all(reads.map(function (x) {
      return post(v, 'readings', x.fields, { request_id: x.rid }).then(function (r) { return r && (r.ok || r.code === 'DUPLICATE') ? null : x; }, function () { return x; });   // DUPLICATE = already saved (STAFF readings save)
    })).then(function (rs) {
      var left = rs.filter(Boolean);
      if (left.length) S.retry[logId] = left; else delete S.retry[logId];
      return left.length;
    });
  }

  function onSave(v, form) {
    var kind = form.getAttribute('data-itm-save'), d = {}, it = S.open;   // the item saved, even if another is open when it lands
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) d[el.name] = t(el.value); });
    var done = function (id, msg) { S.busy = false; if (S.open === it) S.form = ''; S.msg = msg; S.msgOf = tie; if (id) S.ticks[id] = !/^Not saved/.test(msg); v.redraw(); };
    var hadFile = !!chosenFile(form);
    // a refused save keeps what was typed (the page redraws from rows, so the answers are put back); a chosen file
    // cannot be put back by a page, so it says so
    var fail = function (r) {
      S.busy = false; S.msg = why(r) + (hadFile ? ' Choose the file again.' : ''); v.redraw();
      var nf = typeof document !== 'undefined' && document.querySelector('form[data-itm-save="' + kind + '"]');
      if (nf) Array.prototype.forEach.call(nf.elements, function (el) { if (el.name && el.type !== 'file' && Object.prototype.hasOwnProperty.call(d, el.name)) el.value = d[el.name]; });
    };
    if (S.busy) return;
    var tie = it || (kind === 'add' ? '+' : '');   // an add is tied to the new item by the name typed
    S.busy = true; S.msg = 'Saving…'; S.msgOf = tie; S.msgName = it ? nameOf(v, it) : (String(d.item_no || '') + ' ' + String(d.name || '')).trim(); v.redraw();
    var ITEM = ['item_no', 'name', 'kind_key', 'make', 'model', 'serial_no', 'size', 'made_on', 'expires_on', 'note'];
    var pick = function () { var f = {}; ITEM.forEach(function (k) { if (d[k]) f[k] = d[k]; }); return f; };
    var place = function (id, area, from, why2) { return linkAdd(v, { from_table: 'items', from_id: id, to_table: 'area', to_id: area, role: PLACE, from_date: from, source: why2 }); };
    if (kind === 'soon') {
      var key = form.getAttribute('data-key'), cur = typeOn(v.T, key, v.today);
      if (!cur) return fail({ message: 'That test is not set up.' });
      if (d.due_soon_days !== '' && !/^\d{1,3}$/.test(d.due_soon_days)) return fail({ message: 'Use a whole number of days, 0 or more, or leave it blank.' });
      if (t(cur.effective_from) === v.today) return fail({ message: 'This test was already changed today. A test can change once a day: change it again tomorrow.' });
      var f = {}; TYPE_COPY.forEach(function (k) { if (t(cur[k]) !== '') f[k] = cur[k]; });
      delete f.due_soon_days;   // blank clears it back to the general setting
      f.effective_from = v.today; f.source = 'Items: due soon changed';
      if (d.due_soon_days !== '') f.due_soon_days = d.due_soon_days;
      post(v, 'check_type', f).then(function (r) { if (!r || !r.ok) return fail(r); done('', 'Saved: due soon for ' + (cur.label || key) + (d.due_soon_days === '' ? ' follows the general setting.' : ' is ' + soonWords(d.due_soon_days, null) + '.')); }, fail);
      return;
    }
    if (kind === 'add') {
      post(v, 'items', pick()).then(function (r) {
        if (!r || !r.ok) return fail(r);
        var id = r.result.id, steps = [];
        if (d.area_id) steps.push(place(id, d.area_id, d.from_date || v.today, 'Added on the Items page'));
        if (d.from_date) steps.push(post(v, 'requirement', { need_type: NEED, target_table: 'items', target_id: id, from_date: d.from_date, source: 'Added on the Items page' }));
        steps.push(fileAdd(v, form, d, 'items', id, 'main'));
        return after(steps, id, done);
      }, fail);
    } else if (kind === 'edit') {
      var g = pick(); g.corrects_id = it;
      post(v, 'items', g).then(function (r) { if (!r || !r.ok) return fail(r); return after([fileAdd(v, form, d, 'items', it, 'main')], it, done); }, fail);
    } else if (kind === 'move') {
      var old = placeOn(v.T, it, v.today);
      if (old && d.from_date <= t(old.from_date)) return fail({ message: 'Pick a day after ' + v.dmy(old.from_date) + ', when it went to its current room.' });
      // one link_add: placed_in allows one at a time, so the save ends the old room the day before (STAFF, PR 563)
      place(it, d.area_id, d.from_date, 'Moved on the Items page').then(function (r2) {
        if (!r2 || !r2.ok) return fail(r2);
        var ended = (r2.result && r2.result.ended) || (old ? [old.id] : []);
        rows(v.T, LINKS).forEach(function (l) { if (ended.indexOf(l.id) >= 0 && !t(l.to_date)) l.to_date = addDays(d.from_date, -1); });
        done(it, 'Saved.');
      }, fail);
    } else if (kind === 'photo') {
      if (!hadFile) return fail({ message: 'Take a photo or choose one first.' });
      fileAdd(v, form, d, 'items', it, 'main').then(function (r) { if (!r || !r.ok) return fail(r); done(it, 'Saved.'); }, fail);
    } else if (kind === 'archive') {
      var y = list(v.T, v.today).filter(function (z) { return z.it.id === it; })[0];
      var toDate = addDays(d.out_on, -1);   // the last day in use is the day before (dates are inclusive), so it leaves the list now
      var from = (y && y.useRow && y.useRow.from_date) || day(y && y.it.first_at) || toDate;
      if (from > toDate) from = toDate;
      post(v, 'requirement', { need_type: NEED, target_table: 'items', target_id: it, from_date: from, to_date: toDate, source: d.why + (d.note ? ': ' + d.note : '') })
        .then(function (r) {
          if (!r || !r.ok) return fail(r);
          // proof of why (the owner 29 Nov 2026), joined to the archive row as evidence; the archive stands either way
          var rid = r.result && r.result.id;
          if (!rid || !hadFile) return done(it, 'Archived.');
          after([fileAdd(v, form, d, 'requirement', rid, 'evidence')], it, function (id, msg) { done(id, msg.replace(/^Saved\./, 'Archived.')); });
        }, fail);
    } else if (kind === 'test') {
      var key = form.getAttribute('data-key'), ty = typeOn(v.T, key, d.on), values = {}, reads = [];
      if (!ty) return fail({ message: 'That test was not in force on that day.' });
      Object.keys(d).forEach(function (k) {
        if (d[k] === '') return;
        if (k.indexOf('v_') === 0) values[k.slice(2)] = d[k];
        else if (k.indexOf('r_') === 0) {
          if (num(d[k]) === '') return;
          reads.push({ kind_id: k.slice(2), value: num(d[k]) });
        }
      });
      if (Object.keys(d).some(function (k) { return k.indexOf('r_') === 0 && d[k] !== '' && num(d[k]) === ''; })) return fail({ message: 'Type each reading as a number, e.g. 0.09.' });
      var when = testAt(d.on, v.today), at = when.at;
      var lf = { check_type_id: ty.id, item_id: it, outcome: d.outcome, happened_at: at, how_recorded: 'typed' };
      if (d.note || d.by) lf.note = [d.by ? 'by ' + d.by : '', d.note].filter(Boolean).join('. ');
      if (when.earlier) lf.confirm_unusual = 'yes';   // an Earlier entry: the owner chose the date
      if (d.outcome === 'concern' && !d.note) return fail({ message: 'Say briefly what failed.' });
      var rid = 'itm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      post(v, 'check_log', lf, { values: values, request_id: rid }).then(function (r) {
        if (!r || !r.ok) return fail(r);
        var logId = r.result.id;
        Object.keys(values).forEach(function (k) { (v.T['BLD-check_value.csv'] = v.T['BLD-check_value.csv'] || []).push({ check_log_id: logId, field_key: k, value: values[k] }); });
        var rk = {}; rows(v.T, 'BLD-reading_kinds.csv').forEach(function (k) { rk[k.id] = k; });
        var itm = (list(v.T, v.today).filter(function (z) { return z.it.id === it; })[0] || {}).it || { id: it };
        reads.forEach(function (x, n) {
          var k = rk[x.kind_id] || {}, L = limitOn(v.T, x.kind_id, itm, d.on), inr = inLimit(L, x.value);
          x.rid = rid + '-r' + (n + 1);
          x.fields = { kind_id: x.kind_id, item_id: it, check_log_id: logId, value: x.value, unit_id: k.unit_id || '', precision_dp: k.precision_dp || '',
            limit_id: (L && L.id) || '', in_range: inr === null ? '' : String(inr), taken_at: at, how_entered: 'typed', source: 'staff' };
          if (when.earlier) x.fields.confirm_unusual = 'yes';
          if (v.who) x.fields.taken_by = v.who;
        });
        S.testOn = '';
        return sendReads(v, logId, reads).then(function (left) {
          return fileAdd(v, form, d, 'check_log', logId, d.file_kind === 'certificate' ? 'certificate' : 'evidence').then(function (r3) { return r3; }, function (x) { return x; }).then(function (r3) {
            var fNo = r3 && (r3 instanceof Error || r3.ok === false), no = (left ? ['the values (Retry below)'] : []).concat(fNo ? ['the file: ' + why(r3)] : []);
            if (left && fNo) S.fileNo[logId] = true;
            done(it, no.length ? 'Not saved: ' + no.join('; ') + '. The test is saved.' : 'Saved.');
          });
        });
      }, fail);
    }
  }

  /** The item's main photo for the printed report (18 Nov 2026, the owner: list, photo, type, expiry, then a PDF): the hub's
      rule (chosen main, else the latest gallery photo, v.photos.mainFile). A Drive photo is an <img data-photo-drive>, filled
      by the shared sign-in loader (staff/lib/photo-load.js) before printing; a web link prints as given. No photo: empty. */
  function photoCell(v, it) {
    var f = v.photos && v.photos.mainFile ? v.photos.mainFile(it.id) : null, id = '', on = '', src = '';
    if (f) { id = driveOf(f.drive_file_id); on = day(f.taken_on || f.set_on); }
    if (!id) {
      var pics = filesFor(v.T, 'items', it.id, ['main']), p = pics[pics.length - 1], raw = p ? '' : t(it.photo);
      id = p ? p.id : ''; on = on || (p ? p.on : '');
      if (!id && /^[A-Za-z0-9_\-]{20,}$/.test(raw)) id = raw;
      if (!id) src = /^https:\/\//.test(raw) ? raw : (p && /^https:\/\//.test(p.href) && !/drive\.google\.com/.test(p.href) ? p.href : '');
    }
    var img = id ? '<img class="ph" data-photo-drive="' + v.esc(id) + '" alt="" referrerpolicy="no-referrer">' : src ? '<img class="ph" src="' + v.esc(src) + '" alt="" referrerpolicy="no-referrer">' : '';
    return img ? img + (on ? '<span>' + v.esc(v.dmy(on)) + '</span>' : '') : '';
  }
  function driveOf(x) { x = t(x); var m = /\/file\/d\/([A-Za-z0-9_-]+)/.exec(x) || /[?&]id=([A-Za-z0-9_-]+)/.exec(x); return m ? m[1] : (!/^https?:/i.test(x) && /^[A-Za-z0-9_-]{8,}$/.test(x) ? x : ''); }

  function report(v, how) {
    var on = v.today;
    if (how === 'csv') {
      var demo = typeof self !== 'undefined' && self.CD_DEMO, blob = new Blob([(demo ? 'DEMO: pretend data, not real records\r\n' : '') + csv(v.T, on)], { type: 'text/csv' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = (demo ? 'DEMO ' : '') + 'Items ' + on + '.csv'; document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    var e = v.esc, xs = filtered(list(v.T, on)), w = window.open('', '_blank');
    if (!w) { S.msg = 'Allow pop-ups to print the report.'; S.msgOf = ''; v.redraw(); return; }
    var body = (typeof self !== 'undefined' && self.CD_DEMO ? '<p style="background:#AF2420;color:#FFFFFF;font-weight:600;padding:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact">DEMO: pretend data, not real records</p>' : '') + '<h1>Items</h1><p>As at ' + e(v.dmy(on)) + '. Printed ' + e(new Date().toLocaleString('en-GB')) + '. Filter: ' + e(S.filter) + (S.q ? ', search "' + e(S.q) + '"' : '') + '.</p>'
      + '<table><thead><tr><th>No.</th><th>Photo</th><th>Item</th><th>Kind</th><th>Room</th><th>Expiry</th><th>Test</th><th>Last</th><th>Next</th><th>Status</th><th>Readings</th><th>Evidence</th></tr></thead><tbody>'
      + xs.map(function (x) {
        var ls = x.s.lines.length ? x.s.lines : [null];
        return ls.map(function (l, i) {
          var rec = l ? records(v.T, x.it.id, x.it.kind_key).filter(function (r) { return r.type.type_key === l.key; })[0] : null;
          return '<tr>' + (i ? '<td></td><td></td><td></td><td></td><td></td><td></td>' : '<td>' + e(x.it.item_no) + '</td><td>' + photoCell(v, x.it) + '</td><td>' + e(x.it.name) + (x.it.size ? ' ' + e(x.it.size) : '') + '</td><td>' + e(x.kind) + '</td><td>' + e(x.place || hn(x.it.note)) + '</td><td>' + e(x.it.expires_on ? v.dmy(x.it.expires_on) : '') + '</td>')
            + '<td>' + e(l ? l.label : '') + '</td><td>' + e(l && l.last ? v.dmy(l.last) : '') + '</td><td>' + e(l && l.next ? v.dmy(l.next) : '') + '</td><td>' + e(x.archived ? 'Archived' : WORD[l ? l.st : x.s.st]) + '</td>'
            + '<td>' + e(rec ? rec.values.map(function (val) { return val.label + ' ' + val.value + (val.unit ? ' ' + val.unit : '') + (val.inr === false ? ' (outside)' : ''); }).join(', ') : '') + '</td><td>' + (rec ? rec.files.map(function (f) { return '<a href="' + e(f.href) + '">' + e(f.label) + '</a>'; }).join(' ') : '') + '</td></tr>';
        }).join('');
      }).join('') + '</tbody></table>';
    w.document.write('<!doctype html><meta charset="utf-8"><title>' + (typeof self !== 'undefined' && self.CD_DEMO ? 'DEMO ' : '') + 'Items ' + e(on) + '</title><style>body{font:12px system-ui,sans-serif;margin:16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid silver;padding:3px 5px;text-align:left;vertical-align:top}th{background:gainsboro}img.ph{width:13mm;height:13mm;object-fit:contain;object-position:center;display:block}tr{break-inside:avoid}@media print{a{color:black}}</style>' + body + (v.photoLoad ? '' : '<script>setTimeout(function(){print()},300)<\/script>'));
    w.document.close();
    // photos load with this page's sign-in (the shared loader), then the print opens
    if (v.photoLoad) v.photoLoad(w.document).then(function () { try { w.focus(); w.print(); } catch (x) { /* window closed */ } });
  }

  function bind(main, getV) {
    if (!main) return;
    var cur = typeof getV === 'function' ? getV : function () { return getV; }, v = cur();
    ['click', 'submit', 'input', 'change'].forEach(function (k) { main.addEventListener(k, function () { v = cur(); }, true); });   // fresh rows each time (the hub swaps its tables on refresh)
    main.addEventListener('click', function (ev) {
      var gb = ev.target.closest && ev.target.closest('[data-gal-open][data-gal-table="items"]');
      if (gb && main.contains(gb)) { var gid = gb.getAttribute('data-gal-open'); S.gal = S.gal === gid ? '' : gid; v.redraw(); return; }
      var b = ev.target.closest && ev.target.closest('[data-itm-open],[data-itm-filter],[data-itm-form],[data-itm-report],[data-itm-retry]');
      if (!b || !main.contains(b)) return;
      if (b.hasAttribute('data-itm-open')) { S.open = b.getAttribute('data-itm-open'); S.form = ''; S.msg = ''; }
      else if (b.hasAttribute('data-itm-filter')) S.filter = b.getAttribute('data-itm-filter');
      else if (b.hasAttribute('data-itm-form')) { S.form = b.getAttribute('data-itm-form'); S.msg = ''; S.testOn = ''; }
      else if (b.hasAttribute('data-itm-report')) { report(v, b.getAttribute('data-itm-report')); return; }
      else if (b.hasAttribute('data-itm-retry')) {
        var logId = b.getAttribute('data-itm-retry');
        if (S.busy || !S.retry[logId]) return;
        S.busy = true; S.msg = 'Saving…'; S.msgOf = S.open; S.msgName = nameOf(v, S.open); v.redraw();
        var it = S.open;
        sendReads(v, logId, S.retry[logId]).then(function (left) { S.busy = false; var f = S.fileNo[logId]; S.msg = left ? 'Not saved: the values (Retry below).' : f ? 'Not saved: the file. Choose it again. The values are saved.' : 'Saved.'; S.msgOf = it; S.ticks[it] = !left && !f; v.redraw(); });
        return;
      }
      v.redraw();
    });
    main.addEventListener('submit', function (ev) {
      var f = ev.target.closest && ev.target.closest('[data-itm-save]');
      if (!f) return;
      ev.preventDefault(); onSave(v, f);
    });
    main.addEventListener('input', function (ev) {
      var el = ev.target;
      if (el.hasAttribute && el.hasAttribute('data-itm-q')) { S.q = el.value; var pos = el.selectionStart; v.redraw(); var n = document.querySelector('[data-itm-q]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } return; }
      if (el.hasAttribute && el.hasAttribute('data-itm-num')) {
        var res = inLimit({ low: el.getAttribute('data-lo'), high: el.getAttribute('data-hi') }, el.value), out = el.parentNode.querySelector('.itm-lim');
        if (out) { out.className = 'itm-lim' + (res === true ? ' ok' : res === false ? ' no' : ''); out.textContent = res === true ? 'inside limit' : res === false ? 'outside limit' : ''; }
      }
    });
    main.addEventListener('change', function (ev) {
      var el = ev.target;
      var pick = el.closest && el.type === 'file' && el.closest('[data-proof-pick]');
      if (pick) {   // one file per proof spot: the other input is cleared, and the chosen file is named
        Array.prototype.forEach.call(pick.querySelectorAll('input[type=file]'), function (x) { if (x !== el) { x.value = ''; x.removeAttribute('data-picked'); } });
        if (el.files && el.files[0]) el.setAttribute('data-picked', '1'); else el.removeAttribute('data-picked');
        var nm = pick.querySelector('[data-proof-name]'); if (nm) nm.textContent = el.files && el.files[0] ? 'Chosen: ' + (el.files[0].name || 'photo') : '';
      }
      if (el.hasAttribute && el.hasAttribute('data-itm-teston')) {
        var f0 = el.form, keep = {};
        if (f0) Array.prototype.forEach.call(f0.elements, function (x) { if (x.name && x.type !== 'file') keep[x.name] = x.value; });
        S.testOn = el.value; v.redraw();
        var nf = document.querySelector('form[data-itm-save="test"]');   // answers typed before the date change stay
        if (nf) Array.prototype.forEach.call(nf.elements, function (x) { if (x.name && x.type !== 'file' && Object.prototype.hasOwnProperty.call(keep, x.name)) x.value = keep[x.name]; });
      }   // Earlier: the questions and limits of that day
    });
  }

  /** Compliance fold: per kind, how many items are in date, due soon, overdue (failed and expired count as overdue), as at a day.
   *  Each number opens the Items page on that filter; each kind names the SOP its tests follow. */
  function complianceHtml(v, fold, on) {
    var e = v.esc, all = list(v.T, on).filter(function (x) { return !x.archived; }), m = {}, bad = 0;
    if (!rows(v.T, 'BLD-items.csv').length) return '';
    all.forEach(function (x) {
      var k = m[x.kind] = m[x.kind] || { kind: x.kind, ok: 0, soon: 0, due: 0, sops: {} };
      if (x.s.st === 'ok') k.ok++; else if (x.s.st === 'soon') k.soon++; else if (x.s.st !== 'none') { k.due++; bad++; }
      x.s.lines.forEach(function (l) { if (l.sop) k.sops[l.sop] = 1; });
    });
    var ks = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.due - b.due || a.soon - b.soon || a.kind.localeCompare(b.kind); });
    var n = function (x, cls, f) { return '<td>' + (x ? '<a href="#/items" data-itm-go="' + f + '"><span class="pill ' + cls + '">' + x + '</span></a>' : '<span class="mut">0</span>') + '</td>'; };
    return '<section class="card" id="compItems"><details class="compfold" data-fold="items"' + (fold ? fold('items') : ' open') + '><summary><h3>Items' + (bad ? ' <span class="pill no">' + bad + '</span>' : '') + '</h3></summary>'
      + '<p class="mut">As at ' + e(v.dmy(on)) + '. From the last pass, the test interval and expiry dates.</p><div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>kind</th><th>SOP</th><th>in date</th><th>due soon</th><th>overdue</th></tr></thead><tbody>'
      + ks.map(function (k) { return '<tr data-kind="' + e(k.kind) + '"><td><b>' + e(k.kind) + '</b></td><td class="mut">' + (Object.keys(k.sops).map(function (s) { return '<a href="#/sops/' + encodeURIComponent(s) + '">' + e(s) + '</a>'; }).join(', ') || '—') + '</td>' + n(k.ok, 'ok', 'ok') + n(k.soon, 'w', 'soon') + n(k.due, 'no', 'due') + '</tr>'; }).join('')
      + '</tbody></table></div></details></section>';
  }

  if (typeof document !== 'undefined') document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('[data-itm-go]');
    if (a) { S.filter = a.getAttribute('data-itm-go'); S.open = ''; S.form = ''; }
  }, true);

  return { testAt: testAt, londonNoon: londonNoon, FILES: FILES, complianceHtml: complianceHtml, current: current, inUse: inUse, placeOn: placeOn, filesFor: filesFor, testsFor: testsFor, fieldsOn: fieldsOn, readingKindsFor: readingKindsFor, limitOn: limitOn, inLimit: inLimit, _sendReads: sendReads, num: num, _fileAdd: fileAdd, records: records, status: status, list: list, csv: csv, history: history, page: page, bind: bind, open: function (id) { S.open = id || ''; S.form = ''; }, _state: S };
}));

/* Compliance: inspections and findings (moved from index.html, 6 Dec 2026). They run only when Compliance opens, after this
   file has loaded (LAZY_FOR.compliance), so the first open of the hub does not carry them. Globals of the hub page. */
/* INSPECTIONS (mock-up 7 Nov, H-03/H-05): BLD-inspection rows (kind external or internal, authority, inspection_date,
   outcome_summary, visibility private or disclosable, source). External and internal are listed apart; an internal one is
   Private unless its row says disclosable, and is never counted in any figure on this page. */
function compInspectionsHtml(iso){ var on=hasTable('BLD-inspection.csv');
 var rows=(T['BLD-inspection.csv']||[]).filter(function(r){ var d=isoDay(r.inspection_date); return d&&d<=iso; }).sort(function(a,b){ return a.inspection_date<b.inspection_date?1:-1; });
 var nf=function(id){ return findingsNow().filter(function(f){ return f.inspection_id===id&&isoDay(f.raised_on)<=iso; }).length; };
 var li=function(r,priv){ var n=nf(r.id); return '<li data-insp="'+esc(r.id)+'"><b>'+esc(r.authority||(priv?'Self-check':'Inspection'))+'</b> <span class="dpill">'+esc(dmyShort(r.inspection_date))+'</span>'
  +(priv?' <span class="pill">Private</span>':'')+'<br><span class="mut">'+(hn(r.outcome_summary)?esc(hn(r.outcome_summary))+' · ':'')+n+' finding'+(n===1?'':'s')+'</span></li>'; };
 var ext=rows.filter(function(r){ return String(r.kind||'').toLowerCase()!=='internal'; }), int=rows.filter(function(r){ return String(r.kind||'').toLowerCase()==='internal'; });
 return compFold('compInspections','inspections','Inspections',!on?'<p class="mut" id="inspOff">Not set up yet. Inspections will show here once their list exists.</p>'
  :'<h4>External</h4>'+(ext.length?'<ul class="ctl" id="inspExt">'+ext.map(function(r){ return li(r,false); }).join('')+'</ul>':'<p class="mut">None yet.</p>')
  +'<h4>Internal</h4>'+(int.length?'<ul class="ctl" id="inspInt">'+int.map(function(r){ return li(r,String(r.visibility||'private').toLowerCase()!=='disclosable'); }).join('')+'</ul>':'<p class="mut">None yet.</p>')
  +'<p class="mut help">Internal checks are never counted in any figure here.</p>'+compInspAddHtml()); }
/* FINDINGS (mock-up 7 Nov): BLD-finding rows as at a date. Open = raised on or before it and not closed by it.
   Recurrence = every finding on the same requirement (outcome_id) raised by that date: "failed N times", with its trail.
   A finding from a PRIVATE internal inspection (BLD-inspection, when that table exists) stays off this list (H-03, H-05);
   level words are the issuer's own (finding_kind), never mapped to a grade here. */
/* A finding closed later is a correction row (corrects_id, 29 Nov 2026): the newer row replaces the one it points at. */
function findingsNow(){ var rows=T['BLD-finding.csv']||[], gone={}; rows.forEach(function(r){ if(r.corrects_id) gone[r.corrects_id]=1; });
 return rows.filter(function(r){ return !gone[r.id]; }); }
function findingIsPrivate(f){ var i=(T['BLD-inspection.csv']||[]).filter(function(x){ return x.id===f.inspection_id; })[0];
 return !!i&&String(i.kind||'').toLowerCase()==='internal'&&String(i.visibility||'private').toLowerCase()!=='disclosable'; }
function compFindings(iso){
 var oc={}; (T['BLD-outcome.csv']||[]).forEach(function(o){ oc[o.id]=o.text||o.code||o.id; });
 var all=findingsNow().filter(function(f){ var r=isoDay(f.raised_on); return r&&r<=iso&&!findingIsPrivate(f); });
 var by={}; all.forEach(function(f){ var k=f.outcome_id||('f:'+f.id); (by[k]=by[k]||[]).push(isoDay(f.raised_on)); });
 Object.keys(by).forEach(function(k){ by[k].sort(); });
 var open=all.filter(function(f){ var c=isoDay(f.closed_on); return !c||c>iso; }).map(function(f){ var k=f.outcome_id||('f:'+f.id), due=isoDay(f.due_on);
  return {id:f.id,label:oc[f.outcome_id]||hn(f.wording_as_given)||'Finding',words:hn(f.wording_as_given),by:f.authority||'',raised:isoDay(f.raised_on),
   level:f.finding_kind||'',done:hn(f.action_agreed)||hn(f.tenant_response),due:due,late:!!due&&due<iso,times:by[k].length,trail:by[k]}; });
 open.sort(function(a,b){ return (a.late-b.late)||(a.times-b.times)||(a.raised<b.raised?-1:1); });   /* best to worst */
 return {open:open,closed:all.length-open.length,on:(T['BLD-finding.csv']||[]).length>0};
}
function compFindingsHtml(iso){ var c=compFindings(iso), closeOn=hasTable('BLD-finding.csv');
 return compFold('compFindings','findings','Findings'+cntPill(c.open.length),
  (c.open.length?'<ul class="ctl" id="findList">'+c.open.map(function(x){
    return '<li data-finding="'+esc(x.id)+'" data-times="'+x.times+'"><b>'+esc(x.label)+'</b>'+(x.level?' <span class="pill w">'+esc(x.level)+'</span>':'')
     +'<br><span class="mut">'+(x.by?esc(x.by)+', ':'')+'found <span class="dpill">'+esc(dmyShort(x.raised))+'</span>'
     +(x.due?' · due <span class="dpill'+(x.late?' late':'')+'">'+esc(dmyShort(x.due))+(x.late?' (late)':'')+'</span>':'')+'</span>'
     +(x.words&&x.words!==x.label?'<br><span class="mut">'+esc(x.words)+'</span>':'')
     +(x.done?'<br><span class="mut">Done about it: '+esc(x.done)+'</span>':'')
     +'<br><span class="mut" data-k="recur">'+(x.times>1?'<b>Found '+x.times+' times</b>: '+x.trail.map(dmyShort).join(', '):'First time')+'</span>'+(closeOn?findCloseHtml(x):'')+'</li>'; }).join('')+'</ul>'
   :'<p class="mut">No open findings'+(c.on?'':' (no finding rows yet)')+'.</p>')
  +(c.closed?'<p class="mut">'+c.closed+' closed.</p>':'')+(closeOn?'<div id="findClosed" aria-live="polite"></div>'+compFindAddHtml():'')); }
