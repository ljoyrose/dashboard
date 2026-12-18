/*
 * Photos waiting on this phone, in the outbox line (17 Dec 2026, M16): each named, with Remove (kept aside on this phone,
 * never dropped); Undo puts every one set aside back and sends it on. Loaded by lib/outbox-line.js only when a photo waits
 * or was set aside.   BLDPhotoRows.draw(doc, box, po, el, btn)
 */
(function (root) {
  'use strict';
  function draw(doc, box, po, el, btn) {
    po.jobs().filter(function (j) { return !j.hold && !j.aside; }).forEach(function (j) {
      var p = el(doc, 'p', '', 'Photo waiting: ' + (j.label || 'job photo') + (j.date ? ' \u00b7 ' + j.date : '') + (j.err ? '. ' + j.err : '') + '. Kept on this device.');
      p.setAttribute('data-outbox-photo', j.id);
      var r = el(doc, 'div', 'row'); r.appendChild(p); r.appendChild(btn(doc, 'Remove', true, function () { po.aside(j.id); })); box.appendChild(r);
    });
    /* kept aside by this device, not by the person (18 Dec 2026): named for what happened, never as removed; Try again (not joined only) runs them again: a not-sent photo moves on when its save is sent again */
    [['not sent', 'not sent: the record was not saved. Kept aside on this device.', 'notsent'], ['no row', 'not joined to a record. Kept aside on this device.', 'norow']].forEach(function (w) {
      var ka = po.jobs().filter(function (j) { return j.aside && j.why === w[0]; });
      if (!ka.length) return;
      var k = el(doc, 'p', '', ka.length + ' photo' + (ka.length > 1 ? 's ' : ' ') + w[1]);
      k.setAttribute('data-outbox-photo-' + w[2], String(ka.length));
      var r3 = el(doc, 'div', 'row'); r3.appendChild(k);
      if (w[0] === 'no row') r3.appendChild(btn(doc, 'Try again', true, function () { ka.forEach(function (j) { po.undoAside(j.id); }); }));
      box.appendChild(r3);
    });
    var pa = po.asideList().filter(function (j) { return !j.why || j.why === 'removed'; });   // removed by the person
    if (pa.length) {
      var q = el(doc, 'p', '', pa.length + ' photo' + (pa.length > 1 ? 's' : '') + ' removed: kept aside on this device, not sent.');
      q.setAttribute('data-outbox-photo-aside', String(pa.length));
      var r2 = el(doc, 'div', 'row'); r2.appendChild(q); r2.appendChild(btn(doc, 'Undo', true, function () { po.undoAside(); })); box.appendChild(r2);
    }
  }
  var api = { draw: draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BLDPhotoRows = api;
}(typeof window !== 'undefined' ? window : this));
