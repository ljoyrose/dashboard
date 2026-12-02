/*!
 * BLDMedsPdf - finding medicine doses in the text of a vet PDF (2 Dec 2026; medicines import PR C). Pure functions only: the
 * import panel reads the PDF with the vendored pdf.js (cdhub/vendor/pdfjs, loaded only when a PDF is chosen) and passes
 * each page's text items here.
 *   linesFromPages(pages)            [{page, items: [{str, x, y, h}]}] -> [{page, text}]: items on one baseline make a line
 *   isScan(pages)                    true when the PDF has (next to) no text layer: a scan or a photo
 *   candidates(lines, {products})    lines that look like a dose: a date AND (a known medicine OR a dose like 2 ml / 1 tab)
 *   findDog(lines, dogs)             the one dog the PDF names (microchip first, then the stored name), else null
 *   toRows(cands, dog)               the candidates as CSV-like {headers, rows} for BLDMedsImport.preview
 * Conservative on purpose: a line without a readable date is never a dose, and every row read from a PDF starts unticked
 * in the panel. Works in a browser (window.BLDMedsPdf) and in Node (module.exports). No name is written in this file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedsPdf = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function str(v) { return String(v == null ? '' : v).trim(); }
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function real(y, m, d) { if (!(y >= 1900 && m >= 1 && m <= 12 && d >= 1)) return ''; return d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? y + '-' + pad(m) + '-' + pad(d) : ''; }

  /** Items on the same baseline (within half a line height) make one line, read left to right; pages keep their order. */
  function linesFromPages(pages) {
    var out = [];
    (pages || []).forEach(function (pg) {
      var items = (pg.items || []).filter(function (i) { return i && str(i.str); }).slice()
        .sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
      var lines = [];
      items.forEach(function (i) {
        var tol = Math.max(2, (+i.h || 10) * 0.5), l = lines.filter(function (x) { return Math.abs(x.y - i.y) <= tol; })[0];
        if (!l) { l = { y: i.y, parts: [] }; lines.push(l); }
        l.parts.push(i);
      });
      lines.sort(function (a, b) { return b.y - a.y; }).forEach(function (l) {
        var t = l.parts.sort(function (a, b) { return a.x - b.x; }).map(function (p) { return str(p.str); }).join(' ').replace(/\s+/g, ' ').trim();
        if (t) out.push({ page: pg.page, text: t });
      });
    });
    return out;
  }
  /** A scan or photo: fewer than 20 letters or digits of text on every page together. */
  function isScan(pages) {
    var n = 0;
    (pages || []).forEach(function (pg) { (pg.items || []).forEach(function (i) { n += str(i && i.str).replace(/[^A-Za-z0-9]/g, '').length; }); });
    return n < 20;
  }

  /** The first date in a line as {iso, at, end}: 2026-11-02, 02/11/2026 (day first), 2 Nov 2026. A date only real month first is not taken. */
  function dateIn(t) {
    var re = /\b(\d{4})-(\d{2})-(\d{2})\b|\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/ig, m;
    while ((m = re.exec(t))) {
      var iso = m[1] ? real(+m[1], +m[2], +m[3]) : m[4] ? real(+m[6], +m[5], +m[4]) : real(+m[9], MONTHS[m[8].toLowerCase()], +m[7]);
      if (iso) return { iso: iso, at: m.index, end: m.index + m[0].length };
    }
    return null;
  }
  var DOSE_RE = /\b(\d+(?:[.,]\d+)?)\s*(ml|mls|mg|mcg|g|tabs?|tablets?|caps?|capsules?|drops?)\b/i;
  var ROUTE_RE = /\b(oral(?:ly)?|by mouth|topical(?:ly)?|spot[- ]on|ear|eye|subcut(?:aneous)?|s\/c|injection)\b/i;
  var BATCH_RE = /\b(?:batch|lot)\s*(?:no\.?|number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-]{2,})/i;
  var VET_RE = /\b(?:vet|veterinary surgeon|prescribed by|prescriber)\s*[:\-]\s*([^,;\n]{3,60})/i;
  // route words taken out of a medicine read from the words before the dose (spot-on, ear and eye stay: they name products too)
  var MED_ROUTE_RE = /\b(oral(?:ly)?|by mouth|topical(?:ly)?|subcut(?:aneous)?|s\/c|injection)\b/ig;
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /**
   * Lines that look like a dose. opts.products: known medicine names (the kennel's product list and medicines already given).
   * A line counts only with a date AND either a known medicine or a dose pattern. Each: {page, raw, date, medicine, dose, route,
   * batch, vet}. The medicine is the known name when there is one, else the words between the date and the dose.
   */
  function candidates(lines, opts) {
    opts = opts || {};
    var names = (opts.products || []).map(str).filter(function (n) { return n.length >= 3; }).sort(function (a, b) { return b.length - a.length; });
    var all = (lines || []).map(function (l) { return l.text; }).join('\n'), vm = VET_RE.exec(all), vet = vm ? str(vm[1]) : '';   // the first "Vet: ..." line names the vet for every row
    var out = [];
    (lines || []).forEach(function (l) {
      var t = str(l.text), d = dateIn(t); if (!d) return;
      var known = names.filter(function (n) { return new RegExp('(^|[^A-Za-z0-9])' + esc(n) + '($|[^A-Za-z0-9])', 'i').test(t); })[0] || '';
      var dm = DOSE_RE.exec(t);
      if (!known && !dm) return;
      var med = known;
      if (!med) {
        var rest = (t.slice(0, d.at) + ' ' + t.slice(d.end)).replace(DOSE_RE, ' | ').split('|')[0];
        med = rest.replace(MED_ROUTE_RE, ' ').replace(BATCH_RE, ' ').replace(/[^A-Za-z0-9%.\-\/ ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
      }
      var rm = ROUTE_RE.exec(t), bm = BATCH_RE.exec(t);
      out.push({ page: l.page, raw: t, date: d.iso, medicine: med, dose: dm ? dm[1].replace(',', '.') + ' ' + dm[2].toLowerCase() : '', route: rm ? rm[1].toLowerCase() : '', batch: bm ? bm[1] : '', vet: vet });
    });
    return out;
  }

  /** The one dog the PDF names: a 15-digit microchip that is on the register, else one stored name; null when none or several. */
  function findDog(lines, dogs) {
    var text = (lines || []).map(function (l) { return l.text; }).join('\n'), byChip = {}, ids = {};
    (dogs || []).forEach(function (d) { var c = str(d.chip).replace(/\D+/g, ''); if (c) byChip[c] = d; });
    (text.match(/\d[\d ]{13,22}\d/g) || []).forEach(function (s) { var c = s.replace(/\D+/g, ''); if (c.length === 15 && byChip[c]) ids[byChip[c].id] = byChip[c]; });
    var found = Object.keys(ids);
    if (!found.length) (dogs || []).forEach(function (d) {
      var n = str(d.name); if (n.length < 2) return;
      if (new RegExp('(^|[^A-Za-z0-9])' + esc(n) + '($|[^A-Za-z0-9])', 'i').test(text)) ids[d.id] = d;
    });
    found = Object.keys(ids);
    return found.length === 1 ? ids[found[0]] : null;
  }

  /** CSV-like rows for the import preview. The dog goes in as its microchip (or its name) when found; the raw line is the note. */
  function toRows(cands, dog) {
    var headers = ['Date', 'Microchip', 'Dog', 'Medicine', 'Dose', 'Route', 'Batch', 'Vet', 'Note'];
    var rows = (cands || []).map(function (c, i) {
      return { n: i + 1, cells: [c.date, dog && str(dog.chip) ? str(dog.chip) : '', dog && !str(dog.chip) ? str(dog.name) : '', c.medicine, c.dose, c.route, c.batch, c.vet, 'PDF page ' + c.page + ': ' + c.raw] };
    });
    return { delimiter: ',', headers: headers, rows: rows };
  }

  return { linesFromPages: linesFromPages, isScan: isScan, candidates: candidates, findDog: findDog, toRows: toRows, dateIn: dateIn };
}));
