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
    var pa = po.asideList();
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
