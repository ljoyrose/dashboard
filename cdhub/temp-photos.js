/*!
 * BLDTempPhotos - Compliance > Temperature photos, one screen per round.
 * One card per thermometer in The round's order (a room with two thermometers has two cards). The photo enlarges on this page, never in Drive.
 * Min before Max, as on every other screen; each label says where it is on the display.
 * Cards that need a look come first.
 * "Matches" saves evidence_checked; different numbers save a correction and keep the first reading (corrects_id).
 * "All the rest look right" checks each remaining card with no flag on this screen, one save each, each shown honestly.
 * The gate rules live in photo-review.js. The page passes in its data and save calls (ctx), so this file holds no data.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDTempPhotos = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CSS = '#compPhotos .tpbar{display:flex;flex-wrap:wrap;gap:var(--house-gap,8px);align-items:center;margin:0 0 8px}'
    + '#compPhotos .tpseg{display:inline-flex;gap:var(--house-gap,8px)}#compPhotos [data-tp-setup]{margin:12px 0}#compPhotos .tpseg .btn[aria-pressed=true],#compPhotos .tpchips .btn[aria-pressed=true]{background:var(--sel-fill,var(--house-soft));box-shadow:inset 0 0 0 1px var(--house-soft-line)}'
    + '#compPhotos .tpchips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}'
    + '#compPhotos .tpgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:var(--house-gap,8px)}'
    + '#compPhotos .tpc{border:1px solid var(--house-soft-line);border-radius:var(--house-radius,8px);padding:var(--house-pad,8px);background:var(--house-card);display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 10px;align-content:start}'
    + '#compPhotos .tpc>.tph,#compPhotos .tpc>.tpn,#compPhotos .tpc>.tpdo{grid-column:1/-1;margin:0}'
    + '#compPhotos .tpph{width:96px;height:96px;padding:0;border:1px solid var(--house-soft-line);border-radius:6px;background:var(--house-soft);display:flex;align-items:center;justify-content:center;overflow:hidden;color:var(--house-muted)}'
    + '#compPhotos .tpph img{width:100%;height:100%;object-fit:cover}'
    + '#compPhotos .tpc.big{grid-column:1/-1}#compPhotos .tpc.big .tpph{width:100%;height:auto;max-height:80vh;grid-column:1/-1}#compPhotos .tpc.big .tpph img{object-fit:contain;max-height:80vh}'
    + '#compPhotos .tpv{display:grid;gap:4px;align-content:start}#compPhotos .tpv label{display:grid;font-size:.9em;color:var(--house-muted)}'
    + '#compPhotos .tpv input{width:6em;min-height:var(--house-btn)}#compPhotos .tpv b{font-size:1.2em;color:var(--house-ink);min-height:1.3em}'
    + '#compPhotos .tpn{min-height:1.3em;color:var(--house-muted)}#compPhotos .tpn:empty{display:none}';
  var styled = 0;
  function style() {
    if (styled || typeof document === 'undefined') return;
    styled = 1;
    var s = document.createElement('style'); s.setAttribute('data-temp-photos', ''); s.textContent = CSS; document.head.appendChild(s);
  }

  function t(x) { return String(x == null ? '' : x).trim(); }
  function num(x) { var n = parseFloat(x); return t(x) === '' || isNaN(n) ? null : n; }
  function halfOf(at) { var m = /T(\d{2})/.exec(t(at)); return m && +m[1] >= 12 ? 'pm' : 'am'; }
  function addDay(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function typed(r) { return !!r && (num(r.min_c) !== null || num(r.max_c) !== null); }

  /** The screen's state: day, half (am|pm), filter. Kept while the page is open. */
  var S = { day: '', half: '', filter: 'all' }, FAIL = {}, SEEN = {}, BUSY = 0;   /* SEEN: photos that loaded here; BUSY: a save is on its way */

  /** In-force readings (not replaced by a correction) keyed by card, for one day and half. */
  function roundReadings(readings, cardOf, day, half) {
    var replaced = {}, out = {};
    (readings || []).forEach(function (r) { if (t(r.corrects_id)) replaced[t(r.corrects_id)] = 1; });
    (readings || []).forEach(function (r) {
      var at = t(r.period_start) || t(r.taken_at);
      if (replaced[t(r.id)] || at.slice(0, 10) !== day || halfOf(at) !== half) return;
      var k = cardOf(t(r.area_id), t(r.thermometer_id)), o = out[k];
      if (!o || t(r.taken_at) > t(o.taken_at)) out[k] = r;
    });
    return out;
  }

  /**
   * The cards for one round. o: {items (BLDPhotoReview.items), readings, places:[{area, areaName, thermos:[{id,name}]}],
   * day, half, band(areaId) -> {min,max}|null}. Returns {cards, counts}.
   */
  function build(o) {
    var day = o.day, half = o.half, multi = {}, cards = [], byKey = {};
    (o.places || []).forEach(function (p) { multi[p.area] = (p.thermos || []).length > 1; });
    function cardOf(aid, th) { return aid + '|' + (multi[aid] ? th : ''); }
    function add(aid, name, th, thName) {
      var k = cardOf(aid, th); if (byKey[k]) return byKey[k];
      var c = { key: k, area: aid, areaName: name, th: multi[aid] ? th : '', thName: multi[aid] ? thName : '' };
      cards.push(c); byKey[k] = c; return c;
    }
    (o.places || []).forEach(function (p) {
      if (multi[p.area]) p.thermos.forEach(function (x) { add(p.area, p.areaName, t(x.id), t(x.name) || t(x.id)); });
      else add(p.area, p.areaName, '', '');
    });
    var now = roundReadings(o.readings, cardOf, day, half);
    var prev = half === 'pm' ? roundReadings(o.readings, cardOf, day, 'am') : roundReadings(o.readings, cardOf, addDay(day, -1), 'pm');
    Object.keys(now).forEach(function (k) { if (!byKey[k]) { var r = now[k]; add(t(r.area_id), o.areaName ? o.areaName(t(r.area_id)) : t(r.area_id), t(r.thermometer_id), t(r.thermometer_id)); } });
    /* Every kept photo of this round has a card; none is dropped. A photo whose reading was amended
       (the Round's Amend keeps the old row) shows on the reading in force, marked via, so Matches links it there first.
       A second photo, or a photo on a reading that is not the card's, gets a card of its own. */
    var rid = {}, next = {}, own = {}, mine = [];
    (o.readings || []).forEach(function (r) { rid[t(r.id)] = r; if (t(r.corrects_id)) next[t(r.corrects_id)] = t(r.id); });
    (o.items || []).forEach(function (x) { if (x.state !== 'amended') own[x.reading + '|' + x.file] = 1; });
    (o.items || []).forEach(function (x) {
      var y = x;
      if (x.state === 'amended') {
        var cur = x.reading; for (var i = 0; i < 20 && next[cur]; i++) cur = next[cur];
        if (cur === x.reading || !rid[cur] || own[cur + '|' + x.file]) return;
        y = Object.assign({}, x, { reading: cur, via: x.reading, amended: '', state: 'unchecked', checked: null, shown: null });
        own[cur + '|' + x.file] = 1;
      }
      var r = rid[y.reading], at = r ? t(r.period_start) || t(r.taken_at) : '';
      if (r && at.slice(0, 10) === day && halfOf(at) === half) mine.push({ y: y, r: r });
    });
    mine.forEach(function (m) {
      var k = cardOf(t(m.r.area_id), t(m.r.thermometer_id)), c = byKey[k];
      if (c && now[k] && t(now[k].id) === m.y.reading && !c._x) { c._x = m.y; return; }
      var name = o.areaName ? o.areaName(t(m.r.area_id)) : (c ? c.areaName : t(m.r.area_id));
      cards.push({ key: k + '|' + m.y.reading + '|' + m.y.file, area: t(m.r.area_id), areaName: c ? c.areaName : name, th: c ? c.th : '', thName: c ? c.thName : '', _r: m.r, _x: m.y });
    });
    var counts = { all: cards.length, todo: 0, out: 0, noReading: 0, noPhoto: 0, photos: 0, checked: 0 };
    cards.forEach(function (c) {
      var r = c._r || now[c.key] || null, x = c._x || null, empty = !!r && /^y/i.test(t(r.room_empty));
      c.reading = r; c.item = x; c.empty = empty;
      c.min = r ? t(r.min_c) : ''; c.max = r ? t(r.max_c) : ''; c.by = r ? t(r.taken_by) : ''; c.at = r ? t(r.taken_at) : '';
      c.state = x ? x.state : 'none';
      var b = o.band ? o.band(c.area) : null, lo = num(c.min), hi = num(c.max), p = prev[c.key];
      c.high = !!b && ((hi !== null && hi > b.max) || (lo !== null && lo > b.max));
      c.low = !!b && ((lo !== null && lo < b.min) || (hi !== null && hi < b.min));
      c.noReading = !empty && !typed(r);
      c.noPhoto = !empty && !x;
      c.same = !!p && typed(r) && typed(p) && num(p.min_c) === lo && num(p.max_c) === hi;
      c.flagged = c.high || c.low || c.noReading || c.noPhoto || c.same;
      if (x) counts.photos++;
      if (x && (x.state === 'checked' || x.state === 'shown')) counts.checked++;
      if (x && x.state === 'unchecked') counts.todo++;
      if (c.high || c.low) counts.out++;
      if (c.noReading) counts.noReading++;
      if (c.noPhoto) counts.noPhoto++;
    });
    var first = cards.filter(function (c) { return c.flagged && c.state !== 'checked' && c.state !== 'shown'; });
    cards = first.concat(cards.filter(function (c) { return first.indexOf(c) < 0; }));
    return { cards: cards, counts: counts };
  }

  /** The newest day and half with a photo not yet checked; else today and now. */
  function start(items, today, hour) {
    var best = '';
    (items || []).forEach(function (x) { if (x.state === 'unchecked' && t(x.at) > best) best = t(x.at); });
    return best ? { day: best.slice(0, 10), half: halfOf(best) } : { day: today, half: hour >= 12 ? 'pm' : 'am' };
  }

  var FILTERS = [['all', 'All'], ['todo', 'To check'], ['out', 'Out of range'], ['noReading', 'No reading typed'], ['noPhoto', 'No photo']];
  function shows(c, f) {
    return f === 'all' || (f === 'todo' && c.state === 'unchecked') || (f === 'out' && (c.high || c.low))
      || (f === 'noReading' && c.noReading) || (f === 'noPhoto' && c.noPhoto);
  }
  function rest(v) { return v.cards.filter(function (c) { return c.state === 'unchecked' && !c.flagged; }); }

  function cardHtml(c, ctx, can) {
    var e = ctx.esc, x = c.item, pill = {
      unchecked: '<span class="pill w">To check</span>', checked: '<span class="pill">Approved</span>',
      shown: '<span class="pill ok">On records</span>', none: ''
    }[c.state] || '';
    var notes = [];
    if (c.empty) notes.push('Room empty.');
    if (c.noReading && x) notes.push('No reading typed for this round \u2014 type it from the photo.');
    else if (c.noReading) notes.push('No reading typed.');
    if (c.same) notes.push('Same Max and Min as the last round \u2014 was CLR pressed?');
    if (c.high) notes.push('Above the room range.');
    if (c.low) notes.push('Below the room range.');
    if (c.noPhoto) notes.push('No photo.');
    if (c.by || c.at) notes.push('Typed' + (c.by ? ' by ' + e(c.by) : '') + (c.at && ctx.hhmm ? ' at ' + e(ctx.hhmm(c.at)) : '') + '.');
    var ph = x ? '<button type="button" class="tpph" data-tp-big aria-expanded="false" aria-label="Enlarge photo"><img alt="Kept photo" data-pr-thumb="' + e(x.drive) + '"></button>'
      : '<div class="tpph" aria-hidden="true">' + (c.empty ? '' : 'No photo') + '</div>';
    var edit = can && x && c.state === 'unchecked';   /* only a card that can be checked takes typing; the rest show the numbers */
    var val = '<div class="tpv">' + (edit
      ? '<label>Min \u00b7 bottom right<input class="tp-min" inputmode="decimal" value="' + e(c.min) + '"></label>'
        + '<label>Max \u00b7 top right<input class="tp-max" inputmode="decimal" value="' + e(c.max) + '"></label>'
      : '<label>Min \u00b7 bottom right<b class="tp-min">' + (e(c.min) || '\u2013') + '</b></label><label>Max \u00b7 top right<b class="tp-max">' + (e(c.max) || '\u2013') + '</b></label>') + '</div>';
    var b = '';
    if (can && x && c.state === 'unchecked') b = '<button type="button" class="btn" data-pr-check>' + (c.noReading ? 'Save' : 'Approve') + '</button>'
      + (c.noReading ? '' : ' <button type="button" class="btn quiet" data-pr-reject>Reject</button>');
    if (can && x && c.state === 'checked') b = '<button type="button" class="btn quiet" data-pr-show>Show on records</button>';
    if (can && x && c.state === 'shown') b = '<button type="button" class="btn quiet" data-pr-withdraw>Withdraw</button>';
    if (!can && x && c.state !== 'none') b = '<span class="mut" data-tp-blocked>' + e(blockedWord(ctx)) + '</span>';
    return '<article class="tpc" data-tp-key="' + e(c.key) + '"' + (x ? ' data-pr-item="' + e(x.reading + '|' + x.file) + '" data-pr-state="' + e(c.state) + '"' : '') + '>'
      + '<div class="tph"><b>' + e(c.areaName) + '</b>' + (c.thName ? ' \u2013 ' + e(c.thName) : '') + ' ' + pill + '</div>'
      + ph + val + '<p class="tpn">' + notes.join(' ') + '</p>'
      + '<div class="tpdo">' + b + ' <span class="msg" role="status" data-pr-msg>' + e(FAIL[c.key] || '') + '</span></div></article>';
  }

  /* Why nothing can be approved on this device. ctx.why: '' (owner sign-in), 'off' (saving switched off here),
     'notowner' (this Google account is not an owner) or 'signin' (no Google sign-in, or it ended). */
  var WHY = {
    off: 'Saving is switched off on this device, so photos cannot be approved here.',
    notowner: 'This Google account cannot approve photos. Only the owner\u2019s account can.',
    signin: 'Sign in with Google to approve photos.'
  };
  var WHY_SHORT = { off: 'Saving is off on this device', notowner: 'Only the owner can approve', signin: 'Sign in to approve', setup: 'Photo checks are off' };
  function blockedWord(ctx) { return ctx.owner ? WHY_SHORT.setup : WHY_SHORT[ctx.why] || WHY_SHORT.signin; }
  function whyHtml(ctx) {
    if (ctx.owner) return '';
    var w = ctx.why && WHY[ctx.why] ? ctx.why : 'signin';
    return '<p data-tp-why>' + WHY[w] + (w === 'signin' ? ' <button type="button" class="btn" data-tp-signin>Sign in</button>' : w === 'off' ? ' <a href="#/admin">Settings</a>' : '') + '</p>';
  }

  /** The body of the Temperature photos fold. ctx: see the page's tpCtx(). */
  function html(ctx) {
    style();
    var e = ctx.esc, su = ctx.setUp, can = ctx.owner && su.ready;
    if (!S.day) { var s0 = start(ctx.items, ctx.today, ctx.hour); S.day = s0.day; S.half = s0.half; }
    var v = build({ items: ctx.items, readings: ctx.readings, places: ctx.places(S.day), day: S.day, half: S.half, band: function (aid) { return ctx.band(aid, S.day); }, areaName: ctx.areaName });
    var n = v.counts, list = v.cards.filter(function (c) { return shows(c, S.filter); }), left = rest(v).length;
    var top = '<p class="mut help">A photo shows on your records only after you approve it.</p>' + whyHtml(ctx)
      + (su.ready ? '' : ctx.owner ? '<p data-tp-setup><button type="button" class="btn" data-tp-on>Turn photo checks on</button> <span class="msg" role="status" data-tp-onmsg></span></p>' : '<p class="mut" data-tp-setup>Photo checks are off.</p>');
    var bar = '<div class="tpbar"><button type="button" class="btn quiet" data-tp-day="-1" aria-label="Day before">\u2039</button> <b data-tp-when>' + e(ctx.dmy(S.day)) + '</b> '
      + '<button type="button" class="btn quiet" data-tp-day="1" aria-label="Day after"' + (S.day >= ctx.today ? ' disabled' : '') + '>\u203a</button>'
      + '<span class="tpseg" role="group" aria-label="Round">' + ['am', 'pm'].map(function (h) { return '<button type="button" class="btn quiet" data-tp-half="' + h + '" aria-pressed="' + (S.half === h) + '">' + h.toUpperCase() + '</button>'; }).join('') + '</span>'
      + '<span class="mut" data-tp-count>' + n.checked + ' of ' + n.photos + ' checked</span></div>';
    var chips = '<div class="tpchips" role="group" aria-label="Show">' + FILTERS.map(function (f) {
      var c = f[0] === 'all' ? n.all : n[f[0]];
      return '<button type="button" class="btn quiet" data-tp-filter="' + f[0] + '" aria-pressed="' + (S.filter === f[0]) + '">' + f[1] + ' ' + c + '</button>';
    }).join('') + '</div>';
    var all = can && left && (S.filter === 'all' || S.filter === 'todo') ? '<p><button type="button" class="btn" data-tp-rest>All the rest look right</button> <span class="msg" role="status" data-tp-restmsg>' + e(FAIL._rest || '') + '</span></p>'
      : (FAIL._rest ? '<p><span class="msg" role="status" data-tp-restmsg>' + e(FAIL._rest) + '</span></p>' : '');
    if (!(ctx.items || []).length) return top + '<p class="mut" data-pr-empty>No photos yet. <a class="cb" href="#/round">Open The round</a></p>';
    var grid = list.length ? '<div class="tpgrid">' + list.map(function (c) { return cardHtml(c, ctx, can); }).join('') + '</div>'
      : '<p class="mut" data-pr-empty>' + (v.cards.length ? 'Nothing here.' : 'No round on this day. <a class="cb" href="#/round">Open The round</a>') + '</p>';
    return top + bar + chips + all + grid;
  }

  function saved(k) { return !!(k && k.ok && k.result && k.result.status === 'saved'); }

  /** Link the reading to its photo with a role; keeps the new row in the page's copy. */
  function linkAdd(ctx, x, role) {
    return ctx.sinkSend({ action: 'link_add', fields: { from_table: 'area_reading', from_id: x.reading, role: role, to_table: 'files', to_id: x.file, from_date: ctx.today, source: 'App, Temperature photos' }, request_id: ctx.sinkRid() }).then(function (k) {
      if (!saved(k)) return { ok: false, kept: !!(k && k.kept), msg: ctx.sinkMsg(k || {}) };
      var L = ctx.T['BLD-links.csv'] || (ctx.T['BLD-links.csv'] = []);
      L.push({ id: k.result.id || '', from_table: 'area_reading', from_id: x.reading, role: role, to_table: 'files', to_id: x.file, from_date: ctx.today, to_date: '', set_by: 'you', set_on: ctx.today });
      return { ok: true };
    });
  }
  async function check(ctx, x) {
    var r = x.via ? await linkAdd(ctx, x, 'evidence') : { ok: true };   /* via: its reading was removed, so link it first */
    return r.ok ? linkAdd(ctx, x, 'evidence_checked') : r;
  }
  /** Different numbers: a new reading corrects the old one (kept), then the photo joins it, checked. */
  async function correct(ctx, c, min, max) {
    var x = c.item, old = c.reading || {}, fl = { area_id: c.area, min_c: min, max_c: max, period_start: t(old.period_start) || x.at };
    if (t(old.thermometer_id)) fl.thermometer_id = t(old.thermometer_id);
    var r = await ctx.sinkSend({ table: 'area_reading', action: 'correct', corrects_id: x.reading, reason: 'Typed from the photo', fields: fl, request_id: ctx.sinkRid() });
    if (!saved(r)) return { ok: false, kept: !!(r && r.kept), msg: ctx.sinkMsg(r || {}) };
    var nid = r.result.id || '', R = ctx.T['BLD-area_reading.csv'] || (ctx.T['BLD-area_reading.csv'] = []);
    R.push(Object.assign({ id: nid, corrects_id: x.reading, taken_at: r.result.at || new Date().toISOString() }, fl));
    var nx = { reading: nid, file: x.file }, k1 = await linkAdd(ctx, nx, 'evidence'), k2 = k1.ok ? await linkAdd(ctx, nx, 'evidence_checked') : k1;
    return k2.ok ? k2 : { ok: false, msg: 'Corrected. The photo is not joined to the new reading: ' + k2.msg };
  }
  function current(ctx) {
    return build({ items: ctx.items, readings: ctx.readings, places: ctx.places(S.day), day: S.day, half: S.half, band: function (aid) { return ctx.band(aid, S.day); }, areaName: ctx.areaName });
  }

  /** Wire the fold. ctx is read fresh (getCtx) for each action, so it sees saved rows. */
  function bind(box, getCtx) {
    if (!box) return;
    var ctx0 = getCtx();
    Array.prototype.forEach.call(box.querySelectorAll('img[data-pr-thumb]'), function (img) {
      var id = img.getAttribute('data-pr-thumb');
      ctx0.photoFull(id).then(function (u) { if (u) { img.src = u; SEEN[id] = 1; } else img.replaceWith(document.createTextNode('Photo')); });
    });
    box.addEventListener('input', function (ev) {   /* numbers typed over the saved ones: Approve becomes Save correction */
      var card = ev.target.closest && ev.target.closest('[data-tp-key]'); if (!card) return;
      var b = card.querySelector('[data-pr-check]'), mn = card.querySelector('input.tp-min'), mx = card.querySelector('input.tp-max');
      if (!b || !mn || !mx || b.textContent === 'Save') return;
      var c = current(getCtx()).cards.filter(function (y) { return y.key === card.getAttribute('data-tp-key'); })[0]; if (!c) return;
      b.textContent = num(mn.value) === num(c.min) && num(mx.value) === num(c.max) ? 'Approve' : 'Save correction';
    });
    box.addEventListener('click', async function (ev) {
      var b = ev.target.closest && ev.target.closest('button'); if (!b || !box.contains(b)) return;
      var ctx = getCtx(), card = b.closest('[data-tp-key]');
      if (BUSY && !b.hasAttribute('data-tp-big')) return;   /* one save at a time: no second save of the same photo */
      if (b.hasAttribute('data-tp-big')) { var big = card.classList.toggle('big'); b.setAttribute('aria-expanded', String(big)); b.setAttribute('aria-label', big ? 'Make photo small' : 'Enlarge photo'); return; }
      if (b.hasAttribute('data-tp-day')) { S.day = ctx.addDay(S.day, +b.getAttribute('data-tp-day')); FAIL = {}; ctx.redraw(); return; }
      if (b.hasAttribute('data-tp-half')) { S.half = b.getAttribute('data-tp-half'); FAIL = {}; ctx.redraw(); return; }
      if (b.hasAttribute('data-tp-filter')) { S.filter = b.getAttribute('data-tp-filter'); ctx.redraw(); return; }
      if (b.hasAttribute('data-tp-signin')) { if (ctx.signIn) ctx.signIn(); return; }
      if (b.hasAttribute('data-pr-reject')) {   /* Reject: the numbers are wrong; type what the photo shows, then Save correction */
        var rmin = card && card.querySelector('input.tp-min'), rmsg = card && card.querySelector('[data-pr-msg]');
        if (rmin) { rmin.focus(); rmin.select(); }
        if (rmsg) rmsg.textContent = 'Type what the photo shows, then Save correction.';
        return;
      }
      if (b.hasAttribute('data-tp-on')) {
        var om = box.querySelector('[data-tp-onmsg]'); b.disabled = true; om.textContent = 'Saving\u2026';
        var res = await ctx.turnOn(); if (res.ok) { ctx.redraw(); return; } om.textContent = res.msg; b.disabled = false; return;
      }
      if (b.hasAttribute('data-tp-rest')) {
        /* only cards on screen, whose photo loaded here and whose boxes still hold the saved numbers */
        var drawn = {};
        Array.prototype.forEach.call(box.querySelectorAll('[data-tp-key]'), function (el) {
          var mn = el.querySelector('input.tp-min'), mx = el.querySelector('input.tp-max');
          drawn[el.getAttribute('data-tp-key')] = { min: mn ? mn.value : null, max: mx ? mx.value : null };
        });
        var todo = rest(current(ctx)).filter(function (c) {
          var d = drawn[c.key];
          return d && SEEN[c.item.drive] && (d.min === null || num(d.min) === num(c.min)) && (d.max === null || num(d.max) === num(c.max));
        }), rm = box.querySelector('[data-tp-restmsg]'), bad = 0, why = '';
        if (!todo.length) { rm.textContent = 'Nothing to check: check each card by itself.'; return; }
        BUSY = 1; b.disabled = true; rm.textContent = 'Saving\u2026'; FAIL = {};
        try { for (var i = 0; i < todo.length; i++) { var k = await check(ctx, todo[i].item); if (!k.ok) { bad++; why = k.msg; FAIL[todo[i].key] = k.msg; } } } finally { BUSY = 0; }
        FAIL._rest = bad ? bad + ' of ' + todo.length + ' not saved: ' + why : '';
        ctx.redraw(); return;
      }
      if (!card) return;
      var c = current(ctx).cards.filter(function (y) { return y.key === card.getAttribute('data-tp-key'); })[0], msg = card.querySelector('[data-pr-msg]');
      if (!c || !c.item) return;
      var r;
      try {
      if (b.hasAttribute('data-pr-check')) {
        var hi = ctx.temp1dp(card.querySelector('.tp-max').value), lo = ctx.temp1dp(card.querySelector('.tp-min').value);
        if (!hi.ok || !lo.ok || hi.val === '' || lo.val === '') { msg.textContent = 'Type Min and Max, 1 decimal place, e.g. 18.5'; return; }
        if (ctx.swapped && ctx.swapped(lo.val, hi.val)) { msg.textContent = ctx.swappedMsg; return; }
        BUSY = 1; b.disabled = true; msg.textContent = 'Saving\u2026';
        r = !c.noReading && num(lo.val) === num(c.min) && num(hi.val) === num(c.max) ? await check(ctx, c.item) : await correct(ctx, c, lo.val, hi.val);
      } else if (b.hasAttribute('data-pr-show')) { BUSY = 1; b.disabled = true; msg.textContent = 'Saving\u2026'; r = await linkAdd(ctx, c.item, 'inspector_view'); }
      else if (b.hasAttribute('data-pr-withdraw')) {
        BUSY = 1; b.disabled = true; msg.textContent = 'Saving\u2026';
        var id = c.item.shown && c.item.shown.id, w = await ctx.sinkSend({ action: 'link_end', fields: { id: id, to_date: ctx.today, reason: 'Withdrawn from records' }, request_id: ctx.sinkRid() });
        r = saved(w) ? { ok: true } : { ok: false, msg: ctx.sinkMsg(w || {}) };
        if (r.ok) (ctx.T['BLD-links.csv'] || []).forEach(function (l) { if (l.id === id) l.to_date = ctx.today; });
      } else return;
      } finally { BUSY = 0; }
      /* kept on this device: it is on its way, so the button stays off (no second save of the same photo) */
      if (r.ok) { delete FAIL[c.key]; ctx.redraw(); } else { FAIL[c.key] = r.msg; msg.textContent = r.msg; b.disabled = !!r.kept; }
    });
  }

  /** Open the screen on a given day and half (tests, deep links). */
  function show(day, half) { if (day) S.day = day; if (half) S.half = half; S.filter = 'all'; FAIL = {}; }

  return { build: build, start: start, html: html, bind: bind, show: show, halfOf: halfOf, addDay: addDay, style: style };
}));
