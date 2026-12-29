/*!
 * BLDShowNote - what a person should see of a record's free text (note, reason, source and the like).
 * Screens show what a person typed and nothing else: text a script, import or job wrote (rule wording, where a row came
 * from, record ids, "Added by", "Scheduled by", a name-and-date stamp) stays in the sheet and the CSV and is not shown.
 * human(text) drops system clauses and keeps the rest. human(text, {table, col, how}) also: a dose's source is never
 * shown, and a dose count ("dose 2 of 4", "2 of 4") is an app note, never shown; a row recorded by an import or in bulk shows no note; a note with any system mark that a person did
 * not record (how not tapped, typed, site_tap, scanned, paper or owner_note) is hidden whole; in a note a person recorded,
 * only record ids, dose counts and system-only clauses are dropped.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDShowNote = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var Plain = (typeof module === 'object' && module.exports) ? require('./plain.js') : ((typeof BLDPlain !== 'undefined') ? BLDPlain : { plain: function (s) { return String(s == null ? '' : s); } });

  var STAMP = /^back-?fill(?:s|ed|ing)?\b/i, BY_SCRIPT = /^(?:imported|migrated|seeded)\s+(?:by|from)\s+(?:the\s+)?(?:script|system)\b/i;
  /* Marks of text a script wrote: record ids (clg-…, occ-…), provenance and rule wording. */
  var MARK = [
    /\b[a-z]{2,6}-(?=[a-z0-9-]*\d)[a-z0-9]+(?:-[a-z0-9]+)*\b/,
    /\b(?:added|scheduled|derived|copied|inherited|created|generated)\s+(?:by|from|in|at|with)\b/i,
    /\bimported\s+(?:by|from|in|at|with)\s+(?:(?:the|a)\s+)?(?:script|system|file|sheet|\S+\.[a-z]{2,4}\b)/i,
    /\banswer log\b|\bvoid\b|\blicen[cs]e-schedule\b|\bsupplied to stock\b|\bpack collected\b|\(vet file\)|\bdaily job\b|\bsupply row\b|\bvet record\b|\bamount from\b|\bre-placed\b|\bwhere\?/i,
    /\b\w+-\w+ rule\b|\brule \d|\bthe [\w-]+ rule\b|\brule\)/i,
    /\bdose \d+ of \d+\b|^\s*\d+ of \d+\s*[.,;]?\s*$/i,
    /\b(?:fed|done|added|checked|moved) by [A-Z][a-z]+(?: [A-Z][a-z]+)?\s*[;(]/,
    /\(\s*[A-Z][a-z]+,? \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?: \d{4})?[^)]*\)|,\s*[A-Z][a-z]+ \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?: \d{4})?\s*$/
  ];
  var PERSON = { tapped: 1, typed: 1, site_tap: 1, scanned: 1, paper: 1, owner_note: 1 };
  /* In a note a person recorded, only a record id (a prefix and a long number), a dose count or a system-only clause is dropped. */
  var PERSON_MARK = [/\b[a-z]{2,6}-\d{6,}/, MARK[5]];
  var NEVER = { 'dispense.source': 1 };
  function marked(p, marks) { marks = marks || MARK; for (var i = 0; i < marks.length; i++) if (marks[i].test(p)) return true; return false; }

  var DATE = /\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+\d{2,4})?|\d{4}-\d{2}-\d{2})\b/ig;

  /** True when the clause is only a system remark, plus maybe a name and a date. */
  function systemOnly(p) {
    var stamp = STAMP.test(p), rest = p.replace(stamp ? STAMP : BY_SCRIPT, ' '), undated = rest.replace(DATE, ' ');
    if (rest === p || (stamp && undated === rest)) return false;
    return !/[a-z0-9]/i.test(undated.replace(/\b(?:by|on|from)\b/ig, ' ').replace(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/, ' '));
  }

  function countOnly(p) {
    if (!marked(p, PERSON_MARK)) return false;
    return !/[a-z0-9]/i.test(p.replace(/\b[a-z]{2,6}-\d{6,}[a-z0-9-]*/g, ' ').replace(/\bdose \d+ of \d+\b|^\s*\d+ of \d+\s*[.,;]?\s*$/ig, ' ').replace(/\bfrom\b/ig, ' '));
  }

  /** The text to show. '' when there is nothing a person wrote. o: {table, col, how} when known. */
  function human(s, o) {
    o = o || {};
    if (NEVER[o.table + '.' + o.col]) return '';
    var how = String(o.how || '').toLowerCase();
    if (how === 'import' || how === 'bulk') return '';
    var raw = Plain.plain(s);
    if (!raw) return '';
    var person = !!PERSON[how];
    if (!person && marked(raw)) return '';   /* written by a script: the whole note stays off the screen */
    var kept = [];
    raw.split(/\s*(?:\||;|\n|\u2014)\s*|\.\s+/).forEach(function (bit) {
      var p = bit.trim();
      if (!p) return;
      if ((person ? countOnly(p) : marked(p)) || systemOnly(p)) return;
      kept.push(p);
    });
    return kept.join('. ').replace(/\s{2,}/g, ' ').trim();
  }

  return { human: human };
}));
