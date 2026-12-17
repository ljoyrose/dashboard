/*!
 * BLDOutboxPhotos - one row per photo waiting on this device in the outbox line (17 Dec 2026), loaded when one waits.
 *   BLDOutboxPhotos.rows(queue) -> HTML: room, thermometer (two in a room), morning or evening and day, or "Job photo"
 *     and its day, with Open (that Round slot), Remove (kept aside on this device; Undo brings it back) and, when the
 *     photo's own slot has no saved reading, "Keep with the <day> reading" (near).
 *   BLDOutboxPhotos.near(job) -> {id, date, th} or null: a saved reading in force of the same room, slot and thermometer
 *     (or one naming no thermometer) on that day or the day before or after, with no photo of its own kept or on its way.
 *     Never another thermometer's reading; never joined without the select.
 *   BLDOutboxPhotos.click(button) -> handles Open, Remove and Keep with.
 * Uses the page's own helpers (CD, T, ROUND, PQ and the pq and round functions). No names in here.
 */
(function (root) {
  'use strict';
  function slotOf(r) { var at = String(r.period_start || r.taken_at || ''); return { day: at.slice(0, 10), slot: (+at.slice(11, 13) || 0) < 12 ? 'am' : 'pm' }; }
  function near(j) {
    var rows = pqRows(), best = null;
    [0, -1, 1].forEach(function (o) {
      if (best) return;
      var d = new Date(Date.parse(j.date + 'T12:00:00Z') + o * 864e5).toISOString().slice(0, 10);
      rows.forEach(function (r) {
        var s = slotOf(r), th = r.thermometer_id || '';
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
      return '<div class="hob-row" data-outbox-photo="' + esc(j.id) + '"><span class="mut">'
        + esc(rd ? (a ? a.code : 'A room') + (tm ? ' ' + (tm.name || '') : '') + ' \u00b7 ' + (j.slot > 'am' ? 'evening' : 'morning') + ' \u00b7 ' + dmyShort(j.date)
          : 'Job photo \u00b7 ' + dmyShort(String(j.at).slice(0, 10)) + (lost ? ': it has no saved job to go with, so it cannot send' : '')) + '</span>'
        + (nr ? '<button type="button" class="btn" data-outbox-photo-join>Keep with the ' + esc(dmyShort(nr.date)) + ' reading</button>' : '')
        + (rd ? '<button type="button" class="btn quiet" data-outbox-photo-open>Open</button>' : '')
        + '<button type="button" class="btn quiet" data-outbox-photo-aside>Remove</button></div>';
    }).join('');
  }
  function click(t) {
    var id = t.closest('[data-outbox-photo]').getAttribute('data-outbox-photo'), pj = PQ.filter(function (j) { return j.id === id; })[0];
    if (!pj) return;
    if (t.hasAttribute('data-outbox-photo-open')) {
      ROUND_FOCUS = { area: pj.area, what: 'temp' }; CD._roundDate = pj.date; go('round');
      setTimeout(function () {   // then its own slot and thermometer, after the Round's own focus
        var c = document.querySelector('#main [data-area="' + CSS.escape(pj.area) + '"].card'), e = c && c.querySelector('.tmin[data-slot="' + pj.slot + '"]' + (pj.th ? '[data-th="' + CSS.escape(pj.th) + '"]' : ''));
        if (e) try { e.focus({ preventScroll: true }); } catch (x) {}
      }, 120);
      return; }
    if (t.hasAttribute('data-outbox-photo-join')) { var nr = near(pj); if (nr) { pj.fromId = nr.id; pj.date = nr.date; pj.th = nr.th; pqPut(pj); Promise.resolve(PQ_BUSY).then(pqRun); hubBoxDraw(); } return; }   // stored at once (a send under way may finish it first); sent after that send, never a minute later
    if (t.hasAttribute('data-outbox-photo-aside')) { pj.aside = new Date().toISOString(); pqPut(pj); pqRedraw(pj); }   // the Round slot is free again too
  }
  root.BLDOutboxPhotos = { rows: rows, near: near, click: click };
}(typeof self !== 'undefined' ? self : this));
