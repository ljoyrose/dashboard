/*!
 * Which check-log rows belong on the medicines register and the dog card.
 * Medicine given, and parasite control (flea, worm, tick). A drug used for a vet procedure does not.
 * The sheet is not changed.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedRows = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function str(v) { return String(v == null ? '' : v).trim(); }

  /** A check type whose rows are medicines: the medicine job, or parasite control. */
  function isMedCheck(t) {
    if (!t) return false;
    var k = str(t.type_key).toLowerCase(), lab = str(t.label).toLowerCase(), both = k + ' ' + lab;
    if (k === 'medicine' || k === 'parasites' || k === 'parasite') return true;
    return /\b(parasite|flea|wormer|worming|tick)\b/.test(both);
  }

  /* Parasite control products (wormers, flea and tick), one list for both uses below. */
  var PARASITE_RE = /\b(moxiclear|panacur|drontal|frontline|milprazon|milbemax|prazitel|veloxa|wormer|worming|flea|tick|nexgard|bravecto|simparica|advantage|advocate)\b/;
  /** A wormer, flea or tick product: routine parasite control (3 Dec 2026: the dose form fills its reason). */
  function parasiteProduct(product) { return PARASITE_RE.test(str(product).toLowerCase()); }
  /** A drug given for a vet procedure (anaesthetic, sedation, euthanasia), not a medicine the kennel gives. */
  function procedureDrug(product, note) {
    var s = (str(product) + ' ' + str(note)).toLowerCase();
    if (PARASITE_RE.test(s)) return false;
    return /\b(anaesth\w*|sedation|sedative|sedated|euthanas\w*|propofol|medetomidine|dexmedetomidine|butorphanol|buprenorphine|methadone|ketamine|isoflurane|sevoflurane|atipamezole|antisedan|vet procedure)\b/.test(s);
  }

  /** Same dog, same day, same product: one dose. A dose given under a course (1 Dec 2026) is one per planned slot, so
      twice a day is two doses. */
  function doseKey(dog, on, product, slot) {
    var prod = str(product).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!prod) return '';
    return str(dog) + '|' + str(on).slice(0, 10) + '|' + prod + (str(slot) ? '|' + str(slot) : '');
  }

  /** Rows that are not doses on the record: a dose replaced by an Amend or Remove (corrects_id), and a planned course
      dose that was not given (outcome not_given). The Remove row itself carries end_reason, so doseEnded drops it. */
  function notDoses(rows) {
    var gone = {};
    (rows || []).forEach(function (r) { if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
    return function (r) { return !!(r && ((r.id && gone[r.id]) || str(r.outcome) === 'not_given')); };
  }

  /** A dose row that has been ended: a reason, or a to_date before today. Today still counts. */
  function doseEnded(r, today) {
    if (str(r && r.end_reason)) return true;
    var to = str(r && r.to_date).slice(0, 10), day = str(today).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(to) && /^\d{4}-\d{2}-\d{2}$/.test(day) && to < day;
  }

  return { isMedCheck: isMedCheck, procedureDrug: procedureDrug, parasiteProduct: parasiteProduct, doseKey: doseKey, doseEnded: doseEnded, notDoses: notDoses };
}));
