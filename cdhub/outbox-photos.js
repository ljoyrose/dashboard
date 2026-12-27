/*!
 * BLDOutboxPhotos - one row per photo waiting on this device in the outbox line (17 Dec 2026), loaded when one waits.
 *   BLDOutboxPhotos.rows(queue) -> HTML: room, thermometer (two in a room), AM or PM and day, or "Job photo"
 *     and its day, with Open (that Round slot), Remove (kept aside on this device; Undo brings it back) and, when the
 *     photo's own slot has no saved reading, "Keep with the <day> reading" (near).
 *     A row that cannot send now says why (pqWhy): waiting for its reading, for approval, sending, or not sent and why.
 *   BLDOutboxPhotos.near(job) -> {id, date, th} or null: a saved reading in force of the same room, slot and thermometer
 *     (or one naming no thermometer) on that day, or for a photo dated before today also the day before or after, with no
 *     photo of its own kept or on its way.
 *     Never another thermometer's reading; never joined without the select.
 *   BLDOutboxPhotos.click(button) -> handles Open, Remove and Keep with.
 * Uses the page's own helpers (CD, T, ROUND, PQ and the pq and round functions). No names in here.
 */
(function (root) {
  'use strict';
  function near(j) {
    var rows = pqRows(), best = null;
    var today = typeof todayISO === 'function' ? todayISO() : '';
    (j.date >= today ? [0] : [0, -1, 1]).forEach(function (o) {   // today's photo waits for today's slot: no other day
      if (best) return;
      var d = new Date(Date.parse(j.date + 'T12:00:00Z') + o * 864e5).toISOString().slice(0, 10);
      rows.forEach(function (r) {
        var s = pqSlotOf(r), th = r.thermometer_id || '';
        if (best || !r.id || r.area_id !== j.area || s.day !== d || s.slot !== j.slot) return;
        if (th && th !== (j.th || '')) return;   // never another thermometer's reading (17 Dec Bugbot)
        if (roundProofKept(r.id, d) || PQ.some(function (x) { return x !== j && x.fromId === r.id; })) return;   // a photo of its own, kept or on its way
        best = { id: r.id, date: d, th: th || j.th || '' };
      });
    });
    return best;
  }
  function rows(q) {
    return q.map(function (j) {
      var rd = (j.fromTable || 'area_reading') === 'area_reading', a = rd && (CD.allAreas || []).filter(function (x) { return x.id === j.area; })[0],
        tm = j.th && (T['BLD-thermometer.csv'] || []).filter(function (x) { return x.id === j.th; })[0],
        nr = rd && !j.fromId && !pqSaved(j) && near(j), lost = !rd && !j.fromId && !j.ids && !(j.rids || []).length && !(j.awaits || []).length;
      // the thermometer's name only when it is not the room's own code (never "3A.1/2 3A.1/2")
      return '<div class="hob-row" data-outbox-photo="' + esc(j.id) + '"><span class="mut">'
        + esc(rd ? (a ? a.code : 'A room') + (tm && tm.name && tm.name !== (a && a.code) && roundThermos(j.area, j.date).length > 1 ? ' ' + tm.name : '') + ' \u00b7 ' + (j.slot > 'am' ? 'PM' : 'AM') + ' \u00b7 ' + dmyShort(j.date)
          : 'Job photo \u00b7 ' + dmyShort(String(j.at).slice(0, 10)) + (lost ? ': it has no saved job to go with, so it cannot send' : '')) + '</span>'
        + (typeof pqWhy === 'function' && pqWhy(j) && !lost ? ' <small data-outbox-photo-why>' + esc(pqWhy(j)) + '</small>' : '')
        + (nr ? '<button type="button" class="btn" data-outbox-photo-join>Keep with the ' + esc(dmyShort(nr.date)) + ' reading</button>' : '')
        + (rd ? '<button type="button" class="btn quiet" data-outbox-photo-open>Open</button>' : '')
        + '<button type="button" class="btn quiet" data-outbox-photo-aside>Remove</button></div>';
    }).join('');
  }
  function click(t) {
    var id = t.closest('[data-outbox-photo]').getAttribute('data-outbox-photo'), pj = PQ.filter(function (j) { return j.id === id; })[0];
    if (!pj) return;
    if (t.hasAttribute('data-outbox-photo-open')) { ROUND_FOCUS = { area: pj.area, what: 'temp', slot: pj.slot, th: pj.th || '' }; CD._roundDate = pj.date; go('round'); return; }
    if (t.hasAttribute('data-outbox-photo-join')) { var nr = near(pj); if (nr) { pj.fromId = nr.id; pj.date = nr.date; pj.th = nr.th; pqPut(pj); Promise.resolve(PQ_BUSY).then(pqRun); hubBoxDraw(); } return; }   // stored at once (a send under way may finish it first); sent after that send, never a minute later
    if (t.hasAttribute('data-outbox-photo-aside')) { pj.aside = new Date().toISOString(); pj.why = 'removed'; pqPut(pj); pqRedraw(pj); }   // the Round slot is free again too; removed by the person: Send again never takes it
  }
  root.BLDOutboxPhotos = { rows: rows, near: near, click: click };
}(typeof self !== 'undefined' ? self : this));
