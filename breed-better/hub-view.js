/*!
 * Breed Better in CD Hub: reads rule rows and draws scores. It writes nothing and holds no animal data.
 * Everything specific to a species, breed or scheme comes from rows. Needs BreedBetterScore (score.js).
 * Scores are worked out when the page loads and carry a Testing label until the owner signs the scoring off
 * (a date in BLD-score_scheme.signed_off_on, on or before today: D3, the owner 18 Nov 2026).
 *
 * Screens (the owner's design, 13 Nov 2026): five tabs at the bottom, always shown: Score, Evidence, Dogs, Calendar, More.
 * Each tab has its own address under #/breed (#/breed/calendar, #/breed/score.<animal id> ...), so Back and reload work.
 * Look: no fill at rest, pale grey (--hov) on hover or tap, no outline; colour sits in lines and icons only.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./score.js'), require('./dna-panel.js'), require('../cdhub/staff/lib/viewer-levels.js'), require('../cdhub/staff/lib/detail-head.js'), require('./add-dog.js'), require('../cdhub/staff/lib/due.js'));
  else root.BBHubView = factory(root.BreedBetterScore, root.BBDnaPanel, root.BLDViewerLevels, root.BLDDetailHead, root.BBAddDog, root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Score, Dna, Levels, DH, AddDog, Due) {
  'use strict';
  /* The product's name on screen comes from one constant, BB_NAME in cdhub/hub-nav.js (renamed 8 Dec 2026); file, table
     and function names keep "bb". Read at use, so a test can set it. */
  function nm() { return typeof BB_NAME === 'string' ? BB_NAME : ''; }

  var FILES = ['BLD-score_scheme.csv', 'BLD-score_band.csv', 'BLD-score_criterion.csv', 'BLD-score_point.csv', 'BLD-score_enrolment.csv',
    /* evidence only Breed Better reads; the hub already loads health_screen, dna_result, litter and subject_status */
    'BLD-fit_to_breed.csv', 'BLD-score_judgement.csv',
    /* saved dated scores (15 Nov 2026, draft names; written only when TABLE_ON_score_assessment is on) */
    'BLD-score_assessment.csv',
    /* optional settings rows: grade-to-colour bands for health results, and what each kind of outside viewer may see */
    'BLD-grade_band.csv', 'BLD-viewer_level.csv',
    /* the values typed on a Checks form (grade, certainty, answer), read onto their check_log row */
    'BLD-check_value.csv'];
  /* default words; a scheme row can change any of them with verdict_words, e.g. "unverified=To prove" */
  var VERDICT = { pass: 'Pass', below_target: 'Below target', unverified: 'Unverified', fail: 'Fail' };
  /* other words a scheme row may set the same way (verdict_words "to_prove=still to prove") */
  var EXTRA_WORDS = { to_prove: 'to prove' };
  var ORDER = ['pass', 'below_target', 'unverified', 'fail'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var words = VERDICT;
  var REASON = {
    no_source: 'Record type not set up yet', no_record: 'No record yet', not_judged: 'Not entered yet', expired: 'Out of date',
    undated: 'Record has no date', blank_answer: 'Blank on the record', no_rule_for_answer: 'Answer is not in the rules',
    recorded_unverified: 'Recorded, not scored yet', not_accepted: 'Not accepted yet'
  };
  /* reasons that mean "the current record is missing": they count as Due on the Calendar */
  var MISSING = { no_record: 1, not_judged: 1, undated: 1, blank_answer: 1 };
  var state = {
    from: null, unenrol: '', filter: '', dog: '', edit: '', many: '', editPushed: false, open: {}, q: '', sort: 'verdict', tab: 'dogs', sex: '', age: '', month: '',
    cal: 'due', calDay: '', calc: {}, focus: '', evKind: '', evCheck: ''
  }, last = null, memo = null;

  function t(v) { return v === undefined || v === null ? '' : String(v).trim(); }
  function isDate(v) { return /^\d{4}-\d{2}-\d{2}$/.test(t(v)); }
  /* D3 (the owner, 18 Nov 2026): the Testing label stays until the scheme row's signed_off_on holds a date (YYYY-MM-DD) on or
     before today. Blank, not a date, or a future date keeps the label. Signing off is that one cell; clearing it brings the label back. */
  function signedOff(r, today) { var d = t(r && r.signed_off_on); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= t(today); }
  var TESTING = '<span class="bb-v bb-test" title="Trial scores, not yet signed off">Testing</span>';

  /** 2026-03-02 -> "2 Mar 2026". Anything else is shown as it is. */
  function day(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(d));
    if (m && typeof BLDDates !== 'undefined') return BLDDates.long(t(d));   /* the one formatter (13 Nov 2026) */
    return m ? Number(m[3]) + ' ' + MON[Number(m[2]) - 1] + ' ' + m[1] : t(d);
  }

  /* the scheme row's verdict_words over a set of default words (only keys the set already has) */
  function wordsOver(base, scheme) {
    var w = Object.assign({}, base);
    t(scheme && scheme.verdict_words).split(';').forEach(function (pair) {
      var at = pair.indexOf('='), k = pair.slice(0, at).trim().toLowerCase().replace(/\s+/g, '_');
      if (at > 0 && w[k] && t(pair.slice(at + 1))) w[k] = t(pair.slice(at + 1));
    });
    return w;
  }
  /** The four verdict words only (main, #491). */
  function wordsFor(scheme) { return wordsOver(VERDICT, scheme); }
  /** The other words (to_prove), kept apart from the verdict words. */
  function extraWordsFor(scheme) { return wordsOver(EXTRA_WORDS, scheme); }
  function verdictOf(r) { return r.verdict || r.gate_result; }

  /** "field=value" pairs joined by ';' (the calculator's own form). Blank matches everything. */
  function fieldsMatch(spec, row) {
    if (!t(spec)) return true;
    return t(spec).split(';').every(function (pair) {
      var at = pair.indexOf('=');
      return at > 0 && t(row[pair.slice(0, at).trim()]).toLowerCase() === t(pair.slice(at + 1)).toLowerCase();
    });
  }

  /** Judged answers (programme and looks) for one animal: the newest row per check on or before the day. Keyed by check id,
   *  matched on the check's id or its key, so a later version of a check keeps its answer. */
  function judgementsFor(T, subjectId, criteria, asOf) {
    var rows = (T['BLD-score_judgement.csv'] || []).filter(function (j) {
      return j.subject_id === subjectId && t(j.answer) && (!isDate(j.judged_on) || j.judged_on <= asOf);
    });
    var out = {};
    criteria.forEach(function (c) {
      var mine = rows.filter(function (j) { return t(j.criterion_id) === c.id || (t(c.key) && t(j.criterion_id) === t(c.key)); })
        .sort(function (a, b) { return t(b.judged_on).localeCompare(t(a.judged_on)); });
      if (mine[0]) out[c.id] = { answer: t(mine[0].answer), by: t(mine[0].judged_by), on: t(mine[0].judged_on) };
    });
    return out;
  }

  /* Enrolments (the owner, 15 Nov 2026): the older score_enrolment rows, read as they are, and enrolled_in link rows
     (subject -> score_scheme, any course or certification later). Each from its from date to its to date, both inclusive. */
  function enrolments(T) {
    var out = [];
    (T['BLD-score_enrolment.csv'] || []).forEach(function (e) {
      out.push({ id: t(e.id), src: 'legacy', subject_id: t(e.subject_id), scheme_id: t(e.scheme_id), from: t(e.valid_from), to: t(e.to_date), off: /^false$/i.test(t(e.is_active)), reason: '' });
    });
    (T['BLD-links.csv'] || []).forEach(function (l) {
      if (t(l.role) !== 'enrolled_in' || !/^subjects?$/.test(t(l.from_table)) || !/^score_schemes?$/.test(t(l.to_table))) return;
      out.push({ id: t(l.id), src: 'link', subject_id: t(l.from_id), scheme_id: t(l.to_id), from: t(l.from_date), to: t(l.to_date), off: false, reason: t(l.end_reason) });
    });
    /* once an animal has a link row for a scheme, the links say it all: its older row for that scheme is no longer read */
    var linked = {}; out.forEach(function (e) { if (e.src === 'link') linked[e.subject_id + '|' + e.scheme_id] = 1; });
    return out.filter(function (e) { return e.src === 'link' || !linked[e.subject_id + '|' + e.scheme_id]; });
  }

  /* ---- The owner's set-up rows as saved (S1, 4 Dec 2026): append-only. A row naming another in corrects_id takes its
     place, under the ORIGINAL id, so sections, checks and enrolments that point at it still do; a correcting row with
     end_reason ends it on its to_date (R5: remove means end). A check (or section) saved again from a later date is a new version of the same key: the
     version before it ends the day before.
     Nothing here writes; the rows stay as saved. ---- */
  var SETUP_FILES = { 'BLD-score_scheme.csv': 'effective_from', 'BLD-score_band.csv': 'from_date', 'BLD-score_criterion.csv': 'from_date', 'BLD-score_point.csv': 'from_date' };
  var KEYED = { 'BLD-score_band.csv': 1, 'BLD-score_criterion.csv': 1 };
  function resolveRows(rows, fromCol, keyed) {
    var root = {}, latest = {};
    rows.forEach(function (r) {
      var c = t(r.corrects_id);
      if (!c) return;
      var top = root[c] || c;
      root[t(r.id)] = top; latest[top] = r;
    });
    var out = [];
    rows.forEach(function (r) {
      if (t(r.corrects_id)) return;
      var now = latest[t(r.id)];
      if (now && t(now.end_reason) && !t(now.to_date)) return;   /* an end with no last day (not saved by S1) hides it */
      if (!now) { out.push(r); return; }
      var c = {}; Object.keys(now).forEach(function (k) { c[k] = now[k]; });
      c.id = r.id; c.corrects_id = ''; c.fixed_by = t(now.id);
      out.push(c);
    });
    if (!keyed) return out;
    /* versions of one key: each ends the day before the next starts (a row with no date is the first) */
    var groups = {};
    /* a row with no key is keyed by its own id, as the calculator reads it (score.js keyOf): a move or a change from a date
       of such a row saves its id as the key, so both versions are one item */
    out.forEach(function (r) { var k = t(r.scheme_id) + '|' + (t(r.key) || t(r.id)); (groups[k] = groups[k] || []).push(r); });
    var ends = {};
    Object.keys(groups).forEach(function (g) {
      var vs = groups[g].slice().sort(function (a, b) { return t(a[fromCol]).localeCompare(t(b[fromCol])); });
      vs.forEach(function (r, i) {
        var next = vs[i + 1];
        if (next && t(next[fromCol]) && !t(r.to_date)) ends[t(r.id)] = addDays(t(next[fromCol]), -1);
      });
    });
    return out.map(function (r) {
      if (!ends[t(r.id)]) return r;
      var c = {}; Object.keys(r).forEach(function (k) { c[k] = r[k]; });
      c.to_date = ends[t(r.id)];
      if (fromCol !== 'from_date' && !c.from_date && t(c[fromCol])) c.from_date = c[fromCol];
      return c;
    });
  }
  var setupMemo = null;
  /** T with the four set-up tables read as above. The same object back while no set-up row has changed. */
  function setupView(T) {
    if (!T) return T;
    var sig = Object.keys(SETUP_FILES).map(function (f) { return (T[f] || []).length; }).join(',');
    var held = Object.keys(SETUP_FILES).map(function (f) { return T[f]; });
    if (!(setupMemo && setupMemo.sig === sig && setupMemo.held.every(function (x, i) { return x === held[i]; }))) {
      var res = {};
      Object.keys(SETUP_FILES).forEach(function (f) { if (T[f]) res[f] = resolveRows(T[f], SETUP_FILES[f], !!KEYED[f]); });
      setupMemo = { sig: sig, held: held, res: res };
    }
    /* a fresh copy each time (other tables can be added to T at any moment); the read set-up rows are kept */
    var out = {}; Object.keys(T).forEach(function (k) { out[k] = T[k]; });
    Object.keys(setupMemo.res).forEach(function (f) { out[f] = setupMemo.res[f]; });
    return out;
  }
  function withSetup(v) {
    if (!v || !v.T || v.setupRead) return v;
    var c = {}; Object.keys(v).forEach(function (k) { c[k] = v[k]; });
    c.rawT = v.T; c.T = setupView(v.T); c.setupRead = true;
    return c;
  }

  /** One result per enrolled animal, best first. { results, error, byId } */
  function compute(v) {
    var T = v.T, key = v.today + '|' + FILES.concat(['BLD-subject.csv', 'BLD-health_screen.csv', 'BLD-dna_result.csv', 'BLD-litter.csv', 'BLD-subject_status.csv', 'BLD-links.csv', 'BLD-breeding_rule.csv'])
      .map(function (f) { return (T[f] || []).length; }).join(',');
    /* the same row counts can hold different rows (a re-read after an edit): reuse only when every table is the very same one */
    var names = Object.keys(T).sort(), held = names.map(function (f) { return T[f]; });
    if (memo && memo.key === key && memo.names === names.join('|') && memo.held.every(function (x, i) { return x === held[i]; })) return memo;
    var all = enrolments(T);
    var out = { key: key, T: T, names: names.join('|'), held: held, results: [], byId: {}, error: '', ended: [], enrol: {}, young: {}, setUp: !!all.length };
    var subjects = {};
    (T['BLD-subject.csv'] || []).forEach(function (s) { subjects[s.id] = s; });
    var showFrom = showFromMonths(T, v.today);
    Object.keys(subjects).forEach(function (k) { if (tooYoung(showFrom, subjects[k].dob, v.today)) out.young[k] = 1; });
    var logs = null;
    var evidence = new Proxy({}, { get: function (o, name) {
      if (name === 'BLD-vaccination' && Due && Due.standingRows) return T[name + '.csv'] && Due.standingRows(T[name + '.csv']);
      if (name !== 'BLD-check_log') return T[name + '.csv'];
      return logs || (logs = withValues(T['BLD-check_log.csv'], T['BLD-check_value.csv'], T['BLD-check_type.csv']));
    } });
    var open = all.filter(function (e) { return !e.off && !(e.to && e.to < v.today) && !(e.from && e.from > v.today); });
    var isOpen = {}; open.forEach(function (e) { isOpen[e.subject_id] = 1; });
    /* kept for the Archive: an animal whose every enrolment has ended, with the latest one's dates and reason */
    var last = {};
    all.forEach(function (e) {
      if (out.young[e.subject_id] || isOpen[e.subject_id] || !(e.off || (e.to && e.to < v.today)) || !subjects[e.subject_id]) return;
      if (!last[e.subject_id] || (e.to || '') > (last[e.subject_id].to || '')) last[e.subject_id] = e;
    });
    Object.keys(last).forEach(function (k) { var e = last[k]; out.ended.push({ id: k, name: t(subjects[k].name), from: e.from, to: e.to, reason: e.reason, scheme_id: e.scheme_id }); });
    open.forEach(function (e) {
      if (out.enrol[e.subject_id]) return;   /* one score per animal: the first open enrolment */
      out.enrol[e.subject_id] = e;
      var subject = subjects[e.subject_id];
      if (!subject) { out.error = 'An enrolled animal is missing from the animal list.'; return; }
      if (out.young[e.subject_id]) return;   /* still enrolled; shown once old enough */
      /* the enrolment names one scheme; a later version of it (same name, species and breed) takes over on its own date */
      var schemes = T['BLD-score_scheme.csv'] || [];
      var named = schemes.filter(function (s) { return s.id === e.scheme_id; })[0];
      var scheme = named && Score.pickScheme(schemes.filter(function (s) {
        return t(s.name).toLowerCase() === t(named.name).toLowerCase() && t(s.breed).toLowerCase() === t(named.breed).toLowerCase();
      }), named.species_id, t(named.breed), v.today);
      if (!scheme) { out.error = 'An enrolled animal has no scheme in use.'; return; }
      var inScheme = function (r) { return r.scheme_id === scheme.id; };
      var bands = (T['BLD-score_band.csv'] || []).filter(function (b) { return inScheme(b) && t(b.kind) && Score.inForce(b, v.today); });
      var criteria = (T['BLD-score_criterion.csv'] || []).filter(inScheme);
      var ids = {}; criteria.forEach(function (c) { ids[c.id] = 1; });
      var points = (T['BLD-score_point.csv'] || []).filter(function (p) { return ids[p.criterion_id]; });
      try {
        var input = { scheme: scheme, bands: bands, criteria: criteria, points: points, subject: subject, evidence: evidence,
          judgements: judgementsFor(T, subject.id, criteria, v.today), asOf: v.today };
        var r = Score.score(input);
        r.name = t(subject.name); r.dob = t(subject.dob); r.bands = bands; r.words = wordsFor(scheme); r.extra = extraWordsFor(scheme); r.scheme = scheme; r.input = input; r.signed_off_on = t(scheme.signed_off_on);
        out.words = r.words;
        out.results.push(r); out.byId[r.subject_id] = r;
      } catch (err) { out.error = err.message; }
    });
    out.results.sort(function (a, b) {
      var d = ORDER.indexOf(verdictOf(a)) - ORDER.indexOf(verdictOf(b));
      /* within a verdict, by percent of what each animal could earn: a male and a female can have different totals */
      return d || (pct(b) - pct(a)) || a.name.localeCompare(b.name);
    });
    memo = out;
    return out;
  }

  function pct(r) { return r.points_available ? r.points_earned / r.points_available : 0; }
  function hasTarget(r) { return r.target !== '' && r.target !== undefined; }
  function total(r) { return r.points_earned + ' of ' + r.points_available + (hasTarget(r) ? ', target ' + r.target : ''); }
  function vpill(k, w) { return '<span class="bb-v bb-' + k + '">' + (w || words)[k] + '</span>'; }
  function pill(r) { return vpill(verdictOf(r), r.words); }
  function unv(r) { return r.points_unverified ? ', ' + r.points_unverified + ' ' + r.words.unverified.toLowerCase() : ''; }
  /** "Target x%. This animal y%." (the species word) when the scheme's target is a percent of points available. Both numbers are worked out. */
  function pctLine(r, v) {
    if (!r.scheme || !/^percent\b/i.test(t(r.scheme.target_is)) || !t(r.scheme.target_points) || !r.points_available) return '';
    return 'Target ' + t(r.scheme.target_points) + '%. This ' + spWords(v || last).one + ' ' + Math.round(100 * r.points_earned / r.points_available) + '%.';
  }

  /* Drawing only: verdict icons, the must-pass star, tab and section icons. No rule lives here. */
  var ICON = {
    pass: 'M5 12l5 5l10 -10', below_target: 'M6 9l6 6l6 -6', fail: 'M18 6l-12 12 M6 6l12 12',
    unverified: 'M8 8a3.5 3 0 0 1 3.5 -3h1a3.5 3 0 0 1 3.5 3a3 3 0 0 1 -2 3a3 4 0 0 0 -2 4 M12 19l0 .01',
    star: 'M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z',
    info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 9h.01 M11 12h1v4h1',
    award: 'M6 9a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M12 15l3.4 5.89l1.598 -3.233l3.598 .232l-3.4 -5.889 M6.802 12l-3.4 5.89l3.598 -.233l1.598 3.232l3.4 -5.889',
    folder: 'M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2',
    list: 'M9 6h11 M9 12h11 M9 18h11 M5 6v.01 M5 12v.01 M5 18v.01',
    cal: 'M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z M16 3v4 M8 3v4 M4 11h16',
    more: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M8 12h.01 M12 12h.01 M16 12h.01',
    right: 'M9 6l6 6l-6 6', left: 'M15 6l-6 6l6 6', down: 'M6 9l6 6l6 -6',
    sliders: 'M4 6h8 M16 6h4 M14 4v4 M4 12h2 M10 12h10 M8 10v4 M4 18h11 M19 18h1 M17 16v4',
    archive: 'M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-10 M10 12h4',
    history: 'M12 8v4l2 2 M3.05 11a9 9 0 1 1 .5 4 M3 20v-5h5',
    dna: 'M14.8 14.8a4 4 0 1 0 -5.6 -5.6a4 4 0 0 0 5.6 5.6z M9.2 20.5a4 4 0 1 0 -5.7 -5.7 M14.8 3.5a4 4 0 0 0 5.7 5.7',
    eye: 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6',
    mark: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    camera: 'M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2 M9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'
  };
  var VTEXT = { pass: '--ljr-5-text', below_target: '--ljr-3-text', unverified: '--ljr-6-text', fail: '--ljr-2-text' };
  var BANDVAR = { red: '--ljr-2', orange: '--ljr-3', yellow: '--ljr-4', green: '--ljr-5', blue: '--ljr-6', purple: '--ljr-7', white: '--line', black: '--ink' };
  function ic(d, size, colour) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="stroke:' + (colour || 'currentColor') + ';flex-shrink:0"><path d="' + d + '"/></svg>';
  }
  function star() {
    return '<svg class="bb-star" role="img" aria-label="Must pass" width="15" height="15" viewBox="0 0 24 24"><path d="' + ICON.star + '"/></svg>';
  }
  function vword(r) {
    var k = verdictOf(r);
    return '<span class="bb-vw">' + ic(ICON[k], 16, 'var(' + VTEXT[k] + ')') + r.words[k] + '</span>';
  }
  /* a band's colour cell may hold a kit word (red, orange...) or a #hex; anything else draws in the line grey */
  function bandColour(b) {
    var c = t(b.colour), k = BANDVAR[c.toLowerCase()];
    return k ? 'var(' + k + ')' : /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c) ? c : 'var(--line)';
  }
  /* Section icons (Style, 12 Nov 2026). Drawing only: a band row's own icon cell wins (a name below); otherwise its key picks one;
     a key not listed gets the plain circle. No rule lives here. */
  var SECICON = {
    target: 'M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0 M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
    star: ICON.star,
    heart: 'M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572',
    stethoscope: 'M6 4h-1a2 2 0 0 0 -2 2v3.5a5.5 5.5 0 0 0 11 0v-3.5a2 2 0 0 0 -2 -2h-1 M8 15a6 6 0 1 0 12 0v-3 M11 3v2 M6 3v2 M20 10m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    smile: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M9 10h.01 M15 10h.01 M9.5 15a3.5 3.5 0 0 0 5 0',
    family: 'M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2 M16 3.13a4 4 0 0 1 0 7.75 M21 21v-2a4 4 0 0 0 -3 -3.85',
    dna: 'M14.828 14.828a4 4 0 1 0 -5.656 -5.656a4 4 0 0 0 5.656 5.656z M9.172 20.485a4 4 0 1 0 -5.657 -5.657 M14.828 3.515a4 4 0 0 0 5.657 5.657',
    info: ICON.info,
    circle: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'
  };
  var SECKEY = { programme: 'target', gate: 'star', gates: 'star', must_pass: 'star', health: 'heart', health_screening: 'heart',
    fit_to_breed: 'stethoscope', ftb: 'stethoscope', temperament: 'smile', breeding: 'family', breeding_record: 'family', dna: 'dna', status: 'info' };
  function secIcon(b) {
    var own = t(b.icon).toLowerCase(), key = t(b.key).toLowerCase();
    return SECICON[own] || SECICON[SECKEY[key]] || (b.kind === 'gate' ? SECICON.star : SECICON.circle);
  }
  /** One section's result for its colour: the worst of its lines. Status sections have none. */
  function secResult(lines) {
    var gates = lines.filter(function (l) { return l.kind === 'gate'; }), pts = lines.filter(function (l) { return l.kind !== 'gate' && l.kind !== 'status'; });
    if (!gates.length && !pts.length) return '';
    if (gates.some(function (l) { return l.gate_outcome === 'fail'; })) return 'fail';
    if (gates.some(function (l) { return l.gate_outcome !== 'pass'; }) || pts.some(function (l) { return l.points === ''; })) return 'unverified';
    var got = 0, max = 0; pts.forEach(function (l) { got += Number(l.points) || 0; max += Number(l.points_max) || 0; });
    return got >= max ? 'pass' : 'below_target';
  }
  function sortBands(bands) { return bands.slice().sort(function (a, b) { return Number(a.sort_order) - Number(b.sort_order); }); }
  /** Points bands in their own order, each with what it can give, what was earned and what is still to prove. */
  function bandStats(r) {
    return sortBands(r.bands).filter(function (b) { return t(b.kind) === 'points'; }).map(function (b) {
      var o = { band: b, max: 0, earned: 0, unv: 0 };
      r.lines.forEach(function (l) {
        if (l.band_id !== b.id || l.points_max === '') return;
        o.max += Number(l.points_max) || 0;
        if (l.points === '') o.unv += Number(l.points_max) || 0; else o.earned += Number(l.points) || 0;
      });
      return o;
    }).filter(function (o) { return o.max > 0; });
  }
  /** One band's count: "n of m met" for must-pass, "x of y" points, from this animal's own lines (a skipped line is not counted). */
  function bandCount(r, b) {
    var lines = r.lines.filter(function (l) { return l.band_id === b.id; });
    if (t(b.kind) === 'gate') {
      var met = lines.filter(function (l) { return l.gate_outcome === 'pass'; }).length;
      return { text: met + ' of ' + lines.length + ' met', n: met, of: lines.length, lit: met > 0, attention: met < lines.length };
    }
    if (t(b.kind) === 'points') {
      var max = 0, got = 0;
      lines.forEach(function (l) { if (l.points_max !== '') max += Number(l.points_max) || 0; if (l.points !== '') got += Number(l.points) || 0; });
      return { text: fmt(got) + ' of ' + fmt(max), n: got, of: max, lit: got > 0, attention: lines.some(needsWork) };
    }
    return { text: '', n: 0, of: 0, lit: false, attention: false };
  }
  function fmt(n) { return String(Math.round(n * 10) / 10); }
  /** A line still to do: a must-pass not passed, points not proved, or a record due. Done lines are the rest. */
  function needsWork(l) {
    if (l.kind === 'gate') return l.gate_outcome !== 'pass' || !!l.due;
    if (l.kind === 'points') return l.points === '' || !!l.due;
    return false;
  }
  function attentionFirst(lines) {
    return lines.map(function (l, i) { return { l: l, i: i }; })
      .sort(function (a, b) { return (needsWork(b.l) - needsWork(a.l)) || a.i - b.i; }).map(function (x) { return x.l; });
  }

  function arc(c, rad, a, b) {
    function pt(x) { x = x * Math.PI / 180; return (c + rad * Math.sin(x)).toFixed(2) + ' ' + (c - rad * Math.cos(x)).toFixed(2); }
    return 'M' + pt(a) + 'A' + rad + ' ' + rad + ' 0 ' + (b - a > 180 ? 1 : 0) + ' 1 ' + pt(b);
  }
  /* The colour circle (tokens.css --ljr-rainbow, LJR slots 2 to 7), set out like the PPP circle.
     Six equal slices. The middle of red is at 12 o'clock, then clockwise: orange upper right, yellow lower
     right, green at the bottom, blue lower left, purple upper left. A section lands on a slice by its colour
     word, or by the hue of a #hex. Pale, grey, white and black are not slices. White is the middle and the
     rim. A slice with no section is still drawn in that rainbow colour, so purple shows when the scheme has
     no purple section. A section that does exist fills its slice only as far as it is earned. Angle 0 is 12 o'clock. */
  var RAINBOW = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  /** Rainbow word, or the hue of a saturated hex. Pale, grey, white, black and anything else are not a slice. */
  function rainbowSlot(colour) {
    var word = t(colour).toLowerCase();
    if (RAINBOW.indexOf(word) >= 0) return word;
    var hex = word.replace(/^#/, '');
    if (hex.length === 3) hex = hex.replace(/(.)/g, '$1$1');
    if (!/^[0-9a-f]{6}$/.test(hex)) return '';
    var ch = function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; };
    var r = ch(0), g = ch(2), b = ch(4);
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    var s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (s < 0.25 || l > 0.82 || l < 0.15) return '';
    var hue = 0;
    if (d) {
      if (max === r) hue = ((g - b) / d) % 6;
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
    }
    if (hue < 15 || hue >= 345) return 'red';
    if (hue < 45) return 'orange';
    if (hue < 70) return 'yellow';
    if (hue < 165) return 'green';
    if (hue < 255) return 'blue';
    return 'purple';
  }
  function bandScore(r, bands) {
    var max = 0, earned = 0, gates = 0, passed = 0, any = false;
    bands.forEach(function (b) {
      if (t(b.kind) === 'status') return;
      var lines = r.lines.filter(function (l) { return l.band_id === b.id; });
      if (t(b.kind) === 'gate') {
        if (!lines.length) return;
        any = true;
        gates += lines.length;
        passed += lines.filter(function (l) { return l.gate_outcome === 'pass'; }).length;
      } else if (t(b.kind) === 'points') {
        lines.forEach(function (l) {
          if (l.points_max === '') return;
          any = true;
          max += Number(l.points_max) || 0;
          if (l.points !== '') earned += Number(l.points) || 0;
        });
      }
    });
    if (!any) return null;
    var parts = [];
    if (max > 0) parts.push(earned / max);
    if (gates > 0) parts.push(passed / gates);
    return { ratio: Math.max(0, Math.min(1, parts.reduce(function (s, n) { return s + n; }, 0) / parts.length)), weight: (max || 0) + gates };
  }
  function ringSlot(colour, from, to, ratio, stroke) {
    var rad = 36, sw = 4;
    /* Round caps, so each slice ends in a curve rather than a flat cut. The path is inset far enough that the caps still leave a white gap. */
    var out = '<path data-bb-slot="' + colour + '" d="' + arc(42, rad, from, to) + '" fill="none" stroke-width="' + sw + '" stroke-linecap="round" style="stroke:var(--hov)"/>';
    if (ratio > 0) out += '<path data-bb-fill="' + colour + '" d="' + arc(42, rad, from, from + (to - from) * ratio) + '" fill="none" stroke-width="' + sw + '" stroke-linecap="round" style="stroke:' + stroke + '"/>';
    return out;
  }
  /** The score ring round the photo. Six slices whenever any section has a rainbow colour. */
  function ring(r) {
    var bands = r.bands || [];
    var placed = bands.some(function (b) { return t(b.kind) !== 'status' && rainbowSlot(b.colour); });
    if (!placed) return '';
    var slot = 360 / RAINBOW.length, shift = slot / 2;
    var out = '<circle cx="42" cy="42" r="42" fill="var(--card)"/>';
    RAINBOW.forEach(function (colour, n) {
      var mine = sortBands(bands).filter(function (b) { return t(b.kind) !== 'status' && rainbowSlot(b.colour) === colour; });
      /* 5 degrees each side: the round cap reaches back about 3 degrees, and a white gap remains. */
      var from = n * slot - shift + 5, to = (n + 1) * slot - shift - 5;
      var score = mine.length ? bandScore(r, mine) : null;
      /* No section for this colour: paint the whole slice in the rainbow colour. It is part of the circle, not a missing score. */
      var ratio = mine.length ? (score ? score.ratio : 0) : 1;
      var stroke = mine.length ? bandColour(mine[0]) : ('var(' + BANDVAR[colour] + ')');
      out += ringSlot(colour, from, to, ratio, stroke);
    });
    return '<svg class="bb-ring" width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">' + out + '</svg>';
  }
  function hubDog(v, id) { return (v.dogs && v.dogs[id]) || null; }
  /** The dog card's own photo (v.photoFor: the open main link, else the old photo cell unless that file ended); the old cell only without it. */
  function picOf(v, d) { if (!d) return ''; return v.photoFor ? v.photoFor(d) : (v.photoId ? v.photoId(d.photo) : ''); }
  /** The animal's photo in a circle, or a plain circle when there is none. The hub loads the picture. */
  function photo(v, r, big) {
    var d = hubDog(v, r.subject_id), pic = picOf(v, d);
    return '<span class="bb-ph' + (big ? ' bb-ph-big' : '') + '"' + (big ? ' data-bb-ring-big="1"' : '') + '>' + ring(r) + '<span class="bb-pic">' + (pic ? '<img class="dogphoto off" alt="" data-photo-id="' + v.esc(pic) + '" referrerpolicy="no-referrer">' : '') + '</span></span>';
  }
  /** "3 yrs 7 mths" on the given day. */
  function age(dob, today) {
    var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(dob)), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(today));
    if (!a || !b) return '';
    var m = (b[1] - a[1]) * 12 + (b[2] - a[2]) - (Number(b[3]) < Number(a[3]) ? 1 : 0);
    if (m < 0) return '';
    var y = Math.floor(m / 12), mm = m % 12;
    return [y ? y + (y === 1 ? ' yr' : ' yrs') : '', mm || !y ? mm + (mm === 1 ? ' mth' : ' mths') : ''].filter(Boolean).join(' ');
  }
  function months(dob, today) {
    var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(dob)), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(today));
    if (!a || !b) return null;
    var m = (b[1] - a[1]) * 12 + (b[2] - a[2]) - (Number(b[3]) < Number(a[3]) ? 1 : 0);
    return m < 0 ? null : m;
  }
  /* Age groups (the owner's mock-up; OV11, 15 Nov 2026): owner rows in the shared rule list, never fixed. For each group key,
     age_group.<key>.from_months, age_group.<key>.to_months and age_group.<key>.label, each dated (effective_from, to_date)
     with a source. A group needs from_months; to_months blank = no upper end; an animal is in it when
     from_months <= age in whole months < to_months. No rows: no filter. */
  /* the owner, 15 Nov 2026: "there are only 2 in sops". With no age_group rows, the two groups come from the owner's existing
     rule "Age a dog counts as an adult" (dog.adult_from_months, the row in force today): Puppy under it, Adult from it.
     Nothing new is seeded; no rule either = no filter. */
  function adultGroups(T, today) {
    var best = null;
    (T['BLD-breeding_rule.csv'] || []).forEach(function (r) {
      var from = t(r.effective_from), to = t(r.to_date);
      if (t(r.rule_key) !== 'dog.adult_from_months' || !/^\d+$/.test(t(r.value)) || !from || from > today || (to && to < today)) return;
      if (!best || from > t(best.effective_from) || (from === t(best.effective_from) && t(r.set_at) >= t(best.set_at))) best = r;
    });
    var n = best ? Number(t(best.value)) : 0;
    return n > 0 ? [{ key: 'puppy', label: cap(spWordsT(T, today).young), from: 0, to: n }, { key: 'adult', label: 'Adult', from: n, to: Infinity }] : [];
  }
  /* Records typed on the Checks screen (15 Nov 2026, OV11: the phone entry for Fit to Breed, health screens and judged
     answers is the existing Checks form, any industry): each check_log row carries the values typed on its form
     (BLD-check_value: field_key = value) as if they were its own columns, so a criterion can read e.g.
     answer_field=grade, evidence_match=check_type_id=cty-hips;certainty=final. A real column of the same name wins.
     Each row also carries check_type_key, the type_key of its check type (16 Nov 2026, OV11). A check type changes by a
     new dated row with a new id (cty-fit_to_breed-1, then -2) but keeps its type_key, so a criterion that matches
     check_type_key=fit_to_breed reads every version, past and future, with no list of ids anywhere. */
  function withValues(logs, values, types) {
    if (!logs) return logs;
    var kind = {};
    (types || []).forEach(function (c) { if (t(c.id) && t(c.type_key)) kind[t(c.id)] = t(c.type_key); });
    var by = {};
    (values || []).forEach(function (x) {
      var k = t(x.field_key), id = t(x.check_log_id);
      if (!k || !id || !/^[a-z][a-z0-9_]{0,40}$/.test(k)) return;
      (by[id] || (by[id] = {}))[k] = t(x.value);
    });
    return logs.map(function (r) {
      var add = by[t(r.id)], k = kind[t(r.check_type_id)];
      if (k && t(r.check_type_key) === '') { add = add ? Object.assign({}, add) : {}; add.check_type_key = k; }
      if (!add) return r;
      var o = {}; Object.keys(add).forEach(function (k) { o[k] = add[k]; });
      Object.keys(r).forEach(function (k) { if (t(r[k]) !== '' || o[k] === undefined) o[k] = r[k]; });
      return o;
    });
  }
  function ageGroups(T, today) {
    var own = ownGroups(T, today);
    return own.length ? own : adultGroups(T, today);
  }
  function ownGroups(T, today) {
    var g = {}, re = /^age_group\.([a-z0-9_]+)\.(from_months|to_months|label)$/;
    (T['BLD-breeding_rule.csv'] || []).forEach(function (r) {
      var m = re.exec(t(r.rule_key)), from = t(r.effective_from), to = t(r.to_date);
      if (!m || !from || from > today || (to && to < today)) return;
      var x = g[m[1]] || (g[m[1]] = { key: m[1], at: {} });
      if (x.at[m[2]] && x.at[m[2]] > from) return;   /* newest row in force wins */
      x.at[m[2]] = from; x[m[2]] = t(r.value);
    });
    return Object.keys(g).map(function (k) {
      var x = g[k], lo = x.from_months === undefined || x.from_months === '' ? NaN : Number(x.from_months), hi = x.to_months === undefined || x.to_months === '' ? Infinity : Number(x.to_months);
      return { key: k, label: x.label || k.replace(/_/g, ' '), from: lo, to: hi };
    }).filter(function (x) { return isFinite(x.from) && x.from >= 0 && !isNaN(x.to) && x.to > x.from; })
      .sort(function (a, b) { return a.from - b.from || a.label.localeCompare(b.label); });
  }
  /* Owner setting: one dated rule row, breed_better.show_from_months = whole months. A record younger than that
     (by date of birth) is left out of every list, count and card; its enrolment stays and it appears on the day it
     reaches that age. No row, 0 or no date of birth = shown. The newest row in force today wins. */
  var SHOW_KEY = 'breed_better.show_from_months';
  function showFromMonths(T, today) {
    var best = null;
    (T['BLD-breeding_rule.csv'] || []).forEach(function (r) {
      var from = t(r.effective_from), to = t(r.to_date);
      if (t(r.rule_key) !== SHOW_KEY || !/^\d+$/.test(t(r.value)) || !from || from > today || (to && to < today)) return;
      if (!best || from > t(best.effective_from) || (from === t(best.effective_from) && t(r.set_at) >= t(best.set_at))) best = r;
    });
    return best ? Number(t(best.value)) : 0;
  }
  function tooYoung(n, dob, today) { var m = n > 0 ? months(dob, today) : null; return m !== null && m < n; }
  function inAge(grp, dob, today) { var m = months(dob, today); return m !== null && m >= grp.from && m < grp.to; }
  function subLine(v, r) {
    var d = hubDog(v, r.subject_id);
    return [d && t(d.sex), age(r.dob, v.today)].filter(Boolean).join(', ');
  }

  /* ---- addresses: each tab has its own, so Back and reload keep it ---- */
  var TABKEY = { score: 'score', evidence: 'evidence', dogs: 'dogs', cal: 'calendar', more: 'more', system: 'system', archive: 'archive', history: 'history', dna: 'dna', viewers: 'viewers' };
  var KEYTAB = {}; Object.keys(TABKEY).forEach(function (k) { KEYTAB[TABKEY[k]] = k; }); KEYTAB.cal = 'cal';
  var DOG_TABS = { score: 1, evidence: 1, history: 1 };
  var MORE_TABS = { system: 1, archive: 1, history: 1, dna: 1, viewers: 1 };
  function href(tab, id) { return 'breed/' + TABKEY[tab] + (id && DOG_TABS[tab] ? '.' + encodeURIComponent(id) : ''); }
  /** A button that opens one animal's Score tab at one section (data-bb-sec), through the hub's own address change. */
  function secAttrs(esc, id, bandId) {
    return ' data-go="' + esc(href('score', id)) + '" data-bb-sec="' + esc(id) + '"' + (bandId ? ' data-bb-band-go="' + esc(bandId) + '"' : '');
  }

  /* Sort choices (11 Nov 2026). Verdict best to worst is the default; "Fail to Pass" is the one opt-in reverse. */
  var SORTS = [
    ['verdict', 'Verdict, Pass to Fail'], ['high', 'Score, highest %'], ['low', 'Score, lowest %'], ['name', 'Name, A to Z'],
    ['oldest', 'Oldest first'], ['youngest', 'Youngest first'], ['attention', 'Verdict, Fail to Pass']
  ];
  function byVerdict(a, b) { return ORDER.indexOf(verdictOf(a)) - ORDER.indexOf(verdictOf(b)); }
  function byName(a, b) { return a.name.localeCompare(b.name); }
  /* no date of birth sorts last either way */
  function byDob(dir) { return function (a, b) { return (!a.dob - !b.dob) || dir * a.dob.localeCompare(b.dob); }; }
  var SORT_FN = {
    verdict: function (a, b) { return byVerdict(a, b) || (pct(b) - pct(a)) || byName(a, b); },
    high: function (a, b) { return (pct(b) - pct(a)) || byVerdict(a, b) || byName(a, b); },
    low: function (a, b) { return (pct(a) - pct(b)) || byVerdict(a, b) || byName(a, b); },
    name: byName,
    oldest: function (a, b) { return byDob(1)(a, b) || byName(a, b); },
    youngest: function (a, b) { return byDob(-1)(a, b) || byName(a, b); },
    attention: function (a, b) { return byVerdict(b, a) || (pct(a) - pct(b)) || byName(a, b); }
  };
  function shownRows(c) {
    var f = state.filter, q = state.q.toLowerCase();
    var sx = state.sex, v = last || {}, ag = state.age && v.T ? ageGroups(v.T, v.today).filter(function (x) { return x.key === state.age; })[0] : null;
    return c.results.filter(function (r) {
      var d = hubDog(v, r.subject_id);
      return (!f || verdictOf(r) === f) && (!q || r.name.toLowerCase().indexOf(q) !== -1) && (!sx || (d && t(d.sex) === sx))
        && (!ag || inAge(ag, r.dob, v.today));
    })
      .sort(SORT_FN[state.sort] || SORT_FN.verdict);
  }
  function rowsHtml(v, c) {
    var esc = v.esc, shown = shownRows(c);
    return shown.length ? shown.map(function (r) {
      var k = verdictOf(r);
      return '<button type="button" class="bb-dog" data-bb-open="' + esc(r.subject_id) + '" data-go="' + esc(href('score', r.subject_id)) + '" style="--v:var(' + VTEXT[k] + ')">' + photo(v, r)
        + '<span class="bb-info"><span class="bb-l1"><span class="bb-name">' + esc(r.name) + '</span><span class="bb-big" aria-hidden="true">' + fmt(r.points_earned) + '</span></span>'
        + '<span class="bb-l2"><span>' + esc(subLine(v, r)) + '</span>' + vword(r) + '</span>'
        + '<span class="bb-pts">' + total(r) + unv(r) + dueCount(r) + '</span>' + secsHtml(r) + '</span></button>';
    }).join('') : '<p class="mut">None.</p>';
  }

  /* the row's section icons: in the section colour when it has points (or its must-pass checks are met), grey when nothing yet */
  function secsHtml(r) {
    var bands = r.bands.slice().sort(function (a, b) { return Number(a.sort_order) - Number(b.sort_order); }).filter(function (b) { return t(b.kind) !== 'status'; });
    if (!bands.length) return '';
    return '<span class="bb-secs">' + bands.map(function (b) {
      var lines = r.lines.filter(function (l) { return l.band_id === b.id; });
      var on = lines.some(function (l) { return l.kind === 'gate' ? false : Number(l.points) > 0; })
        || (lines.length && lines.every(function (l) { return l.kind !== 'gate' || l.gate_outcome === 'pass'; }) && lines.some(function (l) { return l.kind === 'gate'; }));
      return '<i class="' + (on ? '' : 'off') + '" title="' + t(b.label).replace(/"/g, '') + (on ? '' : ', nothing yet') + '">'
        + ic(secIcon(b), 15, on ? bandColour(b) : 'var(--line)') + '</i>';
    }).join('') + '</span>';
  }

  /* Species words (Style, 12 Nov 2026): from the scheme's species row, never fixed. common_name gives "Find a dog";
     plural_word, when the row has one, names the tab. With no row, neutral words. */
  /* The words for the animals, from the owner's own species row (BLD-species: common_name, plural_word, young_word,
     group_of_young_word), never written into the page (the owner, 4 Dec 2026: "cross-species ready"; no dog words in Breed Better).
     The species is the scheme's; a word the row does not have is the neutral one: animal, animals, young, birth group. */
  /* Her own words come first (the overseer's ruling, 4 Dec 2026: tenant-scoped dated owner setting rows in BLD-breeding_rule,
     rule_key species.<species id>.<word>, the newest in force wins); then the platform's BLD-species row; then the neutral word.
     BLD-species itself is reference data, never written from here. */
  function speciesWord(T, today, row, spId, field) {
    var r = today && spId ? ruleOn(T, 'species.' + spId + '.' + field, today) : null;
    return t(r && r.value) || t(row[field]);
  }
  function speciesOf(T) {
    var sch = (T['BLD-score_scheme.csv'] || [])[0] || {}, id = t(sch.species_id);
    var all = T['BLD-species.csv'] || [], lc = id.toLowerCase();
    var row = all.filter(function (x) { return lc && [t(x.id), t(x.code), t(x.common_name)].some(function (y) { return y.toLowerCase() === lc; }); })[0]
      || (all.length === 1 ? all[0] : {});   /* one species held: it is that one */
    return { row: row, id: t(row.id) || id };
  }
  function spWordsT(T, today) {
    T = T || {};
    var sp = speciesOf(T), w = function (f) { return speciesWord(T, today, sp.row, sp.id, f); };
    var name = w('common_name'), one = name.toLowerCase();
    return { one: one || 'animal', named: !!one, find: one ? 'Find ' + (/^[aeiou]/.test(one) ? 'an ' : 'a ') + one : 'Find',
      many: w('plural_word') || (name ? cap(name) + 's' : 'Animals'),
      young: w('young_word').toLowerCase() || 'young', group: w('group_of_young_word').toLowerCase() || 'birth group' };
  }
  function spWords(v) { return spWordsT(v && v.T, v && v.today); }
  function cap(w) { w = t(w); return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }

  function listHtml(v, c) {
    var esc = v.esc, f = state.filter;
    words = c.words || VERDICT;
    var counts = { '': c.results.length };
    c.results.forEach(function (r) { counts[verdictOf(r)] = (counts[verdictOf(r)] || 0) + 1; });
    var h = '<div class="bb-filt" role="group" aria-label="Filter by verdict">' + [''].concat(ORDER).map(function (k) {
      return '<button type="button" class="bb-f" data-bb-filter="' + k + '"' + (k ? ' style="--bb-hc:var(' + VTEXT[k] + ')"' : '') + ' aria-pressed="' + (f === k) + '">' + (words[k] || 'All') + ' <span class="cnt">' + (counts[k] || 0) + '</span></button>';
    }).join('') + '</div>';
    var tools = '<div class="bb-tools"><label class="bb-lab">' + esc(spWords(v).find) + '<input type="search" id="bbSearch" data-bb-search="1" placeholder="Name" autocomplete="off" value="' + esc(state.q) + '"></label>'
      + '<label class="bb-lab">Sort<select id="bbSort" data-bb-sort="1">' + SORTS.map(function (o) {
        return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>';
    /* sex: the words the hub holds, so another species' words show as they are */
    var sexes = {};
    c.results.forEach(function (r) { var d = hubDog(v, r.subject_id), x = d && t(d.sex); if (x) sexes[x] = (sexes[x] || 0) + 1; });
    var sk = Object.keys(sexes).sort();
    var sx = sk.length > 1 ? '<div class="bb-filt" role="group" aria-label="Filter by sex">' + [''].concat(sk).map(function (k) {
      return '<button type="button" class="bb-f" data-bb-sex="' + esc(k) + '" aria-pressed="' + (state.sex === k) + '">' + esc(k || 'Any sex') + (k ? ' <span class="cnt">' + sexes[k] + '</span>' : '') + '</button>';
    }).join('') + '</div>' : '';
    /* age groups: only when the owner has rows for them */
    var groups = ageGroups(v.T, v.today);
    var ag = groups.length ? '<div class="bb-filt" role="group" aria-label="Filter by age">' + [{ key: '', label: 'Any age' }].concat(groups).map(function (g) {
      var n = g.key ? c.results.filter(function (r) { return inAge(g, r.dob, v.today); }).length : 0;
      return '<button type="button" class="bb-f" data-bb-age="' + esc(g.key) + '" aria-pressed="' + (state.age === g.key) + '">' + esc(g.label) + (g.key ? ' <span class="cnt">' + n + '</span>' : '') + '</button>';
    }).join('') + '</div>' : '';
    return '<div class="bb-title"><h3 class="bb-h">All ' + esc(spWords(v).many.toLowerCase()) + '</h3><span class="bb-pts" id="bbShown">' + shownText(c) + '</span></div>'
      + addHtml(v, c)
      + tools + h + sx + ag + '<div id="bbList">' + rowsHtml(v, c) + '</div>';
  }
  function shownText(c) { return shownRows(c).length + ' of ' + c.results.length + ' shown'; }

  /** The animal's details from the hub, folded. Only what the hub holds is shown. */
  function infoHtml(v, r) {
    var esc = v.esc, d = hubDog(v, r.subject_id) || {}, pic = picOf(v, d);
    var chips = [t(d.sex), age(r.dob, v.today), r.dob ? 'Born ' + day(r.dob) : '', d.colour && t(d.colour.name), t(d.pat),
      t(d.chip) ? 'Chip ...' + t(d.chip).slice(-4) : '', d.littersAsDam && d.littersAsDam.length ? d.littersAsDam.length + ' ' + spWords(v).group + (d.littersAsDam.length === 1 ? '' : 's') : '',
      t(d.state)].filter(Boolean);
    return '<details class="card bb-infobox" data-meta="1" data-bb-band="__info"' + (state.open.__info ? ' open' : '') + '><summary>' + ic(ICON.info, 18, 'var(--muted)')
      + '<span class="bb-strong">Information</span><span class="bb-pts">' + esc([t(d.sex), age(r.dob, v.today)].filter(Boolean).join(', ')) + '</span>' + chev() + '</summary>'
      + '<div class="bb-infobd"><span class="bb-pic bb-pic88">' + (pic ? '<img class="dogphoto off" alt="" data-photo-id="' + esc(pic) + '" referrerpolicy="no-referrer">' : '') + '</span>'
      + '<span><span class="bb-strong">' + esc(r.name) + '</span><br><span class="bb-pts">' + esc(t(d.breed)) + '</span></span></div>'
      + '<div class="bb-chips">' + chips.map(function (x) { return '<span class="bb-tag">' + esc(x) + '</span>'; }).join('') + '</div></details>';
  }
  function chev() { return '<span class="bb-chev">' + ic(ICON.down, 18) + '</span>'; }

  /** Why this verdict, in plain words, from the lines themselves. */
  function whyHtml(r) {
    var k = verdictOf(r);
    var gates = r.lines.filter(function (l) { return l.kind === 'gate'; });
    if (k === 'fail') return 'Must pass not met: ' + gates.filter(function (l) { return l.gate_outcome === 'fail'; }).map(function (l) { return l.label_then; }).join(', ') + '.';
    if (r.gate_result === 'unverified') return 'Must pass still to prove: ' + gates.filter(function (l) { return l.gate_outcome === 'unverified'; }).map(function (l) { return l.label_then; }).join(', ') + '.';
    if (k === 'unverified') return r.points_unverified + ' points still to prove could reach the target.';
    if (k === 'below_target') return 'All must pass met. ' + fmt(r.target - r.points_earned) + ' points under the target.';
    return (gates.length ? 'All must pass met' : 'Scored') + (hasTarget(r) ? ', target reached.' : '.');
  }

  /** The verdict box: word, points, target (and the percent line), a bar split by section with the target marked, and why. */
  function verdictHtml(r, heroOnly) {
    var k = verdictOf(r), all = r.points_available || 0, st = bandStats(r);
    var lost = Math.max(0, all - r.points_earned - r.points_unverified);
    var bar = all ? st.map(function (o) {
      return (o.earned ? '<span style="width:' + (100 * o.earned / all) + '%;background:' + bandColour(o.band) + '" title="' + o.band.label + ': ' + fmt(o.earned) + ' of ' + o.max + '"></span>' : '')
        + (o.unv ? '<span class="bb-tp" style="width:' + (100 * o.unv / all) + '%;--c:' + bandColour(o.band) + '" title="' + o.band.label + ': ' + o.unv + ' ' + r.extra.to_prove + '"></span>' : '');
    }).join('') : '';
    var pl = pctLine(r);
    if (heroOnly) return { bar: all ? '<div class="bb-barw"><div class="bb-bar">' + bar + '</div>' + (hasTarget(r) ? '<span class="bb-tmark" style="left:' + Math.min(100, 100 * r.target / all) + '%" title="Target ' + r.target + '"></span>' : '') + '</div>' : '',
      three: '<div class="bb-three"><span><b>' + fmt(r.points_earned) + '</b> earned</span><span><b>' + r.points_unverified + '</b> ' + r.extra.to_prove + '</span><span><b>' + fmt(lost) + '</b> lost</span></div>', pl: pl, all: all };
    return '<div class="card bb-vbox" data-main="1" style="--v:var(' + VTEXT[k] + ')"><div class="bb-vtop"><span class="bb-vl">' + ic(ICON[k], 28, 'var(' + VTEXT[k] + ')')
      + '<span><span class="bb-pts">' + nm() + ' verdict</span><br><span class="bb-vword">' + r.words[k] + '</span></span></span>'
      + '<span class="bb-vr"><span class="bb-huge">' + fmt(r.points_earned) + '</span><br><span class="bb-pts">of ' + all + ' points</span>'
      + (pl ? '<br><span class="bb-pts bb-pct">' + pl + '</span>' : hasTarget(r) ? '<br><span class="bb-pts">Target ' + r.target + '</span>' : '') + '</span></div>'
      + (all ? '<div class="bb-barw"><div class="bb-bar">' + bar + '</div>' + (hasTarget(r) ? '<span class="bb-tmark" style="left:' + Math.min(100, 100 * r.target / all) + '%" title="Target ' + r.target + '"></span>' : '') + '</div>' : '')
      + '<div class="bb-three"><span>' + fmt(r.points_earned) + ' earned</span><span>' + r.points_unverified + ' ' + r.extra.to_prove + '</span><span>' + fmt(lost) + ' lost</span></div>'
      + '<p class="bb-why">' + whyHtml(r) + '</p><p class="bb-pts bb-scored" data-meta="1">Scored on ' + day(r.as_of) + '</p></div>';
  }

  /** The header on an animal's own tabs (4 Dec 2026, the owner: "name of dog is tiny", "page doesn't even have his photo").
   *  One row: Back, then a compact previous / "n of m" / next (as the list is filtered and sorted now; each keeps the tab).
   *  Under it the animal itself: its dog card main photo, large (or a plain square and Add photo, which opens the dog card's
   *  photo), the name as the page heading, sex and age, then the verdict and the score on one line. */
  function sexWord(x) { x = t(x).toUpperCase(); return x === 'M' ? 'Male' : x === 'F' ? 'Female' : t(x); }
  function dogHead(v, r, c, tab) {
    var esc = v.esc, list = shownRows(c), at = -1, d = hubDog(v, r.subject_id) || {}, pic = picOf(v, d);
    list.forEach(function (x, i) { if (x.subject_id === r.subject_id) at = i; });
    var prev = at > 0 ? list[at - 1] : null, next = at > -1 && at < list.length - 1 ? list[at + 1] : null;
    var step = function (x, label, icon) {
      return '<button type="button" class="bb-f bb-ico"' + (x ? ' data-go="' + esc(href(tab, x.subject_id)) + '"' : '') + ' data-bb-open="' + esc(x ? x.subject_id : '') + '" aria-label="' + label + (x ? ': ' + esc(x.name) : '') + '"' + (x ? '' : ' disabled')
        + '>' + ic(icon, 18) + '</button>';
    };
    var sub = [sexWord(d.sex), age(r.dob, v.today)].filter(Boolean).join(' · ');
    /* no photo: a plain square; in the hub it is the Add photo button, which opens this dog's card photo (Take / Upload) */
    var photoBox = pic ? photo(v, r, true)
      : v.photoFor ? '<button type="button" class="bb-dpic bb-dadd" data-go="dogs/' + esc(r.subject_id) + '" data-bb-photo="' + esc(r.subject_id) + '" aria-label="Add photo of ' + esc(r.name) + '">' + ic(ICON.camera, 24, 'var(--muted)') + '<span>Add photo</span></button>'
      : '<span class="bb-dpic" aria-hidden="true">' + ic(ICON.camera, 24, 'var(--muted)') + '</span>';
    var add = '';
    var nav = '<div class="bb-nav"><button type="button" class="bb-f" data-bb-back="1" data-go="breed/dogs">' + ic(ICON.left, 18) + 'Back</button>'
      + (list.length > 1 ? '<span class="bb-pn">' + step(prev, 'Previous', ICON.left) + '<span class="bb-pts">' + (at + 1) + ' of ' + list.length + '</span>' + step(next, 'Next', ICON.right) + '</span>' : '')
      + '</div>';
    if (tab === 'score') {
      var k = verdictOf(r), hv = verdictHtml(r, true);
      return nav + '<div class="card bb-vbox bb-hero" data-main="1" style="--v:var(' + VTEXT[k] + ')"><div class="bb-hrow bb-dhead" data-subject-head data-bb-dog="' + esc(r.subject_id) + '"><span class="bb-dphoto">' + photoBox + add + '</span>'
        + '<span class="bb-dtext"><h3 class="bb-dname" data-subject>' + esc(r.name) + '</h3>' + (sub ? '<span class="bb-dsub">' + esc(sub) + '</span>' : '')
        + '<span class="bb-hscore"><span class="bb-huge">' + fmt(r.points_earned) + '</span><span class="bb-pts">of ' + hv.all + '</span></span>'
        + '<span class="bb-dscore">' + pill(r) + '</span></span></div>'
        + hv.bar + hv.three
        + '<p class="bb-why">' + whyHtml(r) + (hv.pl ? ' <span class="bb-pts bb-pct">' + hv.pl + '</span>' : '') + dueCount(r).replace(/^,\s*/, ' · ') + '</p><p class="bb-pts bb-scored" data-meta="1">Scored on ' + day(r.as_of) + '</p></div>';
    }
    return nav
      + '<div class="bb-head bb-dhead" data-subject-head data-bb-dog="' + esc(r.subject_id) + '"><span class="bb-dphoto">' + photoBox + add + '</span>'
      + '<span class="bb-dtext"><h3 class="bb-dname" data-subject>' + esc(r.name) + '</h3>'
      + (sub ? '<span class="bb-dsub">' + esc(sub) + '</span>' : '')
      + '<span class="bb-dscore">' + pill(r) + '<span>' + total(r) + unv(r) + dueCount(r) + '</span></span></span></div>';
  }

  /** One section card on the dog page: icon, label and count in the header; things to do first; done lines folded under "show done". */
  function bandHtml(v, r, b) {
    var esc = v.esc, lines = r.lines.filter(function (l) { return l.band_id === b.id; });
    if (!lines.length) return '';
    var n = bandCount(r, b), todo = attentionFirst(lines).filter(needsWork), done = lines.filter(function (l) { return !needsWork(l); });
    var head = t(b.kind) === 'status' ? '<span class="bb-tag">' + esc(lines.map(function (l) { return l.answer_then || REASON[l.unknown_reason] || ''; }).filter(Boolean).join(', ') || 'Not recorded') + '</span>'
      : '<span class="cnt wide bb-cnt' + (n.attention ? ' bb-att' : '') + '">' + n.text + '</span>';
    var body = todo.map(function (l) { return lineHtml(v, l, r.words, r); }).join('');
    if (done.length && todo.length) {
      var key = 'done-' + r.subject_id + '-' + b.id;
      body += '<details class="bb-showdone" data-bb-band="' + esc(key) + '"' + (state.open[key] ? ' open' : '') + '><summary>Show done <span class="cnt">' + done.length + '</span></summary>'
        + done.map(function (l) { return lineHtml(v, l, r.words, r); }).join('') + '</details>';
    } else body += done.map(function (l) { return lineHtml(v, l, r.words, r); }).join('');
    var res = secResult(lines);
    return '<details class="card bb-band" style="--bb:' + bandColour(b) + '" data-bb-band="' + esc(b.id) + '"' + (state.open[b.id] ? ' open' : '') + '><summary>'
      + '<span class="bb-sic">' + ic(secIcon(b), 18, bandColour(b)) + '</span><span class="bb-blabel">' + esc(b.label) + '</span>'
      + (res ? ' <span class="bb-res" style="color:var(' + VTEXT[res] + ')">' + ic(ICON[res], 16, 'var(' + VTEXT[res] + ')') + esc((r.words || words)[res] || '') + '</span>' : '')
      + ' ' + head + chev() + '</summary>' + body + '</details>';
  }

  function dogHtml(v, r, c) {
    var esc = v.esc;
    var dna = Dna ? Dna.card(v.T, r.subject_id, esc) : '';
    if (dna) dna = dna.replace('data-bb-band="__dna"', 'data-bb-band="__dna"' + (state.open.__dna ? ' open' : ''));
    /* the owner, 4 Dec 2026: the score first, then the groups; the animal's details are a side note, last */
    return dogHead(v, r, c, 'score') + savedHtml(v, r) + dna
      + sortBands(r.bands).map(function (b) { return bandHtml(v, r, b); }).join('') + galleryPart(v, r) + animalActsHtml(v, c, r.subject_id) + infoHtml(v, r);
  }

  /** The animal's photos below the scores (the shared list, staff/lib/gallery.js), shown even with none so one can be added.
   *  In the hub, v.gallery is the dog card's own Photos with the hub's handlers. On a page of its own, v.photos is the
   *  gallery adapter (list(id) -> BLDPhotos.forRecord result, plus addPhoto, setMain, remove; see gallery.js), bound in after(). */
  function galleryPart(v, r) {
    var p = v.photos, G = typeof BLDGallery !== 'undefined' ? BLDGallery : null;
    var g = v.gallery ? v.gallery(r.subject_id) : p && G ? G.html({ id: r.subject_id, table: 'subject' }, p.list(r.subject_id), p, { dog: true, keep: true, basic: true, open: !!GAL_SAID[r.subject_id], msg: GAL_SAID[r.subject_id] || '' }) : '';
    return g ? '<div class="bb-gal" data-bb-gallery>' + g + '</div>' : '<p class="bb-pts" data-bb-gallery>Photos are not set up yet.</p>';
  }

  function dueCount(r) {
    var n = r.lines.filter(function (l) { return l.due; }).length;
    return n ? ', ' + n + ' due' : '';
  }

  /** The Due level: shown beside the result, never a result itself. */
  function dueHtml(l) {
    if (l.due === 'overdue') return '<span class="bb-due bb-overdue">Overdue since ' + day(l.due_date) + '</span>';
    if (l.due === 'due_soon') return '<span class="bb-due">Due ' + day(l.due_date) + '</span>';
    return '';
  }

  /** What is still needed to prove a check: the check's own proof_label, else its guidance, else a dated record of it. */
  function toProve(r, l) {
    var crit = r && r.input ? r.input.criteria.filter(function (c) { return c.id === l.criterion_id; })[0] : null;
    var need = crit && (t(crit.proof_label) || t(crit.guidance));
    return 'To prove: ' + (need || 'a dated record of ' + t(l.label_then));
  }

  function lineHtml(v, l, w, r) {
    var esc = v.esc, res, mark = '';
  function cap(s) { s = t(s); return s.charAt(0).toUpperCase() + s.slice(1); }
    w = w || words;
    if (l.kind === 'gate') { res = vpill(l.gate_outcome, w); mark = ic(ICON[l.gate_outcome] || ICON.unverified, 16, 'var(' + (VTEXT[l.gate_outcome] || '--muted') + ')'); }
    else if (l.kind === 'status') res = '<span class="bb-pts">' + esc(plainWord(l.answer_then)) + '</span>';
    else {
      res = l.points === '' ? vpill('unverified', w) : '<span class="bb-pts">' + fmt(l.points) + ' of ' + l.points_max + '</span>';
      mark = ic(l.points === '' ? ICON.unverified : ICON.pass, 16, 'var(' + (l.points === '' ? VTEXT.unverified : '--muted') + ')');
    }
    var when = l.date_then ? ' · ' + esc(day(l.date_then)) : '';
    if (l.rules_then) when += ' · rules of that date';
    if (l.weight !== undefined && l.weight < 1) when += ' · at ' + l.age_months + ' months, ' + (l.weight === 0.5 ? 'half' : Math.round(l.weight * 100) + '%') + ' points';
    if (l.judged_by) when += ' · judged by ' + esc(l.judged_by);
    /* a held-back record says what it holds, in the record's own word: "Preliminary" */
    var why = l.unknown_reason === 'not_accepted' && l.held_then ? esc(cap(plainWord(l.held_then))) + (l.answer_then ? ': ' + esc(plainWord(l.answer_then)) : '') + when
      : l.unknown_reason ? (REASON[l.unknown_reason] || '') + when : (l.answer_then ? 'Recorded: ' + esc(plainWord(l.answer_then)) + when : '');
    if (l.due_date && !l.due) why += ' · due ' + esc(day(l.due_date));
    res += dueHtml(l);
    var unverified = l.gate_outcome === 'unverified' || (l.kind === 'points' && l.points === '');
    /* Open stays on this page. data-go would be caught by the hub and sent back to the dog list. */
    var openBtn = l.criterion_id ? ' <button type="button" class="bb-src" data-bb-edit="' + esc(l.criterion_id) + '">Open</button>' : '';
    /* the certificate at a glance: View beside Open when this result has one (its own, or the dog's Fit to Breed one) */
    var cert = r && l.evidence_id ? certsOf(v, l, r.subject_id).files.filter(function (f) { return f.url; })[0] : null;
    if (cert) openBtn += ' <a class="bb-src" data-bb-cert-view' + (cert.fid ? ' data-bb-viewfile="' + esc(cert.fid) + '"' : '') + ' href="' + esc(cert.url) + '" target="_blank" rel="noopener" aria-label="View certificate">' + ic(ICON.eye, 16) + 'View</a>';
    return '<div class="bb-line" data-bb-crit="' + esc(l.criterion_id) + '"><span class="bb-mk">' + mark + '</span><span class="bb-l">' + (l.kind === 'gate' ? star() : '') + esc(l.label_then) + '</span>' + res
      + '<span class="bb-why">' + why + openBtn + '</span>'
      + (unverified ? '<span class="bb-prove">' + esc(toProve(r, l)) + '</span>' : '') + '</div>';
  }

  /* A check whose evidence is the job log (evidence_source BLD-check_log, first match pair check_type_id=...) is saved from
     here as one check_log row: that check type, this dog, the day, and an outcome the save script accepts. The evidence_match
     text is the scoring rule's matcher, never shown (the owner 29 Nov 2026: no internal codes on the page). */
  var CHECK_OUTCOMES = [['ok', 'Yes / OK'], ['concern', 'Concern'], ['not_done', 'Not done']];
  /* A criterion may name its check by id (check_type_id=cty-x-1) or by its type_key (check_type_key=programme_looks, 20 Dec
     2026: the live scheme does, so every version of the check is read). To save, a key is resolved to the check type version in
     force today: the newest active one that has started, else the newest. */
  function typeIdForKey(key) {
    var types = (last && last.T && last.T['BLD-check_type.csv']) || [], today = (last && last.today) || '';
    var mine = types.filter(function (c) { return t(c.type_key) === key && t(c.id) && !/^(false|no|0)$/i.test(t(c.active)); });
    var started = mine.filter(function (c) { return !t(c.effective_from) || !today || t(c.effective_from) <= today; });
    var pick = (started.length ? started : mine).sort(function (a, b) { return t(a.effective_from) < t(b.effective_from) ? 1 : t(a.effective_from) > t(b.effective_from) ? -1 : 0; })[0];
    return pick ? t(pick.id) : '';
  }
  function checkTypeOf(crit) {
    if (t(crit.evidence_source).replace(/\.csv$/, '') !== 'BLD-check_log') return '';
    var m = /^\s*check_type_id\s*=\s*([^;]+)/.exec(t(crit.evidence_match));
    if (m) return t(m[1]);
    var k = /^\s*check_type_key\s*=\s*([^;]+)/.exec(t(crit.evidence_match));
    return k ? typeIdForKey(t(k[1])) : '';
  }
  /* A save to a table switched off on the save script (4 Dec 2026): the button stays live (the tap is kept on this phone and
     held until the switch is on) and a note beside it says so. v.tableOff(table) gives the note, or '' when the table is on
     or not known yet. */
  function saveBtn(v, table, label) {
    var off = v && v.tableOff ? v.tableOff(table) : '';
    return '<button type="submit" class="bb-f">' + label + '</button>' + (off ? '<p class="bb-pts" data-bb-off="' + v.esc(table) + '">' + v.esc(off) + '</p>' : '');
  }
  function checkForm(v, r, ctype, line) {
    var esc = v.esc, had = line && t(line.answer_then);
    return '<form class="card" data-bb-result="1" data-bb-ctype="' + esc(ctype) + '" data-bb-subject="' + esc(r.subject_id) + '">'
      + '<label class="bb-lab">Date' + dateShown(v, v.today) + '<input type="date" name="on" required max="' + esc(v.today) + '" value="' + esc(v.today) + '" data-date-shown></label>'
      + '<label class="bb-lab">Result<select name="outcome" required>' + CHECK_OUTCOMES.map(function (o) {
        return '<option value="' + o[0] + '"' + (had === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>'
      + '<label class="bb-lab">Note (needed for Concern or Not done)<input type="text" name="note" autocomplete="off"></label>'
      + saveBtn(v, 'check_log', 'Save result');
  }

  /* Where a check's result is saved from Breed Better (29 Nov 2026): the job log (above), or the vet's Fit to Breed form
     (evidence_source BLD-fit_to_breed, dated assessed_on), one field per check. Anything else is not saved from here. */
  function saveTarget(crit) {
    if (!crit) return null;
    var ctype = checkTypeOf(crit);
    if (ctype) return { kind: 'check', ctype: ctype };
    var src = t(crit.evidence_source).replace(/\.csv$/, ''), field = t(crit.answer_field);
    if (src === 'BLD-fit_to_breed' && field && /^[a-z_]+$/.test(field) && t(crit.date_field) === 'assessed_on') return { kind: 'ftb', field: field };
    return null;
  }
  /* The answers a check scores, read from its rule rows (BLD-score_point answer_match): is:x and in:x|y give words to pick;
     a range: rule means a number is typed. Nothing about the words is coded here. */
  function answerChoices(v, critId) {
    var words = [], numeric = false;
    function add(w) { w = t(w); if (w && words.indexOf(w) < 0) words.push(w); }
    (v.T['BLD-score_point.csv'] || []).forEach(function (p) {
      if (p.criterion_id !== critId) return;
      var r = t(p.answer_match), m;
      if ((m = /^is:(.+)$/.exec(r))) add(m[1]);
      else if ((m = /^in:(.+)$/.exec(r))) m[1].split('|').forEach(add);
      else if (/^range:/.test(r)) numeric = true;
    });
    return { words: words, numeric: numeric || !words.length };
  }
  function wordLabel(w) { w = String(w).replace(/_/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); }
  function answerControl(v, critId, had) {
    var esc = v.esc, ch = answerChoices(v, critId);
    if (ch.numeric) return '<label class="bb-lab">Result<input type="number" name="answer" inputmode="numeric" required value="' + esc(had || '') + '"></label>';
    return '<label class="bb-lab">Result<select name="answer" required>' + ch.words.map(function (w) {
      return '<option value="' + esc(w) + '"' + (had === w ? ' selected' : '') + '>' + esc(wordLabel(w)) + '</option>';
    }).join('') + '</select></label>';
  }
  function ftbForm(v, r, crit, target, line) {
    var esc = v.esc;
    return '<form class="card" data-bb-result="1" data-bb-ftb-field="' + esc(target.field) + '" data-bb-subject="' + esc(r.subject_id) + '">'
      + '<label class="bb-lab">Date of the vet check' + dateShown(v, line && line.date_then || v.today) + '<input type="date" name="on" required max="' + esc(v.today) + '" value="' + esc(line && line.date_then || v.today) + '" data-date-shown></label>'
      + answerControl(v, crit.id, line && t(line.answer_then))
      + '<label class="bb-lab">Note<input type="text" name="note" autocomplete="off"></label>'
      + saveBtn(v, 'fit_to_breed', 'Save result');
  }
  /* Same result for many dogs (the owner 29 Nov 2026: all 27 dogs' vet check on one day): every enrolled dog the check
     applies to, all ticked; one date and one result; saved one dog at a time, each its own row. */
  var manyMsg = { text: '', bad: false };
  function manyDogs(c, critId) {
    return (c.results || []).filter(function (r) { return (r.lines || []).some(function (l) { return l.criterion_id === critId; }); });
  }
  function manyHtml(v, c, critId) {
    var esc = v.esc;
    var crit = (v.T['BLD-score_criterion.csv'] || []).filter(function (x) { return x.id === critId; })[0], target = saveTarget(crit);
    if (!crit || !target) return '';
    var dogs = manyDogs(c, critId), label = t(crit.label) || 'Result', sw = spWords(v);
    var result = target.kind === 'check'
      ? '<label class="bb-lab">Result<select name="outcome" required>' + CHECK_OUTCOMES.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'
        + '<label class="bb-lab">' + esc('Note for each ' + sw.one + '. Needed for Concern or Not done.') + '<input type="text" name="note" autocomplete="off"></label>'
      : answerControl(v, critId, '') + '<label class="bb-lab">' + esc('Note for each ' + sw.one) + '<input type="text" name="note" autocomplete="off"></label>';
    return '<section class="bb-edit" data-bb-many-screen="' + esc(critId) + '" aria-label="' + esc('Same result for many ' + sw.many.toLowerCase() + ': ' + label) + '">'
      + '<button type="button" class="bb-f" data-bb-many-back="1">Back</button>'
      + '<h3 class="bb-h">' + esc(label) + '</h3>'
      + '<p class="bb-pts">' + esc('Untick any ' + sw.one + ' it doesn\'t apply to.') + '</p>'
      + '<form class="card" data-bb-many-form="' + esc(critId) + '">'
      + '<label class="bb-lab">Date' + dateShown(v, v.today) + '<input type="date" name="on" required max="' + esc(v.today) + '" value="' + esc(v.today) + '" data-date-shown></label>'
      + result
      + '<fieldset class="bb-many-dogs"><legend>' + esc(sw.many) + ' (' + dogs.length + ')</legend>' + dogs.map(function (r) {
        return '<label class="bb-lab bb-chk"><input type="checkbox" name="dog" value="' + esc(r.subject_id) + '" checked> ' + esc(r.name) + '</label>';
      }).join('') + '</fieldset>'
      + saveBtn(v, target.kind === 'check' ? 'check_log' : 'fit_to_breed', esc('Save for the ticked ' + sw.many.toLowerCase()))
      + '<p class="' + (manyMsg.bad ? 'bb-err' : 'bb-pts') + '" data-bb-many-msg role="status">' + esc(manyMsg.text) + '</p></form></section>';
  }

  /* The certificate on the record a line reads (29 Nov 2026: "certificate shown on the item"): the files linked to that
     record (role certificate or evidence), each with View, and Add certificate (Take photo, Choose photo or PDF). The host
     page lists and adds the files (v.certFiles, v.certOffer); nothing here when it cannot. */
  function certsOf(v, line, sid) {
    var table = t(line && line.evidence_table).replace(/^BLD-/, '').replace(/\.csv$/, ''), id = t(line && line.evidence_id);
    return { table: table, id: id, files: table && id && v.certFiles ? v.certFiles(table, id, { subject: sid, date: line.date_then }) || [] : [] };
  }
  function certHtml(v, line, sid) {
    var esc = v.esc, c = certsOf(v, line, sid), table = c.table, id = c.id;
    if (!table || !id || !v.certFiles) return '';
    var files = c.files;
    return '<div class="card" data-bb-cert="' + esc(table + ':' + id) + '"><h4 class="bb-h">Certificate</h4>'
      + (files.length ? '<ul class="bb-certs">' + files.map(function (f) {
        return '<li' + (f.other ? ' data-bb-cert-other' : '') + '>' + (f.other ? 'Certificate ' + esc(day(f.on)) : esc((typeof BLDFileName !== 'undefined' ? BLDFileName.shown(f.name) : f.name) || 'Certificate') + (f.on ? ' · ' + esc(day(f.on)) : '')) + (f.url ? ' <a class="bb-src"' + (f.fid ? ' data-bb-viewfile="' + esc(f.fid) + '"' : '') + ' href="' + esc(f.url) + '" target="_blank" rel="noopener">View</a>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="mut">No certificate kept with this record yet.</p>')
      + (v.certOffer && v.canWrite && v.canWrite() ? '<button type="button" class="bb-src" data-bb-cert-add="' + esc(table) + '" data-bb-cert-id="' + esc(id) + '">Add certificate</button><div data-bb-cert-host></div>' : '')
      + '</div>';
  }

  /** Add or edit one check's result. Replaces the dog page until Back. */
  /* the shared detail header, with a plain fallback when the page has not loaded staff/lib/detail-head.js */
  function head(v, o) {
    if (DH) return DH.html(o, v.esc);
    return '<button type="button" class="bb-f" data-bb-edit-back="1">Back</button><h3 class="bb-h" data-subject>' + v.esc(o.title) + '</h3><p class="bb-pts">' + v.esc(o.sub) + '</p>';
  }
  function lab(col) { return DH ? DH.label(col) : t(col).replace(/_/g, ' '); }
  /* the chosen date in words beside its label, "23 Feb 2023" (a phone's date box shows its own format); kept in step by the page */
  function dateShown(v, iso) { if (DH && DH.css) DH.css(); return '<span class="dhead-date" data-date-words>' + v.esc(DH ? DH.dateText(iso) : t(iso)) + '</span>'; }
  function editHtml(v, r, criterionId) {
    var esc = v.esc;
    var line = (r.lines || []).filter(function (l) { return l.criterion_id === criterionId; })[0];
    var crit = (v.T['BLD-score_criterion.csv'] || []).filter(function (c) { return c.id === criterionId; })[0];
    if (!line && !crit) return '';
    var label = (line && line.label_then) || (crit && t(crit.label)) || 'Result';
    var answer = crit ? t(crit.answer_field) : '';
    var date = crit ? t(crit.date_field) : '';
    var target = saveTarget(crit), ctype = target && target.kind === 'check' ? target.ctype : '';
    var have = line && t(line.answer_then);
    var title = (have ? 'Edit' : 'Add') + ' result';
    /* field labels in sentence case, never raw column names (4 Dec 2026): "tested_on" -> "Tested on"; the status field reads "Status" */
    var ansLabel = answer ? (answer === 'state' ? fieldLabel(answer) : lab(answer)) : 'Result';
    var dateLabel = date ? lab(date) : 'Date';
    var src = crit ? t(crit.evidence_source).replace(/\.csv$/, '') : '', own = src === 'BLD-subject_status';
    var picks = answer ? closedSet(v, criterionId, src, answer) : [], cur = t(line && line.answer_then);
    var when = t(line && line.date_then) || (own ? v.today : '');
    /* the shared detail header (staff/lib/detail-head.js): the dog is the heading, with its photo; the check and what is
       being done under it; Back in the same row (4 Dec 2026, the owner: the dog's name was the least visible thing) */
    var d = hubDog(v, r.subject_id) || {}, pic = picOf(v, d);
    return '<section class="bb-edit" data-bb-edit-screen="' + esc(criterionId) + '" aria-label="' + esc(title + ': ' + label) + '">'
      + head(v, { title: r.name, sub: label + ' · ' + title.toLowerCase(), back: { attrs: { 'data-bb-edit-back': '1' } }, photoId: pic, expectPhoto: !!pic })
      + (target ? '<p><button type="button" class="bb-src" data-bb-many="' + esc(criterionId) + '">' + esc('Same result for many ' + spWords(v).many.toLowerCase()) + '</button></p>' : '')
      + (ctype ? checkForm(v, r, ctype, line) : target ? ftbForm(v, r, crit, target, line) : '<form class="card" data-bb-result="1"' + (own ? ' data-bb-own="1" data-bb-subject="' + esc(r.subject_id) + '"' : '') + '>'
      + (own ? '<p class="bb-pts" data-bb-own-status="1">' + esc(r.name + '\'s own status: it changes everywhere, not only in ' + nm() + '.') + '</p>' : '')
      + (answer ? (picks.length
        ? '<fieldset class="bb-lab bb-choices"><legend>' + esc(ansLabel) + '</legend><div class="bb-filt" role="radiogroup">' + picks.map(function (w) {
          return '<label class="bb-f bb-pick"><input type="radio" name="answer" value="' + esc(w) + '"' + (w.toLowerCase() === cur.toLowerCase() ? ' checked' : '') + '> ' + esc(w) + '</label>';
        }).join('') + '</div></fieldset>'
        : '<label class="bb-lab">' + esc(ansLabel) + '<input type="text" name="answer" value="' + esc(cur) + '" autocomplete="off"></label>') : '')
      + (date ? '<label class="bb-lab">' + esc(dateLabel) + dateShown(v, when) + '<input type="date" name="on" max="' + esc(v.today) + '" value="' + esc(when) + '" data-date-shown></label>' : '')
      + (own ? ownSave(v, date) : '<button type="submit" class="bb-f">Save result</button>'))
      + '<p class="bb-pts" data-bb-edit-msg role="status"></p></form>' + certHtml(v, line, r.subject_id) + '</section>';
  }

  /* The animal's own status (the owner, 4 Dec 2026): saved as a new subject_status row from a date, owner only, while the
     save script's TABLE_ON_subject_status is on. Off, or not known yet: Save stays off and says why (never a dead end). */
  function ownSave(v, hasDate) {
    var on = v.statusOn ? v.statusOn() : false;
    if (on !== true) return '<button type="submit" class="bb-f" disabled>Save</button><span class="bb-pts"> ' + (on === null ? 'Checking whether saving is on\u2026' : 'Changing the status is not switched on yet.') + '</span>';
    return (hasDate ? '' : '<label class="bb-lab">From<input type="date" name="from" max="' + v.esc(v.today) + '" value="' + v.esc(v.today) + '"></label>')
      + '<button type="submit" class="bb-f">Save</button>';
  }
  function ownSubmit(f, v, say) {
    var picked = f.querySelector('input[name=answer]:checked') || f.querySelector('input[type=text][name=answer]');
    var st = t(picked && picked.value), from = t((f.on && f.on.value) || (f.from && f.from.value));
    if (!st) { say('Pick a status.', true); return; }
    if (!from) { say('Pick the date.', true); return; }
    var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    say('Saving\u2026');
    Promise.resolve(v.saveStatus({ subject_id: f.getAttribute('data-bb-subject'), state: st, from_date: from }))
      .then(function () { state.edit = ''; state.editPushed = false; refresh(); },
        function (err) { if (btn) btn.disabled = false; say(plainErr(err) || 'Not saved. Try again.', true); });
  }

  /* A field's words for the page (the owner: no column names): a few known ones, else the field in sentence case. */
  var FIELD_WORDS = { state: 'Status', from_date: 'From', to_date: 'To', assessed_on: 'Date', tested_on: 'Date', happened_at: 'Date', on: 'Date' };
  function fieldLabel(k) { return FIELD_WORDS[t(k)] || sentence(plainWord(t(k))); }
  /** The values a result field can take, from her own rows: the check's answer rules first, else the values her records of
      that kind already hold (up to 12). None: the page offers a text box. */
  function closedSet(v, critId, src, field) {
    var w = answerChoices(v, critId);
    if (!w.numeric && w.words.length) return w.words;
    var o = [];
    (v.T[src + '.csv'] || []).forEach(function (x) { var y = t(x[field]); if (y && o.indexOf(y) < 0) o.push(y); });
    return o.length && o.length <= 12 ? o.sort() : [];
  }

  /* ---- the five tabs at the bottom (owner's design): Score, Evidence, Dogs, Calendar, More ---- */
  var TABS = [['score', 'Score', ICON.award], ['evidence', 'Evidence', ICON.folder], ['dogs', 'Animals', ICON.list], ['cal', 'Calendar', ICON.cal], ['more', 'More', ICON.more]];
  /** The animal an animal tab opens: the one chosen (or last viewed), else the first in the list as it is now. */
  function dogFor(c) { return state.dog || (c && (shownRows(c)[0] || c.results[0] || {}).subject_id) || ''; }
  function tabsHtml(v, c) {
    var on = MORE_TABS[state.tab] ? 'more' : state.tab, esc = v ? v.esc : function (s) { return s; }, id = dogFor(c);
    var many = spWords(v).many;   /* the Dogs tab takes the species word (Style, 12 Nov 2026) */
    return '<nav class="bb-tabs" aria-label="' + nm() + '">' + TABS.map(function (x) {
      var to = DOG_TABS[x[0]] && id ? href(x[0], id) : href(x[0]);
      return '<button type="button" class="bb-tab" data-bb-tab="' + x[0] + '" data-go="' + esc(to) + '"' + (on === x[0] ? ' aria-current="page"' : '') + '><span class="bb-tabic">' + ic(x[2], 20) + '</span><span class="bb-tabw">' + esc(x[0] === 'dogs' ? many : x[1]) + '</span></button>';
    }).join('') + '</nav>';
  }
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /** The Calendar's items, from the lines the calculator already worked out (no table of its own):
   *  done = a dated record still valid, on its own date; due / overdue = the date each check's rules give for its next record;
   *  missing = no current record at all (no date, listed apart). */
  function calItems(c, today) {
    var out = [];
    c.results.forEach(function (r) {
      r.lines.forEach(function (l) {
        if (l.kind === 'status') return;
        var base = { id: r.subject_id, dog: r.name, check: l.label_then, band: l.band_id };
        if (l.date_then && isDate(l.date_then) && !l.unknown_reason) out.push(Object.assign({ date: l.date_then, kind: 'done' }, base));
        if (l.due_date && isDate(l.due_date)) out.push(Object.assign({ date: l.due_date, kind: l.due_date < today ? 'overdue' : 'due' }, base));
        else if (MISSING[l.unknown_reason]) out.push(Object.assign({ date: '', kind: 'missing' }, base));
      });
    });
    return out.sort(function (a, b) { return (!a.date - !b.date) || a.date.localeCompare(b.date) || a.dog.localeCompare(b.dog) || a.check.localeCompare(b.check); });
  }
  var CAL_MODES = [['due', 'Due'], ['done', 'Done'], ['all', 'All']];
  var CAL_IN = { due: { due: 1, overdue: 1, missing: 1 }, done: { done: 1 }, all: { due: 1, overdue: 1, missing: 1, done: 1 } };
  var CAL_WORD = { done: 'Done', due: 'Due', overdue: 'Overdue', missing: 'Due' };
  var CAL_COLOUR = { done: VTEXT.pass, due: VTEXT.unverified, overdue: VTEXT.fail, missing: VTEXT.unverified };
  /** Due / Done / All counts: All = Due + Done. */
  function calCounts(items) {
    var n = { due: 0, done: 0, all: 0 };
    items.forEach(function (x) { if (x.kind === 'done') n.done++; else n.due++; });
    n.all = n.due + n.done;
    return n;
  }
  function calHtml(v, c) {
    var esc = v.esc, today = v.today, month = state.month || today.slice(0, 7);
    var items = calItems(c, today), soon = addDays(today, 30), mode = CAL_IN[state.cal] ? state.cal : 'due';
    var n = calCounts(items);
    var mine = items.filter(function (x) { return CAL_IN[mode][x.kind]; });
    var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
    var first = new Date(Date.UTC(y, m - 1, 1)), lead = (first.getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var has = {};
    mine.forEach(function (x) { if (x.date.slice(0, 7) === month) (has[x.date] = has[x.date] || []).push(x); });
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var iso = month + '-' + (d < 10 ? '0' : '') + d, xs = has[iso] || [];
      var cls = 'bb-day' + (iso === today ? ' bb-today' : '');
      if (!xs.length) { cells += '<span class="' + cls + '">' + d + '</span>'; continue; }
      var kinds = {}; xs.forEach(function (x) { kinds[x.kind] = 1; });
      var dots = ['overdue', 'due', 'done'].filter(function (k) { return kinds[k]; }).map(function (k) { return '<i style="background:var(' + CAL_COLOUR[k] + ')"></i>'; }).join('');
      cells += '<button type="button" class="' + cls + '" data-bb-day="' + iso + '" aria-pressed="' + (state.calDay === iso) + '" aria-label="' + day(iso) + ', ' + xs.length + ' ' + (xs.length === 1 ? 'item' : 'items') + '">' + d + '<span class="bb-dots">' + dots + '</span></button>';
    }
    var prev = addDays(month + '-01', -1).slice(0, 7), next = addDays(month + '-28', 7).slice(0, 7);
    var rows = mine.filter(function (x) { return x.date && (state.calDay ? x.date === state.calDay : x.date.slice(0, 7) === month); });
    var row = function (x) {
      return '<button type="button" class="bb-dog bb-calrow" style="--v:var(' + CAL_COLOUR[x.kind] + ')"' + secAttrs(esc, x.id, x.band) + '><span class="bb-info"><span class="bb-l1"><span class="bb-name">' + esc(x.dog) + ', ' + esc(x.check) + '</span>'
        + '<span class="bb-calw" style="color:var(' + CAL_COLOUR[x.kind] + ')">' + CAL_WORD[x.kind] + '</span></span>'
        + '<span class="bb-l2"><span>' + (x.date ? day(x.date) : 'No record yet') + '</span></span></span></button>';
    };
    /* DUE FIRST (4 Dec 2026, the owner: "0 due in the next 30 days" while the Due count said 220, and the month had no dots:
       overdue items sat on past months and the never-recorded ones in a fold under the grid). Three counts, each a button to
       its list; with Due (or All) on, the lists come first, by dog: Overdue (oldest first), No record, Due in 30 days.
       The month grid stays below for browsing by date. */
    var overdue = items.filter(function (x) { return x.kind === 'overdue'; }), missing = items.filter(function (x) { return x.kind === 'missing'; });
    var soonList = items.filter(function (x) { return x.kind === 'due' && x.date >= today && x.date <= soon; });
    var LISTS = [['overdue', 'Overdue', overdue], ['missing', 'No record', missing], ['soon', 'Due in 30 days', soonList]];
    var summary = '<div class="bb-filt bb-calsum" role="group" aria-label="Due">' + LISTS.map(function (x) {
      return '<button type="button" class="bb-f" data-bb-caljump="' + x[0] + '"' + (x[2].length ? '' : ' disabled') + '>' + x[1] + ' <span class="cnt">' + x[2].length + '</span></button>';
    }).join('') + '</div>';
    var byDog = function (xs) {
      var groups = [], at = {};
      xs.forEach(function (x) { if (!at[x.id]) { at[x.id] = { id: x.id, dog: x.dog, xs: [] }; groups.push(at[x.id]); } at[x.id].xs.push(x); });
      return groups.map(function (g) {
        return '<div class="bb-calgrp"><h4 class="bb-caldog">' + esc(g.dog) + '</h4>' + g.xs.map(function (x) {
          return '<button type="button" class="bb-dog bb-calrow" style="--v:var(' + CAL_COLOUR[x.kind] + ')"' + secAttrs(esc, x.id, x.band) + '><span class="bb-info"><span class="bb-l1"><span class="bb-name">' + esc(x.check) + '</span>'
            + (x.date ? '<span class="bb-calw" style="color:var(' + CAL_COLOUR[x.kind] + ')">' + day(x.date) + '</span>' : '') + '</span></span></button>';
        }).join('') + '</div>';
      }).join('');
    };
    var lists = mode === 'done' ? '' : LISTS.filter(function (x) { return x[2].length; }).map(function (x) {
      var key = 'cal-' + x[0];
      return '<details class="bb-calsec bb-showdone' + (x[0] === 'missing' ? ' bb-calnone' : '') + '" data-bb-band="' + key + '"' + (state.open[key] === false ? '' : ' open') + '><summary>' + x[1] + ' <span class="cnt">' + x[2].length + '</span>' + chev() + '</summary>' + byDog(x[2]) + '</details>';
    }).join('');
    var none = '<p class="mut">' + (state.calDay ? day(state.calDay) : MONTH[m - 1] + ' ' + y) + ': none</p>';
    return '<h3 class="bb-h">Calendar</h3>' + summary
      + '<div class="bb-filt" role="group" aria-label="Show">' + CAL_MODES.map(function (x) {
        return '<button type="button" class="bb-f" data-bb-cal="' + x[0] + '" aria-pressed="' + (mode === x[0]) + '">' + x[1] + ' <span class="cnt">' + n[x[0]] + '</span></button>';
      }).join('') + '</div>' + lists
      + '<div class="card bb-month"><div class="bb-mhead"><button type="button" class="bb-f bb-ico" data-bb-month="' + prev + '" aria-label="Previous month">' + ic(ICON.left, 18) + '</button>'
      + '<span class="bb-strong">' + MONTH[m - 1] + ' ' + y + '</span><button type="button" class="bb-f bb-ico" data-bb-month="' + next + '" aria-label="Next month">' + ic(ICON.right, 18) + '</button></div>'
      + '<div class="bb-grid bb-wd" aria-hidden="true"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div><div class="bb-grid">' + cells + '</div></div>'
      + (state.calDay ? '<div class="bb-dayon"><span class="bb-pts">Showing ' + day(state.calDay) + '</span><button type="button" class="bb-f" data-bb-day="">Show the whole month</button></div>' : '')
      + '<div class="bb-callist">' + (rows.length ? rows.map(row).join('') : none) + '</div>';
  }

  /* ---- Evidence: every dated record and judged answer the calculator reads for one animal. Read only, newest first. ---- */
  function tableWords(name) { var s = t(name).replace(/^BLD-/, '').replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
  var DOC_FIELDS = ['document_id', 'file_id', 'storage_ref', 'document'];
  /** [{key, kind, kindLabel, date, answer, doc, checks:[label]}], newest first. One record used by several checks is one item. */
  function evidenceItems(v, r) {
    var T = v.T, items = {}, order = [];
    var crit = r.input ? r.input.criteria.filter(function (c) { return Score.inForce(c, v.today); }) : [];
    crit.forEach(function (c) {
      var src = t(c.evidence_source);
      if (!src) return;
      if (src === 'judged') {
        (T['BLD-score_judgement.csv'] || []).filter(function (j) {
          return j.subject_id === r.subject_id && (t(j.criterion_id) === c.id || (t(c.key) && t(j.criterion_id) === t(c.key))) && (!isDate(j.judged_on) || j.judged_on <= v.today);
        }).forEach(function (j) { add('judged', 'Judged', 'judged|' + (t(j.id) || order.length), t(j.judged_on), t(j.answer), false, c); });
        return;
      }
      /* Checks records carry the values typed on their forms (main, Checks records), as the calculator reads them */
      var rows = src === 'BLD-check_log' ? (T['BLD-check_log.csv'] ? withValues(T['BLD-check_log.csv'], T['BLD-check_value.csv']) : null) : src === 'BLD-vaccination' && Due && Due.standingRows ? T['BLD-vaccination.csv'] && Due.standingRows(T['BLD-vaccination.csv']) : T[src + '.csv'];
      if (!rows) return;
      var sf = t(c.subject_field) || 'subject_id', df = t(c.date_field);
      rows.forEach(function (row, i) {
        if (row[sf] !== r.subject_id || !fieldsMatch(c.evidence_match, row)) return;
        if (df && isDate(row[df]) && row[df] > v.today) return;
        var doc = DOC_FIELDS.some(function (f) { return t(row[f]); });
        add(src, tableWords(src), src + '|' + (t(row.id) || i), df ? t(row[df]) : '', t(c.answer_field) ? t(row[c.answer_field]) : '', doc, c);
      });
    });
    function add(kind, label, key, date, answer, doc, c) {
      if (!items[key]) { items[key] = { key: key, kind: kind, kindLabel: label, date: date, answer: answer, doc: doc, checks: [], critIds: [] }; order.push(key); }
      var it = items[key];
      if (it.critIds.indexOf(c.id) < 0) { it.critIds.push(c.id); it.checks.push(t(c.label)); }
      if (!it.answer && answer) it.answer = answer;
    }
    return order.map(function (k) { return items[k]; }).sort(function (a, b) { return (!a.date - !b.date) || b.date.localeCompare(a.date); });
  }
  function evidenceHtml(v, r, c) {
    var esc = v.esc, all = evidenceItems(v, r);
    var kinds = {}, checks = {};
    all.forEach(function (x) { kinds[x.kind] = kinds[x.kind] || { label: x.kindLabel, n: 0 }; kinds[x.kind].n++; x.critIds.forEach(function (id, i) { checks[id] = x.checks[i]; }); });
    var docs = all.filter(function (x) { return x.doc; }).length;
    var shown = all.filter(function (x) {
      return (!state.evKind || (state.evKind === '__doc' ? x.doc : x.kind === state.evKind)) && (!state.evCheck || x.critIds.indexOf(state.evCheck) >= 0);
    });
    var f = '<div class="bb-filt" role="group" aria-label="Filter by kind"><button type="button" class="bb-f" data-bb-evkind="" aria-pressed="' + !state.evKind + '">All <span class="cnt">' + all.length + '</span></button>'
      + Object.keys(kinds).sort().map(function (k) {
        return '<button type="button" class="bb-f" data-bb-evkind="' + esc(k) + '" aria-pressed="' + (state.evKind === k) + '">' + esc(kinds[k].label) + ' <span class="cnt">' + kinds[k].n + '</span></button>';
      }).join('') + (docs ? '<button type="button" class="bb-f" data-bb-evkind="__doc" aria-pressed="' + (state.evKind === '__doc') + '">Documents <span class="cnt">' + docs + '</span></button>' : '') + '</div>';
    var sel = '<label class="bb-lab">Check<select data-bb-evcheck="1"><option value="">All checks</option>' + Object.keys(checks).map(function (id) {
      return '<option value="' + esc(id) + '"' + (state.evCheck === id ? ' selected' : '') + '>' + esc(checks[id]) + '</option>';
    }).join('') + '</select></label>';
    return dogHead(v, r, c, 'evidence') + '<p class="bb-strong bb-sub">' + esc(r.name) + '\'s evidence</p>'
      + f + sel + '<div class="bb-evlist">' + (shown.length ? shown.map(function (x) {
        return '<div class="card bb-ev" data-bb-ev="' + esc(x.key) + '"><span class="bb-evic">' + ic(x.doc ? ICON.folder : x.kind === 'judged' ? ICON.eye : ICON.list, 18) + '</span>'
          + '<span class="bb-info"><span class="bb-l1"><span class="bb-name">' + esc(plainWord(x.answer) || 'Recorded') + '</span><span class="bb-pts">' + (x.date ? day(x.date) : 'No date') + '</span></span>'
          + '<span class="bb-pts">' + esc(x.kindLabel) + (x.doc ? ' · document on file' : '') + '</span>'
          + '<span class="bb-pts">Used by: ' + esc(x.checks.join(', ')) + '</span></span></div>';
      }).join('') : '<p class="mut">No records yet.</p>') + '</div>';
  }

  /* ---- History: the animal's dated entries, and its score worked out again as of each date. Nothing is stored here.
     When saved scores are switched on (#644, the host gives saveScore), a score saved for a date is shown for that date
     instead of the worked-out one, marked Saved: it is what the page said then. ---- */
  function savedByDate(v, r) {
    var out = {};
    if (!v.saveScore) return out;
    (v.T['BLD-score_assessment.csv'] || []).filter(function (a) { return t(a.subject_id) === r.subject_id && t(a.scheme_id) === r.scheme_id && isDate(t(a.period).slice(0, 10)); })
      .sort(function (a, b) { return t(a.calculated_at).localeCompare(t(b.calculated_at)); })
      .forEach(function (a) { out[t(a.period).slice(0, 10)] = a; });   /* the latest save for a date wins */
    return out;
  }
  function historyRows(v, r) {
    var items = evidenceItems(v, r).filter(function (x) { return x.date; });
    var dates = {}; items.forEach(function (x) { (dates[x.date] = dates[x.date] || []).push(x); });
    var saved = savedByDate(v, r);
    Object.keys(saved).forEach(function (d) { if (d <= v.today && !dates[d]) dates[d] = []; });
    return Object.keys(dates).sort().reverse().map(function (d) {
      var a = saved[d];
      if (a) return { date: d, entries: dates[d], verdict: t(a.verdict), earned: Number(t(a.points_earned)) || 0, available: t(a.points_available), saved: true };
      var input = Object.assign({}, r.input, { asOf: d, judgements: judgementsFor(v.T, r.subject_id, r.input.criteria, d) });
      var s = null;
      try { s = Score.score(input); } catch (e) { s = null; }
      return { date: d, entries: dates[d], verdict: s ? verdictOf(s) : '', earned: s ? s.points_earned : '', available: s ? s.points_available : '' };
    });
  }
  function historyHtml(v, r, c) {
    var esc = v.esc, rows = historyRows(v, r);
    return backMore() + dogHead(v, r, c, 'history') + '<p class="bb-strong bb-sub">History</p>'
      + '<div class="card bb-hnow"><span class="bb-strong">Today</span> ' + vpill(verdictOf(r), r.words) + ' <span class="bb-pts">' + fmt(r.points_earned) + ' of ' + r.points_available + '</span></div>'
      + (rows.length ? rows.map(function (h) {
        return '<div class="card bb-hist" data-bb-hist="' + h.date + '"><div class="bb-l1"><span class="bb-strong">' + day(h.date) + '</span>'
          + (h.verdict && (r.words || words)[h.verdict] ? '<span>' + vpill(h.verdict, r.words) + ' <span class="bb-pts">' + fmt(h.earned) + ' of ' + esc(String(h.available)) + (h.saved ? ', saved' : '') + '</span></span>' : '') + '</div>'
          + h.entries.map(function (x) { return '<p class="bb-pts">' + esc(x.checks.join(', ')) + (x.answer ? ': ' + esc(plainWord(x.answer)) : '') + '</p>'; }).join('') + '</div>';
      }).join('') : '<p class="mut">No dated records yet.</p>');
  }

  /* ---- More ---- */
  function moreRow(tab, icon, label, extra, c) {
    return '<button type="button" class="bb-dog bb-more" data-bb-tab="' + tab + '" data-go="' + href(tab, DOG_TABS[tab] ? dogFor(c) : '') + '"><span class="bb-mic">' + ic(icon, 20) + '</span><span class="bb-name">' + label + '</span>'
      + (extra || '') + '<span class="bb-chev">' + ic(ICON.right, 18) + '</span></button>';
  }
  /* Inspector links are made on the owner's own page (the host gives its address as ownerPage); with none, say where to set it up */
  function inspectorHtml(v) {
    var u = t(v.ownerPage);
    return /^https:\/\//.test(u)
      ? '<a class="bb-dog" href="' + v.esc(u) + '" target="_blank" rel="noopener"><span class="bb-name">Inspector links</span><span class="bb-pts">Make, copy or stop a read-only link (owner page)</span></a>'
      : '<button type="button" class="bb-dog" data-go="admin/owner-url"><span class="bb-name">Inspector links</span><span class="bb-pts">Owner page link not set up yet. Add it in Settings.</span></button>';
  }
  function moreHtml(v, c) {
    return '<h3 class="bb-h">More</h3>'
      + moreRow('system', ICON.sliders, 'My system', '<span class="bb-pts">Groups, checks and points</span>')
      + moreRow('archive', ICON.archive, 'Archive', '<span class="cnt">' + c.ended.length + '</span>')
      + moreRow('history', ICON.history, 'History', '', c)
      + (Dna ? moreRow('dna', ICON.dna, 'DNA panel', '<span class="bb-pts">' + v.esc('Grades, chances per ' + spWords(v).young + ', set-up') + '</span>') : '')
      + (Levels ? moreRow('viewers', ICON.eye, 'Who sees what', '<span class="bb-pts">Inspector, vet, other breeder</span>') : '')
      + inspectorHtml(v);
  }
  function backMore() { return '<button type="button" class="bb-f" data-bb-tab="more" data-go="breed/more">' + ic(ICON.left, 18) + 'More</button>'; }
  function archiveHtml(v, c) {
    var esc = v.esc;
    return backMore() + '<h3 class="bb-h">Archive</h3><p class="bb-pts">Animals whose scoring has ended. Their records stay.</p>'
      + (c.ended.length ? c.ended.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (x) {
        return '<div class="card bb-arch"><span class="bb-strong">' + esc(x.name) + '</span><span class="bb-pts">' + (x.from ? 'From ' + day(x.from) : '') + (x.to ? (x.from ? ', to ' : 'To ') + day(x.to) : '') + (x.reason ? ': ' + esc(x.reason) : '') + '</span>'
          + '<span class="bb-acts">' + switchHtml(v, c, x.id, true) + ' ' + editSubjectHtml(v, x.id) + msgHtml(x.id) + '</span></div>';
      }).join('') : '<p class="mut">None.</p>');
  }
  /* Owner setting (the owner, 15 Nov 2026): enrol young of an enrolled parent from their birth date. One dated rule row in the
     link-kind family (agreed with STAFF, 15 Nov 2026), the same for any scheme, course or certification:
     link_kind.enrolled_in.inherit_at_birth = a pipe list of scheme ids, or * for all; "none" = none. No row = off.
     The save script copies the parent's open links of this kind when a birth is recorded; this page only shows and changes it. */
  var AUTO_KEY = 'link_kind.enrolled_in.inherit_at_birth';
  function autoKey() { return AUTO_KEY; }
  function autoIds(r) { return r ? t(r.value).split('|').map(t).filter(Boolean) : []; }
  function autoOn(T, scId, day) {
    var ids = autoIds(ruleOn(T, AUTO_KEY, day));
    return ids.indexOf('*') >= 0 || ids.indexOf(t(scId)) >= 0;
  }
  /* the value to save when one scheme is turned on or off; every other scheme keeps its setting */
  function autoNext(T, day, scId, on) {
    var ids = autoIds(ruleOn(T, AUTO_KEY, day)).filter(function (x) { return x !== 'none'; });
    if (ids.indexOf('*') >= 0) {
      if (on) return '*';
      ids = (T['BLD-score_scheme.csv'] || []).map(function (r) { return t(r.id); }).filter(Boolean);
    }
    ids = ids.filter(function (x) { return x !== t(scId); });
    if (on) ids.push(t(scId));
    return ids.length ? ids.join('|') : 'none';
  }
  function ruleOn(T, key, day) {
    var best = null;
    (T['BLD-breeding_rule.csv'] || []).forEach(function (r) {
      if (t(r.rule_key) !== key) return;
      var from = t(r.effective_from), to = t(r.to_date);
      if (!from || from > day || (to && to < day)) return;
      if (!best || from >= t(best.effective_from)) best = r;
    });
    return best;
  }
  function autoHtml(v, sc) {
    var r = ruleOn(v.T, AUTO_KEY, v.today), on = autoOn(v.T, sc.id, v.today), id = 'auto:' + sc.id, esc = v.esc;
    var can = !!(v.canWrite && v.canWrite() && v.setRule);
    return '<div class="bb-auto"><span class="bb-name">Enrol the young of an enrolled parent at birth</span>'
      + '<span class="bb-filt" role="group" aria-label="Enrol young at birth">'
      + ['on', 'off'].map(function (x) {
        return '<button type="button" class="bb-f" data-bb-auto="' + esc(sc.id) + '" data-bb-auto-v="' + x + '" aria-pressed="' + ((x === 'on') === on) + '"' + (can ? '' : ' disabled') + '>' + (x === 'on' ? 'On' : 'Off') + '</button>';
      }).join('') + '</span>'
      + (r ? '<span class="bb-pts" data-meta="1">' + (on ? 'On' : 'Off') + ' since ' + day(t(r.effective_from)) + '</span>' : '')
      + (can ? '' : ' <span class="bb-pts">' + NOSAVE + '</span>') + msgHtml(id) + '</div>';
  }

  /* ---- Plain words for the owner's own rules (the owner 4 Dec 2026: no rule code on the page). An answer rule is shown as
     what it means: "yes or ok", "4 to 5", "anything else". A record word keeps its own spelling, with _ shown as a space. ---- */
  function plainWord(w) { return t(w).replace(/_/g, ' '); }
  function listWords(xs) { xs = xs.map(plainWord).filter(Boolean); return xs.length > 1 ? xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1] : (xs[0] || ''); }
  /** A word as a person writes it: an all-capitals phrase is lowered ("NOT RECORDED" reads "Not recorded"; a single code such as
     "OFA" is kept), then the first letter is a capital. */
  function sentence(w) { w = t(w); if (/\s/.test(w) && w === w.toUpperCase() && /[A-Z]{2}/.test(w)) w = w.toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); }
  /** One answer rule in plain words. others: true when the check has other answers, so "any" reads "anything else". */
  function plainRule(rule, others) {
    var r = t(rule), m;
    if (r === 'any') return others ? 'anything else' : 'anything';
    if ((m = /^is:(.+)$/.exec(r))) return plainWord(m[1]);
    if ((m = /^in:(.+)$/.exec(r))) return listWords(m[1].split('|'));
    if ((m = /^range:(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(r))) return m[1] === m[2] ? m[1] : m[1] + ' to ' + m[2];
    return 'an answer the page cannot read';
  }
  /** What an answer gives, in plain words: its points, or Pass / Fail / Unverified (the scheme's own words when set). */
  function plainGives(p) { return t(p.gate_outcome) ? (words[t(p.gate_outcome)] || plainWord(p.gate_outcome)) : (t(p.points) === '' ? '' : t(p.points) + ' points'); }

  /* ---- My system (the owner 4 Dec 2026: "the user of the app should only have options for set-up, or their own notes").
     Her scheme, sections, checks and answers, each with Amend, and Add at the end of each list. Saving set-up is not
     switched on yet, so every button is shown disabled with the reason beside it: she can see where each one will be. ---- */
  var SETUP_OFF = 'Saving set-up is not switched on yet.';
  /* which table each kind saves to, and whether its form is built yet (scheme and section: F1; check and answer: next) */
  var SETUP_TABLE = { scheme: 'score_scheme', section: 'score_band', check: 'score_criterion', answer: 'score_point' };
  var SETUP_FORM = { scheme: 1, section: 1, check: 1, answer: 1 };
  /* the word she sees for each kind: "Groups" is her own word (owner, 4 Dec 2026) */
  var SETUP_WORD = { scheme: 'scheme', section: 'group', check: 'check', answer: 'answer' };
  /** '' when this kind can be saved now, else the plain reason it cannot. Asks the save script's switch (v.setupOn). */
  function setupWhy(v, what) {
    if (typeof v.setupOn === 'function' && !(v.canWrite && v.canWrite())) return NOSAVE;
    var on = typeof v.setupOn === 'function' ? v.setupOn(SETUP_TABLE[what]) : false;
    if (on === null) return 'Checking whether saving set-up is on…';
    if (on === 'error') return 'Could not check whether saving set-up is on. Try again later.';
    if (on !== true) return SETUP_OFF;
    if (!(v.canWrite && v.canWrite() && v.saveSetup)) return NOSAVE;
    if (!SETUP_FORM[what]) return 'Not ready yet.';
    return '';
  }
  function setupBtn(v, attr, val, text, what) {
    var why = setupWhy(v, what);
    return '<button type="button" class="bb-f" ' + attr + '="' + val + '"' + (why ? ' disabled title="' + v.esc(why) + '"' : '') + '>' + text + '</button>';
  }
  function setupAdd(v, what, parent) {
    var why = setupWhy(v, what), open = state.sys && state.sys.add && state.sys.what === what && state.sys.at === parent;
    return '<div class="bb-sys-add">' + (open ? setupForm(v, what, null, parent) : setupBtn(v, 'data-bb-sys-add', v.esc(what + ':' + parent), 'Add ' + SETUP_WORD[what], what) + (why ? ' <span class="bb-pts">' + v.esc(why) + '</span>' : ''))
      + msgHtml('sys:' + what + ':' + parent) + '</div>';
  }
  function setupAmend(v, what, id) {
    return '<span class="bb-sys-btns">' + setupBtn(v, 'data-bb-sys-amend', v.esc(what + ':' + id), 'Amend', what)
      + (what === 'check' ? ' ' + setupBtn(v, 'data-bb-sys-move', v.esc(what + ':' + id), 'Move', what) : '')
      + (what === 'scheme' ? '' : ' ' + setupBtn(v, 'data-bb-sys-end', v.esc(what + ':' + id), 'End', what)) + '</span>';
  }
  /** The open Amend form for this row, if any. */
  function setupAmendForm(v, what, row) {
    var open = state.sys && !state.sys.add && state.sys.what === what && state.sys.at === t(row.id);
    return (open ? (state.sys.end ? endForm(v, what, row) : state.sys.move ? moveForm(v, row) : setupForm(v, what, row, '')) : '') + msgHtml('sys:' + what + ':' + t(row.id));
  }

  /* ---- The set-up forms (F1: scheme and section). Empty boxes on Add; on Amend, her own values as saved. Choices have
     no default: "Choose" until she picks. Amend fixes the row in place (past scores use the fix too), with a reason. ---- */
  function optHtml(v, name, label, opts, had, required) {
    return '<label class="bb-lab">' + v.esc(label) + '<select name="' + name + '"' + (required ? ' required' : '') + '><option value="">Choose</option>' + opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (t(had) === o[0] ? ' selected' : '') + '>' + v.esc(o[1]) + '</option>';
    }).join('') + '</select></label>';
  }
  function boxHtml(v, name, label, had, type, required) {
    return '<label class="bb-lab">' + v.esc(label) + '<input type="' + (type || 'text') + '" name="' + name + '" autocomplete="off"' + (type === 'number' ? ' inputmode="decimal" step="any" min="0"' : '')
      + (required ? ' required' : '') + ' value="' + v.esc(t(had)) + '"></label>';
  }
  /* ---- Set-up forms, part 2 (4 Dec 2026): checks and answers, and End on sections, checks and answers. A check reads one
     kind of record; its fields are picked from that record's own columns, never typed. Matches and "applies to" are shown and
     chosen as "field is value", never as rule code. ---- */
  var SETUP_FILE = { scheme: 'BLD-score_scheme.csv', section: 'BLD-score_band.csv', check: 'BLD-score_criterion.csv', answer: 'BLD-score_point.csv' };
  /* the columns each table's save takes, so a fix or an end carries the row's other values unchanged */
  var SETUP_COLS = {
    scheme: ['name', 'species_id', 'breed', 'version', 'effective_from', 'status', 'source', 'target_points', 'target_is', 'verdict_words', 'to_date'],
    section: ['scheme_id', 'key', 'label', 'colour', 'sort_order', 'kind', 'points_in_band', 'icon', 'from_date', 'to_date', 'source'],
    check: ['scheme_id', 'band_id', 'key', 'label', 'evidence_source', 'subject_field', 'evidence_match', 'answer_field', 'date_field', 'reads', 'applies_to',
      'valid_months', 'when_missing', 'guidance', 'authority', 'lapsed_affects_verdict', 'due_soon_days', 'age_weight', 'from_date', 'to_date'],
    answer: ['criterion_id', 'answer_match', 'points', 'gate_outcome', 'note', 'from_date', 'to_date', 'source']
  };
  /* the records a check can read: those the score already knows, and any her checks already use */
  var SETUP_SOURCES = ['judged', 'BLD-health_screen', 'BLD-fit_to_breed', 'BLD-check_log', 'BLD-litter', 'BLD-subject_status', 'BLD-dna_result', 'BLD-weight', 'BLD-vaccination'];
  var NOT_FIELDS = { id: 1, tenant_id: 1, subject_id: 1, dam_subject_id: 1, sire_subject_id: 1, corrects_id: 1, set_by: 1, set_on: 1, set_at: 1, created_at: 1, updated_at: 1, taken_by: 1, entered_by: 1, entered_at: 1 };
  function rowById(v, what, id) { return ((v.T[SETUP_FILE[what]]) || []).filter(function (x) { return t(x.id) === t(id); })[0] || null; }
  function schemeStart(v, schemeId) { var s0 = rowById(v, 'scheme', schemeId); return (s0 && t(s0.effective_from)) || ''; }
  function sourceWords(src) { return src === 'judged' ? 'Judged by me' : tableWords(t(src).replace(/\.csv$/, '')); }
  function sourceList(v) {
    var have = {}; (v.T['BLD-score_criterion.csv'] || []).forEach(function (c) { if (t(c.evidence_source)) have[t(c.evidence_source)] = 1; });
    return SETUP_SOURCES.concat(Object.keys(have).filter(function (k) { return SETUP_SOURCES.indexOf(k) < 0; }));
  }
  /** The columns of one record type, from its rows (a record type with no rows has none to offer yet). */
  function sourceFields(v, src) {
    if (!src || src === 'judged') return [];
    var rows = v.T[src + '.csv'] || [], seen = {}, out = [];
    rows.slice(0, 200).forEach(function (r) { Object.keys(r).forEach(function (k) { if (!seen[k] && !NOT_FIELDS[k] && !/^_/.test(k)) { seen[k] = 1; out.push(k); } }); });
    return out;
  }
  function subjectFieldOf(v, src) {
    var r = (v.T[src + '.csv'] || [])[0] || {};
    return Object.prototype.hasOwnProperty.call(r, 'subject_id') ? 'subject_id' : (Object.prototype.hasOwnProperty.call(r, 'dam_subject_id') ? 'dam_subject_id' : 'subject_id');
  }
  function pairsOf(spec) { return t(spec).split(';').map(t).filter(Boolean).map(function (p) { var i = p.indexOf('='); return i > 0 ? [t(p.slice(0, i)), t(p.slice(i + 1))] : ['', p]; }); }
  function fieldSelect(v, name, label, fields, had) {
    var opts = fields.slice(); if (t(had) && opts.indexOf(t(had)) < 0) opts.push(t(had));
    return '<label class="bb-lab">' + v.esc(label) + '<select name="' + name + '" data-bb-sys-fields="1"><option value="">Choose</option>' + opts.map(function (k) {
      return '<option value="' + v.esc(k) + '"' + (t(had) === k ? ' selected' : '') + '>' + v.esc(plainWord(k)) + '</option>';
    }).join('') + '</select></label>';
  }
  function pairRows(v, prefix, label, fields, had) {
    var ps = pairsOf(had); while (ps.length < 2) ps.push(['', '']);
    return '<fieldset class="bb-sys-pairs"><legend>' + v.esc(label) + '</legend>' + ps.slice(0, 2).map(function (pv, i) {
      return '<div class="bb-sys-pair">' + fieldSelect(v, prefix + i + 'f', 'Field', fields, pv[0]) + boxHtml(v, prefix + i + 'v', 'is', pv[1]) + '</div>';
    }).join('') + '</fieldset>';
  }
  function howHtml(v) {
    return optHtml(v, 'how', 'How', [['fix', 'Fix a mistake (past scores change too)'], ['date', 'Change from a date (past scores keep the old rule)']], '', true)
      + boxHtml(v, 'version_from', 'From (for a change from a date)', '', 'date') + boxHtml(v, 'change_reason', 'Why (for a fix)', '');
  }
  /** One answer rule as form parts: kind, words, range. */
  function answerParts(rule) {
    var r = t(rule), m;
    if (r === 'any') return { kind: 'any', words: '', lo: '', hi: '' };
    if ((m = /^is:(.+)$/.exec(r))) return { kind: 'word', words: m[1], lo: '', hi: '' };
    if ((m = /^in:(.+)$/.exec(r))) return { kind: 'list', words: m[1].split('|').join(', '), lo: '', hi: '' };
    if ((m = /^range:(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(r))) return { kind: 'range', words: '', lo: m[1], hi: m[2] };
    return { kind: '', words: '', lo: '', hi: '' };
  }
  function checkForm2(v, r, parent) {
    var band = r ? rowById(v, 'section', r.band_id) : rowById(v, 'section', parent);
    var schemeId = t((r && r.scheme_id) || (band && band.scheme_id));
    var sections = (v.T['BLD-score_band.csv'] || []).filter(function (b) { return t(b.scheme_id) === schemeId && t(b.kind); });
    var src = t(r && r.evidence_source), fields = sourceFields(v, src);
    var subjFields = sourceFields(v, 'BLD-subject');
    var fmap = {}; sourceList(v).forEach(function (k) { fmap[k] = sourceFields(v, k); });
    return boxHtml(v, 'label', 'Name', r && r.label, 'text', true)
      + optHtml(v, 'band_id', 'Group', sections.map(function (b) { return [t(b.id), t(b.label) || 'Group']; }), (r && r.band_id) || parent, true)
      + '<label class="bb-lab">Record it reads<select name="evidence_source" required data-bb-sys-src="1" data-bb-sys-fmap="' + v.esc(JSON.stringify(fmap)) + '"><option value="">Choose</option>'
      + sourceList(v).map(function (k) { return '<option value="' + v.esc(k) + '"' + (src === k ? ' selected' : '') + '>' + v.esc(sourceWords(k)) + '</option>'; }).join('') + '</select></label>'
      + fieldSelect(v, 'answer_field', 'Field with the answer', fields, r && r.answer_field)
      + fieldSelect(v, 'date_field', 'Field with the date', fields, r && r.date_field)
      + pairRows(v, 'm', 'Only records where (optional)', fields, r && r.evidence_match)
      + optHtml(v, 'reads', 'Which record counts', [['latest', 'The newest'], ['lowest', 'The one scoring lowest'], ['count', 'How many there are']], r && r.reads, false)
      + optHtml(v, 'when_missing', 'When nothing is recorded', [['unknown', 'Not known yet'], ['zero', 'Counts as zero'], ['skip', 'Leave this check out']], r && r.when_missing, false)
      + boxHtml(v, 'valid_months', 'Lasts (months, optional)', r && r.valid_months, 'number')
      + optHtml(v, 'lapsed_affects_verdict', 'When it runs out', [['TRUE', 'Not known until renewed'], ['FALSE', 'Keep the answer, mark it overdue']], r && r.lapsed_affects_verdict, false)
      + boxHtml(v, 'due_soon_days', 'Warn this many days before (optional)', r && r.due_soon_days, 'number')
      + pairRows(v, 'a', 'Only animals where (optional)', subjFields, r && r.applies_to)
      + boxHtml(v, 'guidance', 'Note (optional)', r && r.guidance) + boxHtml(v, 'authority', 'Source (optional)', r && r.authority)
      + (r ? howHtml(v) : boxHtml(v, 'from_date', 'From', '', 'date', true));
  }
  function answerForm2(v, r, parent) {
    var critId = r ? t(r.criterion_id) : parent, crit = rowById(v, 'check', critId), band = crit && rowById(v, 'section', crit.band_id);
    var gate = band && t(band.kind) === 'gate', ap = answerParts(r && r.answer_match);
    return optHtml(v, 'kind', 'Answer', [['word', 'One word'], ['list', 'A list of words'], ['range', 'A number range'], ['any', 'Anything else']], ap.kind, true)
      + boxHtml(v, 'words', 'Word or words (separate with commas)', ap.words)
      + boxHtml(v, 'lo', 'From number', ap.lo, 'number') + boxHtml(v, 'hi', 'To number', ap.hi, 'number')
      + (gate ? optHtml(v, 'gate_outcome', 'Gives', [['pass', words.pass || 'Pass'], ['fail', words.fail || 'Fail'], ['unverified', 'Not decided']], r && r.gate_outcome, true)
        : boxHtml(v, 'points', 'Points', r && r.points, 'number') + liveItems(v, crit, band, r) + optHtml(v, 'gate_outcome', 'Or (optional)', [['unverified', 'Recorded, not scored yet']], r && r.gate_outcome, false))
      + boxHtml(v, 'note', 'Note (optional)', r && r.note)
      + (r ? boxHtml(v, 'change_reason', 'Why the change', '', 'text', true) : '');
  }
  /* the running totals in a form, worked out again as she types (data-bb-sys-live): base + this box */
  function liveGroups(v, schemeId, bandId) {
    var tot = totalsFor(v.T, schemeId, v.today), base = tidyN(tot.groups - tot.bands.filter(function (b) { return b.id === bandId; }).reduce(function (s0, b) { return s0 + b.value; }, 0));
    return '<p class="bb-pts" data-bb-sys-live="points_in_band" data-base="' + base + '" data-of="' + TOTAL + '" data-word="Groups">Groups: ' + fmt(tot.groups) + ' of ' + TOTAL + '</p>';
  }
  function liveItems(v, crit, band, r) {
    if (!crit || !band) return '';
    var bt = totalsFor(v.T, band.scheme_id, v.today).bands.filter(function (b) { return b.id === t(band.id); })[0];
    if (!bt) return '';
    var mine = itemValue(v.T, crit.id, v.today);
    var others = (v.T['BLD-score_point.csv'] || []).filter(function (p) { return t(p.criterion_id) === t(crit.id) && (!r || t(p.id) !== t(r.id)) && Score.inForce(p, v.today); })
      .reduce(function (m, p) { var n = Number(p.points); return isNaN(n) || t(p.points) === '' ? m : Math.max(m, n); }, 0);
    return '<p class="bb-pts" data-bb-sys-live="points" data-base="' + tidyN(bt.items - mine) + '" data-floor="' + others + '" data-of="' + bt.value + '" data-word="' + v.esc(bt.label) + '">'
      + v.esc(bt.label) + ': ' + fmt(bt.items) + ' of ' + fmt(bt.value) + '</p>';
  }
  function setupForm(v, what, row, parent) {
    var r = row || {}, f = '';
    if (what === 'scheme') {
      f = boxHtml(v, 'name', 'Name', r.name, 'text', true) + boxHtml(v, 'breed', 'Breed (optional)', r.breed)
        + boxHtml(v, 'effective_from', 'Starts on', r.effective_from, 'date', true)
        + optHtml(v, 'status', 'In use', [['active', 'Yes'], ['draft', 'Not yet (still building)'], ['retired', 'No longer']], row && !t(r.status) ? 'draft' : r.status, true)
        + boxHtml(v, 'target_points', 'Target (optional)', r.target_points, 'number')
        + optHtml(v, 'target_is', 'Target counts as', [['points', 'Points'], ['percent', 'Percent of the points the animal can earn']], r.target_is, false);
      if (row) f += boxHtml(v, 'change_reason', 'Why the change', '', 'text', true);
    } else if (what === 'section') {
      f = boxHtml(v, 'label', 'Name', r.label, 'text', true)
        + optHtml(v, 'kind', 'Kind', [['gate', 'Must pass'], ['points', 'Points'], ['status', 'Shown, not scored']], r.kind, true)
        + boxHtml(v, 'colour', 'Colour (optional)', r.colour) + boxHtml(v, 'sort_order', 'Order (optional)', r.sort_order, 'number')
        + boxHtml(v, 'points_in_band', 'Points in this group (optional)', r.points_in_band, 'number') + liveGroups(v, row ? r.scheme_id : parent, row ? t(r.id) : '')
        + (row ? boxHtml(v, 'change_reason', 'Why the change', '', 'text', true) : boxHtml(v, 'from_date', 'From', '', 'date', true));
    } else if (what === 'check') f = checkForm2(v, row, parent);
    else if (what === 'answer') f = answerForm2(v, row, parent);
    return '<form class="card bb-sys-form" data-bb-sys-form="' + v.esc(what) + '" data-bb-sys-at="' + v.esc(row ? t(row.id) : parent) + '"' + (row ? ' data-bb-sys-fix="1"' : '') + '>'
      + '<h4 class="bb-h4">' + (row ? 'Amend ' : 'Add ') + v.esc(SETUP_WORD[what]) + '</h4>' + f
      + '<p class="bb-sys-acts"><button type="submit" class="bb-f">Save</button><button type="button" class="bb-f" data-bb-sys-cancel="1">Cancel</button></p>'
      + '<p class="bb-pts" data-bb-sys-msg role="status"></p></form>';
  }
  /** End (R5: remove means end): the last day it applies and why. The row stays; past scores still read it. */
  function endForm(v, what, row) {
    return '<form class="card bb-sys-form" data-bb-sys-form="' + v.esc(what) + '" data-bb-sys-at="' + v.esc(t(row.id)) + '" data-bb-sys-fix="1" data-bb-sys-ending="1">'
      + '<h4 class="bb-h4">End ' + v.esc(SETUP_WORD[what]) + '</h4>'
      + boxHtml(v, 'to_date', 'Last day it applies', '', 'date', true) + boxHtml(v, 'end_reason', 'Why it ends', '', 'text', true)
      + '<p class="bb-sys-acts"><button type="submit" class="bb-f">End</button><button type="button" class="bb-f" data-bb-sys-cancel="1">Cancel</button></p>'
      + '<p class="bb-pts" data-bb-sys-msg role="status"></p></form>';
  }
  /* ---- Move a check to another group (the owner 4 Dec 2026: "if an item changes group, e.g. from structural to must-have, it
     moves and takes its parts with it"). The check keeps its key, name and settings, and its answers travel with it: the
     current version ends the day before the chosen date and a new version starts in the new group, with each answer
     again under it. Points group -> must-pass group: each answer gives pass / fail / not decided (the top-points answers
     start as pass and "anything else" as fail; she confirms). Must-pass -> points: the words stay and she fills the points.
     Past scores keep the old group and its points. ---- */
  function moveForm(v, row) {
    var esc = v.esc, from = rowById(v, 'section', row.band_id), fromKind = t(from && from.kind);
    var targets = (v.T['BLD-score_band.csv'] || []).filter(function (b) { return t(b.scheme_id) === t(row.scheme_id) && t(b.id) !== t(row.band_id) && /^(gate|points)$/.test(t(b.kind)) && Score.inForce(b, v.today); });
    var answers = (v.T['BLD-score_point.csv'] || []).filter(function (p) { return t(p.criterion_id) === t(row.id) && Score.inForce(p, v.today); });
    var top = answers.reduce(function (m, p) { var n = Number(p.points); return t(p.points) === '' || isNaN(n) ? m : Math.max(m, n); }, -Infinity);
    var rows = answers.map(function (p, i) {
      var startGate = fromKind === 'gate' ? t(p.gate_outcome) : (t(p.answer_match) === 'any' ? 'fail' : (t(p.points) !== '' && Number(p.points) === top ? 'pass' : ''));
      var startPts = fromKind === 'points' ? t(p.points) : '';
      return '<div class="bb-mv-ans"><span class="bb-name">' + esc(sentence(plainRule(p.answer_match, answers.length > 1))) + '</span>'
        + '<span class="bb-mv-gate">' + optHtml(v, 'ans' + i + '_gate', 'Gives', [['pass', words.pass || 'Pass'], ['fail', words.fail || 'Fail'], ['unverified', 'Not decided']], startGate, false) + '</span>'
        + '<span class="bb-mv-pts">' + boxHtml(v, 'ans' + i + '_pts', 'Points', startPts, 'number') + '</span></div>';
    }).join('');
    return '<form class="card bb-sys-form" data-bb-sys-form="check" data-bb-sys-at="' + esc(t(row.id)) + '" data-bb-sys-fix="1" data-bb-sys-moving="1" data-target-kind="">'
      + '<h4 class="bb-h4">Move ' + esc(t(row.label) || 'check') + '</h4>'
      + '<label class="bb-lab">To group<select name="band_id" required data-bb-mv-to="1"><option value="" data-kind="">Choose</option>' + targets.map(function (b) {
        return '<option value="' + esc(t(b.id)) + '" data-kind="' + esc(t(b.kind)) + '">' + esc(t(b.label) || 'Group') + (t(b.kind) === 'gate' ? ' (must pass)' : '') + '</option>';
      }).join('') + '</select></label>'
      + boxHtml(v, 'version_from', 'From', '', 'date', true) + boxHtml(v, 'change_reason', 'Why', '', 'text', true)
      + (answers.length ? '<fieldset class="bb-sys-pairs"><legend>Its answers in the new group</legend>' + rows + '</fieldset>' : '')
      + '<p class="bb-sys-acts"><button type="submit" class="bb-f">Move</button><button type="button" class="bb-f" data-bb-sys-cancel="1">Cancel</button></p>'
      + '<p class="bb-pts" data-bb-sys-msg role="status"></p></form>';
  }
  /** The saves for a move: the new version of the check in its new group, then each answer again with what it gives there. */
  function moveSaves(v, f, form) {
    var at = f.getAttribute('data-bb-sys-at'), cur = rowById(v, 'check', at);
    var to = rowById(v, 'section', form.band_id), toKind = t(to && to.kind), fromKind = t((rowById(v, 'section', cur.band_id) || {}).kind);
    if (!to) return { error: 'Choose the group it moves to.' };
    if (!form.version_from) return { error: 'Pick the date it moves.' };
    var start = t(cur.from_date) || schemeStart(v, cur.scheme_id);
    if (start && form.version_from <= start) return { error: 'The move must start after ' + day(start) + '.' };
    if (!form.change_reason) return { error: 'Say why it moves.' };
    var out = {}; SETUP_COLS.check.forEach(function (k) { if (t(cur[k])) out[k] = t(cur[k]); });
    delete out.to_date; out.key = t(cur.key) || t(cur.id); out.band_id = t(to.id); out.from_date = form.version_from; out.authority = out.authority || '';
    if (!out.authority) delete out.authority;
    var answers = (v.T['BLD-score_point.csv'] || []).filter(function (p) { return t(p.criterion_id) === t(cur.id) && Score.inForce(p, v.today); });
    var bad = false;
    var moved = answers.map(function (p, i) {
      var a = {}; SETUP_COLS.answer.forEach(function (k) { if (t(p[k])) a[k] = t(p[k]); });
      delete a.to_date; delete a.points; delete a.gate_outcome; a.from_date = form.version_from;
      if (toKind === 'gate') { a.gate_outcome = form['ans' + i + '_gate'] || ''; if (!a.gate_outcome) bad = true; }
      else {
        var pts = form['ans' + i + '_pts'];
        if (pts === undefined || t(pts) === '') { if (fromKind === 'points' && t(p.gate_outcome) === 'unverified') a.gate_outcome = 'unverified'; else bad = true; }
        else a.points = t(pts);
      }
      return a;
    });
    if (bad) return { error: toKind === 'gate' ? 'Say what each answer gives: pass, fail or not decided.' : 'Give the points for each answer.' };
    return { what: 'check', at: at, saves: [{ table: 'score_criterion', fields: out, answers: moved }] };
  }
  function keyFrom(label, taken) {
    var base = t(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36) || 'item', k = base, n = 2;
    while (taken[k]) k = base + '_' + (n++);
    return k;
  }
  /** The saves for one form: [{ table, fields }] (a change from a date is the new check, then each of its answers again).
      { error } when something she must fill is missing. */
  function setupFields(v, f) {
    var what = f.getAttribute('data-bb-sys-form'), at = f.getAttribute('data-bb-sys-at'), fix = f.hasAttribute('data-bb-sys-fix'), end = f.hasAttribute('data-bb-sys-ending');
    var form = {};
    Array.prototype.forEach.call(f.querySelectorAll('input[name],select[name]'), function (el) { var x = t(el.value); if (x) form[el.name] = x; });
    if (f.hasAttribute('data-bb-sys-moving')) return moveSaves(v, f, form);
    var T = v.T, cur = fix ? rowById(v, what, at) : null, out = {};
    var keep = function () { SETUP_COLS[what].forEach(function (k) { if (cur && t(cur[k])) out[k] = t(cur[k]); }); };
    var res = { what: what, at: at, saves: [] };
    function startOf(row) {
      if (what === 'scheme') return t(row.effective_from);
      if (what === 'section') return t(row.from_date) || schemeStart(v, row.scheme_id);
      if (what === 'check') return t(row.from_date) || schemeStart(v, row.scheme_id);
      var c = rowById(v, 'check', row.criterion_id); return t(row.from_date) || (c && (t(c.from_date) || schemeStart(v, c.scheme_id))) || '';
    }
    if (end) {
      keep(); out.to_date = form.to_date || ''; out.end_reason = form.end_reason || ''; out.change_reason = form.end_reason || '';
      if (what === 'section') out.from_date = startOf(cur); else if (what === 'check' || what === 'answer') out.from_date = startOf(cur);
      if (!out.to_date || !out.end_reason) return { error: 'Give the last day and why it ends.' };
      out.corrects_id = (state.sys && state.sys.fixId) || at;
      res.saves.push({ table: SETUP_TABLE[what], fields: out });
      return res;
    }
    if (what === 'scheme' || what === 'section') {
      Object.keys(form).forEach(function (k) { out[k] = form[k]; });
      if (what === 'section') {
        if (fix) { out.scheme_id = t(cur.scheme_id); out.key = t(cur.key); out.from_date = startOf(cur); }
        else { out.scheme_id = at; var tk = {}; (T['BLD-score_band.csv'] || []).forEach(function (b) { tk[t(b.key)] = 1; }); out.key = keyFrom(out.label, tk); }
      }
      if (what === 'scheme' && fix) ['species_id', 'version', 'source', 'verdict_words'].forEach(function (k) { if (t(cur[k]) && !out[k]) out[k] = t(cur[k]); });
      if (what === 'scheme') {
        if (out.status === 'draft') delete out.status;
        /* "in use" only once the score adds up: groups to 100, each group's checks to its value (no scaling, no helper numbers) */
        if (out.status === 'active') {
          var tot = totalsFor(T, fix ? at : '', v.today), u = unfinished(tot);
          if (!fix || !tot.groupsOk) return { error: 'Groups make ' + fmt(fix ? tot.groups : 0) + ' of ' + TOTAL + '. In use: Yes needs exactly ' + TOTAL + '.' };
          if (u) return { error: sentence(u) + '. In use: Yes needs each group\'s checks to match.' };
        }
      }
    } else if (what === 'check') {
      if (fix) keep();
      ['label', 'band_id', 'evidence_source', 'answer_field', 'date_field', 'reads', 'when_missing', 'valid_months', 'lapsed_affects_verdict', 'due_soon_days', 'guidance', 'authority']
        .forEach(function (k) { if (form[k]) out[k] = form[k]; else delete out[k]; });
      var band = rowById(v, 'section', out.band_id);
      out.scheme_id = t(band && band.scheme_id) || t(cur && cur.scheme_id);
      var pairs = function (p) { return [0, 1].map(function (i) { return form[p + i + 'f'] && form[p + i + 'v'] ? form[p + i + 'f'] + '=' + form[p + i + 'v'] : ''; }).filter(Boolean).join(';'); };
      var m = pairs('m'), a = pairs('a');
      if (m) out.evidence_match = m; else delete out.evidence_match;
      if (a) out.applies_to = a; else delete out.applies_to;
      if (out.evidence_source && out.evidence_source !== 'judged') out.subject_field = t(cur && cur.subject_field) || subjectFieldOf(v, out.evidence_source);
      else delete out.subject_field;
      if (!fix) {
        var taken = {}; (T['BLD-score_criterion.csv'] || []).forEach(function (c) { if (t(c.scheme_id) === out.scheme_id) taken[t(c.key)] = 1; });
        out.key = keyFrom(out.label, taken); out.from_date = form.from_date || '';
      } else if (form.how === 'date') {
        if (!form.version_from) return { error: 'Pick the date the change starts.' };
        if (form.version_from <= startOf(cur)) return { error: 'The change must start after ' + day(startOf(cur)) + '.' };
        delete out.corrects_id; delete out.to_date; out.key = t(cur.key) || t(cur.id); out.from_date = form.version_from;
        res.saves.push({ table: SETUP_TABLE[what], fields: out, copyAnswersFrom: t(cur.id) });
        return res;
      } else {
        if (form.how !== 'fix') return { error: 'Choose how: fix a mistake, or change from a date.' };
        if (!form.change_reason) return { error: 'Say why, for a fix.' };
        out.from_date = startOf(cur); out.change_reason = form.change_reason;
      }
    } else if (what === 'answer') {
      if (fix) keep();
      var kind = form.kind, wds = t(form.words).split(',').map(t).filter(Boolean);
      if (kind === 'any') out.answer_match = 'any';
      else if (kind === 'word' && wds.length) out.answer_match = 'is:' + wds.join(' ');
      else if (kind === 'list' && wds.length) out.answer_match = 'in:' + wds.join('|');
      else if (kind === 'range' && form.lo !== undefined && form.hi !== undefined && t(form.lo) !== '' && t(form.hi) !== '') out.answer_match = 'range:' + form.lo + '-' + form.hi;
      else return { error: 'Give the answer: the word or words, or both numbers.' };
      ['points', 'gate_outcome', 'note'].forEach(function (k) { if (form[k]) out[k] = form[k]; else delete out[k]; });
      out.criterion_id = fix ? t(cur.criterion_id) : at;
      out.from_date = fix ? startOf(cur) : startOf({ criterion_id: at });
      if (fix) { if (!form.change_reason) return { error: 'Say why the change.' }; out.change_reason = form.change_reason; }
    }
    if (fix) out.corrects_id = (state.sys && state.sys.fixId) || at;
    res.saves.push({ table: SETUP_TABLE[what], fields: out });
    return res;
  }

  /* ---- The score adds up to 100 (the owner 4 Dec 2026: "create the score system which must add up to 100 and edit value in
     groups and items. The actual point of BB is this."). A group's value is its "Points in this group"; an item's value is
     its highest-scoring answer. Must-pass and shown-only groups carry no points. Worked out, never stored, never scaled. ---- */
  var TOTAL = 100;
  function tidyN(n) { return Math.round(n * 1e6) / 1e6; }
  function itemValue(T, critId, day) {
    return (T['BLD-score_point.csv'] || []).filter(function (p) { return t(p.criterion_id) === t(critId) && Score.inForce(p, day); })
      .reduce(function (m, p) { var n = Number(p.points); return isNaN(n) || t(p.points) === '' ? m : Math.max(m, n); }, 0);
  }
  /** { groups, groupsOk, bands: [{ id, label, value, items, ok }], ok } for one scheme on one day. */
  function totalsFor(T, schemeId, day) {
    var bands = (T['BLD-score_band.csv'] || []).filter(function (b) { return t(b.scheme_id) === t(schemeId) && t(b.kind) === 'points' && Score.inForce(b, day); });
    var crit = (T['BLD-score_criterion.csv'] || []).filter(function (c) { return t(c.scheme_id) === t(schemeId) && Score.inForce(c, day); });
    var out = bands.map(function (b) {
      var value = Number(b.points_in_band) || 0;
      var items = tidyN(crit.filter(function (c) { return t(c.band_id) === t(b.id); }).reduce(function (sum, c) { return sum + itemValue(T, c.id, day); }, 0));
      return { id: t(b.id), label: t(b.label) || 'Group', value: value, items: items, ok: items === value };
    });
    var groups = tidyN(out.reduce(function (sum, b) { return sum + b.value; }, 0));
    return { groups: groups, groupsOk: groups === TOTAL, bands: out, ok: groups === TOTAL && out.every(function (b) { return b.ok; }) };
  }
  /** Plain words for what is not finished, or '' when the score adds up. */
  function unfinished(tot) {
    if (!tot.groupsOk) return 'groups add up to ' + fmt(tot.groups) + ' of ' + TOTAL;
    var off = tot.bands.filter(function (b) { return !b.ok; });
    return off.length ? off.map(function (b) { return b.label + ' adds up to ' + fmt(b.items) + ' of ' + fmt(b.value); }).join('; ') : '';
  }

  /** The rules in force today: sections, checks, must pass, answers and points, target, and where each rule came from. */
  function systemHtml(v) {
    var esc = v.esc, T = v.T, today = v.today, schemes = (T['BLD-score_scheme.csv'] || []);
    /* in use, and not yet in use (a scheme she is still building); never one no longer in use */
    var shown = schemes.filter(function (s) { return (/^active$/i.test(t(s.status)) || !t(s.status)) && (!t(s.to_date) || s.to_date >= today); });
    var head = backMore() + '<h3 class="bb-h">My system</h3><p class="bb-pts" id="bb-setup-off">★ = must pass. Changes count from their date.</p>';
    if (!shown.length) return head + '<div class="card" data-bb-sys="none"><p class="mut">No scheme yet.</p>' + setupAdd(v, 'scheme', '') + '</div>';
    return head + shown.map(function (sc) {
        var bands = sortBands((T['BLD-score_band.csv'] || []).filter(function (b) { return b.scheme_id === sc.id && t(b.kind) && Score.inForce(b, today); }));
        var crit = (T['BLD-score_criterion.csv'] || []).filter(function (x) { return x.scheme_id === sc.id && Score.inForce(x, today); });
        var pts = T['BLD-score_point.csv'] || [];
        /* the owner, 4 Dec 2026: name, then in use and the total, then the groups; version, dates and settings last */
        var versions = schemes.filter(function (x) { return t(x.name) === t(sc.name); }).length;
        var target = t(sc.target_points) ? 'Target ' + esc(sc.target_points) + (/^percent/i.test(t(sc.target_is)) ? '%' : ' points') : '';
        var details = [t(sc.breed) ? 'Breed: ' + esc(sc.breed) : '', versions > 1 && t(sc.version) ? 'Version ' + esc(sc.version) : '', t(sc.effective_from) ? 'From ' + day(t(sc.effective_from)) : ''].filter(Boolean);
        return '<div class="card" data-bb-sys="scheme"><div class="bb-sys-row bb-sys-head"><span class="bb-strong">' + esc(t(sc.name) || 'Scheme') + '</span>'
          + setupAmend(v, 'scheme', sc.id) + '</div>' + setupAmendForm(v, 'scheme', sc)
          + (function () { var tot = totalsFor(T, sc.id, today), u = unfinished(tot);
            return '<p class="bb-sys-total' + (tot.ok ? '' : ' bb-err') + '" data-main="1" data-bb-sys-total="' + esc(sc.id) + '">Groups: ' + fmt(tot.groups) + ' of ' + TOTAL + (tot.ok ? '' : tot.groupsOk ? '. Not finished: ' + esc(u) + '.' : '. Not finished.')   /* the groups total is already said */ + '</p>'
              + (t(sc.status) ? '' : '<p class="bb-pts">Not in use yet.</p>'); })()
          + (target ? '<p class="bb-pts" data-bb-sys-target="1">' + target + '</p>' : '')
          + bands.map(function (b) {
            var cs = crit.filter(function (x) { return x.band_id === b.id; });
            var bt = t(b.kind) === 'points' ? totalsFor(T, sc.id, today).bands.filter(function (x) { return x.id === t(b.id); })[0] : null;
            return '<details class="card bb-band" style="--bb:' + bandColour(b) + '" data-bb-band="sys-' + esc(b.id) + '"' + (state.open['sys-' + b.id] ? ' open' : '') + '><summary><span class="bb-sic">' + ic(secIcon(b), 18, bandColour(b)) + '</span>' + esc(b.label)
              + (bt ? ' <span class="bb-pts' + (bt.ok ? '' : ' bb-err') + '" data-bb-sys-band-total="' + esc(b.id) + '">' + fmt(bt.items) + ' of ' + fmt(bt.value) + '</span>' : '')
              + ' <span class="cnt">' + cs.length + '</span>' + chev() + '</summary>'
              + '<div class="bb-sys-row">' + setupAmend(v, 'section', b.id) + '</div>' + setupAmendForm(v, 'section', b)
              + cs.map(function (x) {
                var rows = pts.filter(function (p) { return p.criterion_id === x.id && Score.inForce(p, today); });
                var bits = [t(x.from_date) ? 'Since ' + day(t(x.from_date)) : '', t(x.to_date) ? 'Ends ' + day(t(x.to_date)) : '', t(x.valid_months) ? 'Lasts ' + esc(x.valid_months) + ' months' : ''].filter(Boolean);
                return '<div class="bb-line" data-bb-sys-check="' + esc(x.id) + '"><span class="bb-l">' + (t(b.kind) === 'gate' ? star() : '') + esc(x.label) + '</span>' + setupAmend(v, 'check', x.id)
                  + (bits.length ? '<span class="bb-why" data-meta="1">' + bits.join(' · ') + '</span>' : '') + setupAmendForm(v, 'check', x)
                  + '<ul class="bb-sys-ans">' + rows.map(function (p) {
                    return '<li data-bb-sys-answer="' + esc(p.id) + '"><span>' + esc(sentence(plainRule(p.answer_match, rows.length > 1))) + ': ' + esc(plainGives(p)) + '</span> ' + setupAmend(v, 'answer', p.id) + setupAmendForm(v, 'answer', p) + '</li>';
                  }).join('') + '</ul>'
                  + setupAdd(v, 'answer', x.id) + '</div>';
              }).join('') + setupAdd(v, 'check', b.id) + '</details>';
          }).join('') + setupAdd(v, 'section', sc.id)
          + '<details class="bb-sys-details" data-meta="1"' + (state.open['sysd-' + sc.id] ? ' open' : '') + ' data-bb-band="sysd-' + esc(sc.id) + '"><summary class="bb-pts">Scheme details</summary>'
          + (details.length ? '<p class="bb-pts">' + details.join(' · ') + '</p>' : '') + autoHtml(v, sc) + '</details></div>';
      }).join('') + wordsHtml(v, shown);
  }
  /* ---- The words for each species the schemes use (the owner: all set-up in the app). Shown as the pages use them: her own
     setting rows, else the platform's BLD-species row. Amend saves each changed word as a new dated owner setting row
     (species.<id>.<word>, v.setRule); BLD-species is never written. Only these seven words. ---- */
  var WORD_FIELDS = [['common_name', 'Name'], ['plural_word', 'Plural'], ['young_word', 'Young'], ['group_of_young_word', 'Group of young'],
    ['adult_female_word', 'Female'], ['adult_male_word', 'Male'], ['birth_event_word', 'Birth']];
  function speciesRows(T, schemes) {
    var all = T['BLD-species.csv'] || [], out = [], seen = {};
    schemes.forEach(function (sc) {
      var lc = t(sc.species_id).toLowerCase(); if (!lc) return;
      var row = all.filter(function (x) { return [t(x.id), t(x.code), t(x.common_name)].some(function (y) { return y.toLowerCase() === lc; }); })[0] || { id: t(sc.species_id) };
      if (!seen[t(row.id)]) { seen[t(row.id)] = 1; out.push(row); }
    });
    return out;
  }
  function wordsHtml(v, schemes) {
    var esc = v.esc, can = !!(v.canWrite && v.canWrite() && v.setRule);
    return speciesRows(v.T, schemes).map(function (x) {
      var id = t(x.id), open = actState.words === id, word = function (f) { return speciesWord(v.T, v.today, x, id, f); };
      var head = '<div class="bb-sys-row bb-sys-head"><span class="bb-strong">' + esc('Words: ' + (word('common_name') || id)) + '</span>'
        + (open ? '' : '<button type="button" class="bb-f" data-bb-words-amend="' + esc(id) + '"' + (can ? '' : ' disabled') + '>Amend</button>') + '</div>';
      var body = open
        ? '<div class="bb-unf" data-bb-words-form="' + esc(id) + '">' + WORD_FIELDS.map(function (f) {
          return '<label class="bb-lab">' + f[1] + '<input type="text" data-bb-words-f="' + f[0] + '" maxlength="40" autocomplete="off" value="' + esc(typed('w:' + f[0], word(f[0]))) + '"></label>';
        }).join('') + '<label class="bb-lab">Why<input type="text" data-bb-words-why maxlength="200" autocomplete="off" value="' + esc(typed('w:why', '')) + '"></label>'
          + '<button type="button" class="bb-f" data-bb-words-go="' + esc(id) + '">Save</button><button type="button" class="bb-f" data-bb-words-x="1">Cancel</button></div>'
        : '<p class="bb-pts">' + esc(WORD_FIELDS.map(function (f) { return word(f[0]); }).filter(Boolean).join(' · ')) + '</p>';
      return '<div class="card" data-bb-words="' + esc(id) + '">' + head + body + (can ? '' : '<span class="bb-pts">' + NOSAVE + '</span>') + msgHtml('w:' + id) + '</div>';
    }).join('');
  }
  function wordsClick(b) {
    var v = last, id;
    if (!v) return false;
    if (b.hasAttribute('data-bb-words-amend')) { actState.typed = {}; actState.words = b.getAttribute('data-bb-words-amend'); delete enrolMsg['w:' + actState.words]; redraw(); return true; }
    if (b.hasAttribute('data-bb-words-x')) { actState.typed = {}; actState.words = ''; redraw(); return true; }
    if (!b.hasAttribute('data-bb-words-go')) return false;
    id = b.getAttribute('data-bb-words-go');
    var row = (v.T['BLD-species.csv'] || []).filter(function (x) { return t(x.id) === id; })[0] || {}, form = b.closest('[data-bb-words-form]'), f = {};
    Array.prototype.forEach.call(form.querySelectorAll('[data-bb-words-f]'), function (el) { var k = el.getAttribute('data-bb-words-f'), w = t(el.value); if (w !== speciesWord(v.T, v.today, row, id, k)) f[k] = w; });
    var why = t(form.querySelector('[data-bb-words-why]').value);
    if (!Object.keys(f).length) { enrolMsg['w:' + id] = { ok: false, text: 'Nothing changed.' }; redraw(); return true; }
    if (Object.keys(f).some(function (k) { return f[k] === ''; })) { enrolMsg['w:' + id] = { ok: false, text: 'A word cannot be empty.' }; redraw(); return true; }
    if (why.length < 3) { enrolMsg['w:' + id] = { ok: false, text: 'Say why.' }; redraw(); return true; }
    b.disabled = true;
    /* one dated owner setting row per word that changed, one after another (a failure stops the rest and says so) */
    Object.keys(f).reduce(function (p, k) { return p.then(function () { return v.setRule('species.' + id + '.' + k, f[k], v.today, nm() + ' My system: ' + why); }); }, Promise.resolve()).then(function () {
      actState.words = ''; actState.typed = {}; enrolMsg['w:' + id] = { ok: true, text: 'Saved ' + hhmm() }; refresh();
    }, function (err) { enrolMsg['w:' + id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
    return true;
  }
  /** Who sees what: each outside viewer type and the level it gets. Read only: the owner's two levels, or the viewer level rows. */
  function viewersHtml(v) {
    var esc = v.esc, set = Levels.levels(v.T, v.today);
    return backMore() + '<h3 class="bb-h">Who sees what</h3><p class="bb-pts">Read only. ' + (set.fromRows ? '' : 'Level A sees records. Level B also sees Pass, Unverified or Fail on must-pass checks. ')
      + 'Staff never see ' + nm() + '. Points, target and ranking are never shown outside.</p>'
      + set.viewers.map(function (w) {
        var lv = set.byKey[w.level] || {};
        return '<div class="card bb-viewer" data-bb-viewer="' + esc(w.type) + '"><span class="bb-strong">' + esc(w.label) + '</span> <span class="bb-tag">' + esc(lv.label || w.level) + '</span>'
          + '<ul class="bb-shows">' + Levels.THINGS.map(function (k) {
            var on = !!(lv.shows && lv.shows[k]);
            return '<li data-on="' + on + '">' + ic(on ? ICON.pass : ICON.fail, 16, on ? 'var(' + VTEXT.pass + ')' : 'var(--muted)') + esc(Levels.THING_WORDS[k]) + '</li>';
          }).join('') + '</ul></div>';
      }).join('');
  }

  /** The animal the Score, Evidence and History tabs show: the chosen one, else the first in the list as it is now. */
  function pickDog(c) {
    var r = state.dog && c.byId[state.dog];
    if (!r) r = shownRows(c)[0] || c.results[0];
    if (r) state.dog = r.subject_id;
    return r || null;
  }

  function inner(v) { return fromHtml(v) + innerBody(v); }
  function innerBody(v) {
    var c = compute(v);
    /* nothing set up yet: My system is where it starts (empty, with Add scheme), not a dead end */
    if (!c.setUp) return state.tab === 'system' ? systemHtml(v)
      : '<p class="mut">Not set up yet.</p><p><button type="button" class="bb-f" data-bb-tab="system" data-go="breed/system">My system</button></p>';
    var err = c.error ? '<div class="card acc2"><p>' + v.esc(c.error) + '</p></div>' : '';
    /* a scheme that does not add up says so on every page; the scores below are still the rows' own */
    var seenSc = {};
    (c.results || []).forEach(function (r) {
      var sc = r.scheme; if (!sc || seenSc[sc.id]) return; seenSc[sc.id] = 1;
      var u = unfinished(totalsFor(v.T, sc.id, v.today));
      if (u && state.tab !== 'system') err += '<div class="card acc2" data-bb-unfinished="' + v.esc(sc.id) + '"><p>Set-up not finished: ' + v.esc(u) + '.</p></div>';
    });
    words = c.words || VERDICT;
    var tab = state.tab, body;
    if (state.many) {
      var ms = manyHtml(v, c, state.many);
      if (ms) return err + ms + tabsHtml(v, c);
      state.many = '';
    }
    if (DOG_TABS[tab]) {
      var r = pickDog(c);
      if (r && tab === 'score' && state.edit) {
        var screen = editHtml(v, r, state.edit);
        if (screen) return err + screen + tabsHtml(v, c);
        state.edit = '';
      }
      body = !r ? '<p class="mut">No animals scored yet.</p>' : tab === 'evidence' ? evidenceHtml(v, r, c) : tab === 'history' ? historyHtml(v, r, c) : dogHtml(v, r, c);
    } else if (tab === 'cal') body = calHtml(v, c);
    else if (tab === 'more') body = moreHtml(v, c);
    else if (tab === 'archive') body = archiveHtml(v, c);
    else if (tab === 'system') body = systemHtml(v);
    else if (tab === 'dna' && Dna) body = backMore() + Dna.screen(v.T, state.calc, v.esc, v.today, spWords(v));
    else if (tab === 'viewers' && Levels) body = viewersHtml(v);
    else body = listHtml(v, c);
    return err + body + tabsHtml(v, c);
  }

  /* The look (owner's design, 13 Nov 2026): house tokens only; Lexend 400, 500 and 600; nothing under 14px; 12px corners;
     1px lines inside; 3px verdict line; no fill at rest, pale grey (--hov) on hover or tap, no outline; the name is 16px and the
     score 18px (a Breed Better size, --bb-fs-name, so the house body size is unchanged).
     The name is a card title, so it is weight 600 (house.css: headings and card titles). Sex, age and the points line are meta:
     weight 400, 14px, muted (tokens.css --fs-small). A list row keeps --house-pad under its section icons. */
  var STYLE = [
    '#bbRoot,.bb-sec{--bb-fs-name:16px;--bb-tabs-h:64px}',
    '.bb-v{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:var(--radius);border:1px solid;font-size:var(--fs-small);font-weight:500;white-space:nowrap;background:transparent}',
    '.bb-pass{border-color:var(--ljr-5);color:var(--ink)}.bb-below_target{border-color:var(--ljr-3);color:var(--ink)}.bb-unverified{border-color:var(--ljr-6);color:var(--ink)}.bb-fail{border-color:var(--ljr-2);color:var(--ink)}',
    '.bb-due{font-size:var(--fs-small);color:var(--muted);white-space:nowrap}.bb-overdue{color:var(--ljr-3-text)}',
    '.bb-test{border-color:var(--ljr-7);color:var(--ink)}',
    '.bb-filt{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
    '.bb-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:0 0 12px}',
    '.bb-lab{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small);color:var(--muted);min-width:0;margin:0 0 12px}.bb-tools .bb-lab{margin:0}',
    '.bb-lab input,.bb-lab select{min-height:44px;width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:var(--radius);padding:6px 10px;background:var(--card);color:var(--ink);font-size:var(--fs-input,16px)}',
    '.bb-f{min-height:44px;padding:0 12px;display:inline-flex;align-items:center;gap:8px;font-weight:500}.bb-ico{padding:0;width:44px;justify-content:center}',
    '.bb-dog{display:flex;flex-wrap:nowrap;align-items:center;gap:12px;width:100%;min-height:44px;padding:12px 12px 12px 15px;margin:0 0 8px;text-align:left;position:relative;overflow:hidden;box-sizing:border-box}',
    '.bb-dog::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--v,var(--line))}',
    '.bb-name{font-weight:600;flex:1 1 auto;font-size:var(--bb-fs-name)}.bb-pts,.bb-why{color:var(--muted);font-size:var(--fs-small);font-weight:400}',
    '.bb-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}',
    /* list row: the row is one button; the section icons sit on top of it, in the info column */
    '.bb-ph.bb-ph-big{width:132px;height:132px}.bb-ph.bb-ph-big .bb-ring{width:100%;height:100%}.bb-ph.bb-ph-big .bb-pic{inset:16px}',
    '.bb-ph{width:84px;height:84px;flex-shrink:0;position:relative;border-radius:50%;background:var(--card)}.bb-ring{position:absolute;inset:0}',
    '.bb-pic{position:absolute;inset:12px;border-radius:50%;background:var(--card);overflow:hidden;display:block}',
    '.bb-pic img{width:100%;height:100%;object-fit:cover;display:block}.bb-pic img.off{display:none}',
    '.bb-pic88{position:relative;inset:auto;width:88px;height:88px;flex-shrink:0;border-radius:50%}',
    '.bb-info{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px}',
    '.bb-l1,.bb-l2{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.bb-l2{font-size:var(--fs-small);color:var(--muted);font-weight:400}',
    '.bb-l1 .bb-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.bb-sc{white-space:nowrap;font-size:var(--fs-small);color:var(--muted)}',
    '.bb-big{font-weight:600;font-size:var(--fs-figure);color:var(--ink);white-space:nowrap;font-variant-numeric:tabular-nums}',
    '.bb-vw{display:inline-flex;align-items:center;gap:4px;color:var(--ink);font-weight:500;white-space:nowrap}',
    '.bb-star{flex-shrink:0;fill:var(--ljr-2);stroke:var(--ljr-2);stroke-width:1.5;stroke-linejoin:round;vertical-align:-2px;margin-right:4px}',
    '.bb-title{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:0 0 8px}',
    /* dog page */
    '.bb-dhead{display:flex;align-items:center;gap:8px;margin:0 0 12px}.bb-dname{margin:0;font-size:var(--bb-fs-name);font-weight:600;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bb-nof{white-space:nowrap}',
    '.bb-sub{margin:0}.bb-strong{font-weight:600}',
    'details.bb-infobox>summary,details.bb-band>summary,details.bb-dna>summary,details.bb-showdone>summary{list-style:none}',
    'details>summary::-webkit-details-marker{display:none}',
    '.bb-infobox summary{cursor:pointer;display:flex;align-items:center;gap:8px;min-height:44px}',
    '.bb-chev{margin-left:auto;display:inline-flex;color:var(--muted)}details[open]>summary .bb-chev{transform:rotate(180deg)}',
    '.bb-infobd{display:flex;gap:12px;align-items:center;margin:8px 0}',
    '.bb-chips{display:flex;flex-wrap:wrap;gap:6px}.bb-tag{border:1px solid var(--line);border-radius:var(--radius);padding:2px 10px;font-size:var(--fs-small);font-weight:400}',
    '.bb-vbox{position:relative;display:flex;flex-direction:column;gap:10px;border-left:3px solid var(--v,var(--line))}',
    '.bb-vtop{display:flex;justify-content:space-between;align-items:center;gap:12px}.bb-vl{display:flex;align-items:center;gap:10px}',
    '.bb-vword{font-size:var(--fs-figure);font-weight:600}.bb-vr{text-align:right}.bb-huge{font-size:28px;font-weight:600;line-height:1}',
    '.bb-barw{position:relative;height:10px}.bb-bar{display:flex;height:10px;border:1px solid var(--line);box-sizing:border-box;background:var(--hov);border-radius:var(--radius);overflow:hidden}',
    '.bb-tp{background:repeating-linear-gradient(45deg,var(--c) 0 2px,transparent 2px 6px);opacity:.6}',
    '.bb-tmark{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:var(--ink)}',
    '.bb-three{display:flex;justify-content:space-between;gap:8px;font-size:var(--fs-small);color:var(--muted)}',
    '.bb-vbox .bb-why{margin:0;color:var(--ink)}.bb-scored{margin:0}',
    '.bb-band{border-left:3px solid var(--bl,var(--line))}.bb-band>summary{cursor:pointer;font-weight:500;display:flex;align-items:center;gap:8px;min-height:44px}',
    '.bb-cnt{font-weight:400}.bb-att{border-color:var(--bl,var(--line))}',
    '.bb-line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:8px 0;border-top:1px solid var(--line)}.bb-l{flex:1 1 55%;min-width:0}.bb-why{flex:1 1 100%;padding-left:24px}',
    '.bb-mk{display:inline-flex;width:16px}.bb-prove{flex:1 1 100%;padding-left:24px;font-size:var(--fs-small);color:var(--ink)}',
    '.bb-showdone>summary{cursor:pointer;display:flex;align-items:center;gap:8px;min-height:44px;color:var(--muted);font-size:var(--fs-small);border-top:1px solid var(--line)}',
    '.bb-src{min-height:24px;padding:0 8px;font-size:var(--fs-small);color:var(--ink)}@media (max-width:544px){.bb-src{min-height:44px}}',
    '.bb-sys-row{display:flex;justify-content:flex-end;margin:4px 0}.bb-sys-head{justify-content:space-between;align-items:center;gap:8px}.bb-sys-head>.bb-strong{flex:1 1 auto;text-align:left}.bb-sys-ans{list-style:none;margin:0;padding:0 0 0 24px;flex:1 1 100%}.bb-sys-ans li{display:flex;align-items:center;justify-content:space-between;gap:8px}.bb-sys-add{margin:8px 0;display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bb-sys-form{flex:1 1 100%}.bb-sys-pairs{border:1px solid var(--line);border-radius:var(--radius);padding:8px;margin:8px 0}.bb-sys-pair{display:flex;flex-wrap:wrap;gap:8px}.bb-sys-btns{display:inline-flex;gap:8px;flex-wrap:wrap}.bb-mv-ans{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:4px 0}[data-target-kind=""] .bb-mv-gate,[data-target-kind=""] .bb-mv-pts,[data-target-kind="gate"] .bb-mv-pts,[data-target-kind="points"] .bb-mv-gate{display:none}.bb-sys-ans li{flex-wrap:wrap}.bb-sys-acts{display:flex;gap:8px;flex-wrap:wrap}',
    '.bb-chip{display:inline-flex;align-items:center;gap:4px;padding:0;border:0;margin-top:4px}',
    '.bb-h{margin:0 0 4px;font-weight:600}.bb-h4{margin:16px 0 8px;font-size:var(--fs-body);font-weight:600;display:flex;gap:8px;align-items:center}',
    '.bb-edit{display:flex;flex-direction:column;gap:8px;align-items:flex-start}',
    '.bb-edit form{display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box}',
    /* calendar */
    '.bb-month{margin:12px 0}.bb-mhead{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}',
    '.bb-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;text-align:center}.bb-wd{font-size:var(--fs-small);color:var(--muted)}',
    '.bb-day{position:relative;min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:var(--radius);border-color:transparent;padding:0}',
    'span.bb-day{border:1px solid transparent;box-sizing:border-box}.bb-today,span.bb-today{border-color:var(--ink)}',
    '.bb-dots{display:flex;gap:2px;height:6px;margin-top:2px}.bb-dots i{width:6px;height:6px;border-radius:50%}',
    '.bb-dayon{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}',
    '.bb-calrow .bb-name{white-space:normal}.bb-calw{font-weight:500;font-size:var(--fs-small);white-space:nowrap}',
    '.bb-arch{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}',
    /* more, evidence, history, viewers */
    '.bb-more{min-height:56px}.bb-mic{display:inline-flex;color:var(--muted)}.bb-more .bb-pts{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '.bb-ev{display:flex;gap:12px;align-items:flex-start}.bb-evic{display:inline-flex;color:var(--muted);margin-top:2px}',
    '.bb-hist .bb-l1{align-items:center}.bb-hist p{margin:4px 0 0}',
    '.bb-shows{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:4px}.bb-shows li{display:flex;gap:8px;align-items:center;font-size:var(--fs-small)}.bb-shows li[data-on=false]{color:var(--muted)}',
    /* main's look (house selected look, logo header, section icons, enrol): later, so it wins where both style a thing */
      '.bb-v{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:var(--radius);border:1px solid;font-size:var(--fs-small);font-weight:500;white-space:nowrap;background:transparent}',
      '.bb-pass{border-color:var(--ljr-5);color:var(--ink)}.bb-below_target{border-color:var(--ljr-3);color:var(--ink)}.bb-unverified{border-color:var(--ljr-6);color:var(--ink)}.bb-fail{border-color:var(--ljr-2);color:var(--ink)}',
      '.bb-due{font-size:var(--fs-small);color:var(--muted);white-space:nowrap}.bb-overdue{color:var(--ljr-3-text)}',
      '.bb-test{border-color:var(--ljr-7);color:var(--ink)}',
      '.bb-filt{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
      '.bb-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:0 0 12px}',
      '.bb-lab{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small);color:var(--muted);min-width:0}',
      '.bb-lab input,.bb-lab select{min-height:44px;width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:var(--radius);padding:6px 10px;background:var(--card);color:var(--ink);font-size:var(--fs-input,16px)}',
      '.bb-f,.bb-dog,.bb-src,.bb-chip{font:inherit;color:var(--ink);background:transparent;border:1px solid var(--line);border-radius:var(--radius);cursor:pointer}',
      '.bb-f{min-height:44px;padding:0 12px;display:inline-flex;align-items:center;gap:8px;font-weight:500}',
      /* the house selected look (the owner, 15 Nov 2026). #main #bbRoot outranks the hub's own grey button hover, which still fills */
      '.bb-f:hover,.bb-dog:hover,.bb-src:hover,.bb-chip:hover,.bb-f:active,.bb-dog:active,.bb-src:active,.bb-chip:active,'
        + '#main #bbRoot .bb-f:hover,#main #bbRoot .bb-dog:hover,#main #bbRoot .bb-src:hover,#main #bbRoot .bb-tab:hover,#main #bbRoot .bb-f:active,#main #bbRoot .bb-dog:active'
        + '{background:var(--card);outline:1px solid var(--bb-hc,var(--v,var(--ink)));outline-offset:-1px}',
      '#main #bbRoot .bb-f:disabled,#main #bbRoot .bb-f:disabled:hover{background:var(--card);outline:none}',
      '.bb-f[aria-pressed=true],.bb-tab[aria-current=page],#main #bbRoot .bb-f[aria-pressed=true],#main #bbRoot .bb-tab[aria-current=page]{background:var(--card);box-shadow:inset 3px 0 0 var(--bb-hc,var(--ink))}.bb-f[aria-pressed=true]::before,.bb-tab[aria-current=page]>span::after{content:"\\2713";font-weight:600;color:var(--bb-hc,var(--ink))}',
      '.bb-tab[aria-current=page]>span{position:relative}.bb-tab[aria-current=page]>span::after{position:absolute;right:-4px;top:-4px;font-size:var(--fs-small)}',
      '.bb-f:disabled{opacity:.45;cursor:default;outline:none}.bb-nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}.bb-pn{display:inline-flex;align-items:center;gap:8px}',
      '.bb-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bb-top:focus-visible{border-radius:var(--radius)}.bb-top .bb-logo{width:40px;height:40px}',
      /* House rainbow (tokens.css --ljr-rainbow): red on the left through to purple on the right. The old bar started at purple. */
      '.bb-rb{height:3px;margin:8px 0 12px;border-radius:2px;background:var(--ljr-rainbow)}',
      '.bb-f:focus-visible,.bb-dog:focus-visible,.bb-src:focus-visible,.bb-chip:focus-visible{border-color:var(--ink);outline:none}',
      '.bb-dog{display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%;min-height:44px;padding:8px 12px;margin:0 0 8px;text-align:left}',
      'a.bb-dog,div.bb-dog{box-sizing:border-box;border:1px solid var(--line);border-radius:var(--radius,12px);background:var(--card,transparent);color:inherit;text-decoration:none}a.bb-dog:hover,#main #bbRoot a.bb-dog:hover{background:var(--card);outline:1px solid var(--ink);outline-offset:-1px}',
      '.bb-name{font-weight:600;flex:1 1 auto}.bb-pts,.bb-why{color:var(--muted);font-size:var(--fs-small);font-weight:400}',
      '.bb-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}.bb-head h3{margin:0;font-weight:500}',
      '.bb-band{border-left:3px solid var(--bb,var(--line))}.bb-band summary{cursor:pointer;font-weight:500;display:flex;align-items:center;gap:8px;min-height:44px}',
      '.bb-band{--bb-hc:var(--bb,var(--ink))}.bb-band>summary,.bb-infobox>summary{border-radius:inherit}.bb-showdone>summary{border-radius:var(--radius)}.bb-band>summary:hover,.bb-band>summary:focus-visible,.bb-band>summary:active{outline:1px solid var(--bb-hc);outline-offset:-1px}.bb-band summary .cnt{margin-left:auto}.bb-band summary::-webkit-details-marker{display:none}.bb-band summary{list-style:none}',
      '.bb-sic{width:30px;height:30px;flex:none;border:1px solid var(--line);border-radius:50%;display:inline-grid;place-items:center}',
      '.bb-res{display:inline-flex;align-items:center;gap:3px;font-size:var(--fs-small);font-weight:500}',
      '.bb-secs{display:flex;flex-wrap:wrap;gap:4px;flex:1 1 100%}.bb-secs i{width:26px;height:26px;border:1px solid var(--line);border-radius:50%;display:inline-grid;place-items:center}',
      '.bb-c-red{--bb:var(--ljr-2)}.bb-c-orange{--bb:var(--ljr-3)}.bb-c-yellow{--bb:var(--ljr-4)}.bb-c-green{--bb:var(--ljr-5)}.bb-c-blue{--bb:var(--ljr-6)}.bb-c-purple{--bb:var(--ljr-7)}.bb-c-white{--bb:var(--line)}.bb-c-black{--bb:var(--ink)}',
      '.bb-line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:8px 0}.bb-l{flex:1 1 60%}.bb-why{flex:1 1 100%}',
      '.bb-src{min-height:24px;padding:0 8px;font-size:var(--fs-small);color:var(--ink)}',
      '.bb-chip{display:inline-flex;align-items:center;gap:4px;padding:0;border:0;margin-top:4px}',
      /* list row and dog page (mock-up and Style, 12 Nov 2026): colour sits in lines and icons, never a fill at rest */
      '.bb-dog{position:relative;flex-wrap:nowrap;gap:12px;padding:12px 12px 12px 15px;overflow:hidden}',
      '.bb-dog::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--v,var(--line))}',
      '.bb-ph{width:84px;height:84px;flex-shrink:0;position:relative;border-radius:50%;background:var(--card)}.bb-ring{position:absolute;inset:0}',
      '.bb-ph.bb-ph-big{width:132px;height:132px}.bb-ph.bb-ph-big .bb-ring{width:100%;height:100%}.bb-ph.bb-ph-big .bb-pic{inset:16px}',
      '.bb-pic{position:absolute;inset:12px;border-radius:50%;background:var(--card);overflow:hidden;display:block}',
      '.bb-pic img{width:100%;height:100%;object-fit:cover;display:block}.bb-pic img.off{display:none}',
      '.bb-pic88{position:relative;inset:auto;width:88px;height:88px;flex-shrink:0;border-radius:50%}',
      '.bb-info{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px}',
      '.bb-l1,.bb-l2{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.bb-l2{font-size:var(--fs-small);color:var(--muted);font-weight:400}',
      '.bb-l1 .bb-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.bb-big{font-weight:600;font-size:18px;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.bb-vw{display:inline-flex;align-items:center;gap:4px;color:var(--ink);font-weight:500;white-space:nowrap}',
      '.bb-star{flex-shrink:0;fill:var(--ljr-2);stroke:var(--ljr-2);stroke-width:1.5;stroke-linejoin:round;vertical-align:-2px;margin-right:4px}',
      '.bb-infobox summary{cursor:pointer;display:flex;align-items:center;gap:8px;min-height:44px}.bb-strong{font-weight:600}',
      '.bb-infobd{display:flex;gap:12px;align-items:center;margin:8px 0}',
      '.bb-chips{display:flex;flex-wrap:wrap;gap:6px}.bb-tag{border:1px solid var(--line);border-radius:var(--radius);padding:2px 10px;font-size:var(--fs-small)}',
      '.bb-vbox{position:relative;display:flex;flex-direction:column;gap:10px;border-left:3px solid var(--v,var(--line))}',
      '.bb-vtop{display:flex;justify-content:space-between;align-items:center;gap:12px}.bb-vl{display:flex;align-items:center;gap:10px}',
      '.bb-vword{font-size:18px;font-weight:600}.bb-vr{text-align:right}.bb-huge{font-size:28px;font-weight:600;line-height:1}',
      '.bb-barw{position:relative;height:10px}.bb-bar{display:flex;height:10px;border:1px solid var(--line);box-sizing:border-box;background:var(--hov);border-radius:var(--radius);overflow:hidden}',
      '.bb-tp{background:repeating-linear-gradient(45deg,var(--c) 0 2px,transparent 2px 6px);opacity:.6}',
      '.bb-tmark{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:var(--ink)}',
      '.bb-three{display:flex;justify-content:space-between;gap:8px;font-size:var(--fs-small);color:var(--muted)}',
      '.bb-vbox .bb-why{margin:0;color:var(--ink)}',
      '.bb-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:0 0 12px}',
      '.bb-tab{font:inherit;font-size:var(--fs-small);color:var(--muted);background:transparent;border:1px solid var(--line);border-radius:var(--radius);min-height:44px;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}',
      '.bb-tab:hover,.bb-tab:active{background:none;outline:1px solid var(--ink);outline-offset:-1px}.bb-tab[aria-current=page]{color:var(--ink);font-weight:600}.bb-tab:focus-visible{border-color:var(--ink);outline:none}',
      '.bb-h{margin:0 0 4px;font-weight:600}',
      '.bb-edit{display:flex;flex-direction:column;gap:8px;align-items:flex-start}',
      '.bb-edit form{display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box}',
      '.bb-month{margin:12px 0}.bb-mhead{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}',
      '.bb-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;text-align:center}.bb-wd{font-size:var(--fs-small);color:var(--muted)}',
      '.bb-day{position:relative;min-height:36px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:var(--radius)}',
      '.bb-day i{width:6px;height:6px;border-radius:50%;background:var(--ljr-6);margin-top:2px}.bb-today{border:1px solid var(--ink)}',
      '.bb-calrow .bb-name{white-space:normal}',
      '.bb-arch{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.bb-sec{border-top:1px solid var(--line);padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}',
      '.bb-sec .bb-sechd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;width:100%;min-height:44px;padding:6px 8px;margin:0;border:1px solid var(--line);border-radius:8px;text-align:left;cursor:pointer;list-style:none}',
      '.bb-sec .bb-sechd::-webkit-details-marker{display:none}.bb-sec .bb-sechd:hover{background:none;outline:1px solid var(--bb-hc,var(--ink));outline-offset:-1px}',
      '.bb-secf>.bb-sechd>svg:last-child{transition:transform .15s}.bb-secf:not([open])>.bb-sechd>svg:last-child{transform:rotate(-90deg)}',
      '.bb-auto{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:8px 0}',
      '.bb-done{display:flex;align-items:center;gap:6px;margin:0;font-size:var(--fs-small)}.bb-err{margin:0}.bb-saved{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}',
      '.bb-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bb-unf{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px}.bb-odds{margin:0;padding:0;list-style:none;display:grid;gap:4px}.bb-odds li{display:flex;flex-wrap:wrap;gap:4px 8px}.bb-arch{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
      '.bb-sec{display:flex;flex-direction:column;gap:8px}.bb-misshd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;min-height:44px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;cursor:pointer;list-style:none}.bb-misshd::-webkit-details-marker{display:none}.bb-misshd>svg:last-child{margin-left:auto;transition:transform .15s}.bb-miss:not([open])>.bb-misshd>svg:last-child{transform:rotate(-90deg)}.bb-miss>.bb-gates{margin-top:6px}.bb-ret{margin-bottom:8px}',
      '.bb-secbd{display:flex;flex-direction:column;gap:8px;padding-top:8px}.bb-secgo{align-self:flex-start;min-height:44px;display:inline-flex;align-items:center;gap:4px}',
      '.bb-logo{flex:none;width:32px;height:32px}.bb-sect{font-weight:600;font-size:var(--fs-body)}.bb-secpts{margin-left:auto;white-space:nowrap}',
      '.bb-secbar{display:flex;flex-direction:column;gap:4px}.bb-secbar .bb-bar span{display:block;height:100%}',
      '.bb-gates{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}',
      '.bb-gates li{display:flex;align-items:center;gap:8px;min-height:32px;border-top:1px solid var(--line);font-size:var(--fs-small)}.bb-gates li:first-child{border-top:0}',
      '.bb-gl{flex:1;min-width:0}.bb-gw{color:var(--muted)}.bb-gates li[data-gate=fail] .bb-gw{color:var(--ljr-2-text)}',
      /* 3 Dec 2026 (the owner: "logo not correctly spaced with layout rules"): the heading, the Must pass line, the bar line and the
         pass rows share one 12px inset (the card rows' own) and the 8px gap; the logo sits inside it, centred on the title line. Screen only. */
      '@media screen{.bb-sec .bb-sechd,.bb-sec .bb-misshd{padding:6px 11px;gap:6px 8px;align-items:center}.bb-sec .bb-sechd>.bb-logo{margin:0;align-self:center}.bb-sec .bb-sechd>svg:last-child{margin-left:auto}.bb-sec .bb-secbar,.bb-sec .bb-gates li{padding-left:12px;padding-right:12px}}',
    /* 4 Dec 2026, the dog page header: photo 96px (the dog card main photo), name at the heading size, sex and age, then the
       verdict and score on one line; previous and next are 44px icon buttons. Screen only. */
    '@media screen{.bb-dhead{display:flex;flex-wrap:nowrap;align-items:flex-start;gap:12px;margin:12px 0}'
      + '.bb-dphoto{display:flex;flex:none}'
      + '.bb-dpic{width:96px;height:96px;border-radius:var(--radius);overflow:hidden;background:var(--hov);display:grid;place-items:center;border:1px solid var(--line);box-sizing:border-box}'
      + '.bb-dpic img{width:100%;height:100%;object-fit:cover;display:block}'
      + '#main button.bb-dpic,button.bb-dpic{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;cursor:pointer;color:var(--ink);font:inherit;font-size:var(--fs-small);font-weight:500;gap:4px}'
      + '.bb-dtext{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 auto}'
      + '#bbRoot h3.bb-dname,.bb-dname{margin:0;font-size:var(--fs-head);font-weight:600;line-height:1.3;overflow-wrap:anywhere}'
      + '.bb-dsub{color:var(--muted);font-size:var(--fs-small);font-weight:400}'
      + '.bb-dscore{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:var(--fs-body);font-weight:500;margin-top:4px}'
      + '.bb-nav .bb-pn{gap:4px}}',
    /* the dog page top: one card with the picture, the score and the verdict (the picture grows to 176px, never wider than 46% of the screen) */
    '@media screen{.bb-hero{gap:12px}.bb-hero .bb-hrow{margin:0;align-items:center;gap:14px}.bb-hero .bb-dtext{gap:2px}.bb-hero .bb-dname{font-size:var(--fs-title,24px);font-weight:600}'
      + '.bb-hero .bb-ph.bb-ph-big{width:min(176px,46vw);height:min(176px,46vw)}.bb-hero .bb-ph.bb-ph-big .bb-pic{inset:clamp(12px,3.4vw,20px)}'
      + '.bb-hero .bb-dpic{width:min(176px,46vw);height:min(176px,46vw)}'
      + '.bb-hscore{display:flex;align-items:baseline;gap:6px;margin-top:6px}.bb-hero .bb-huge{font-size:44px;line-height:1}.bb-hero .bb-dscore{margin-top:6px}'
      + '.bb-hero .bb-three{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.bb-hero .bb-three b{font-size:20px;color:var(--ink);line-height:1.2}.bb-hero .bb-three>span{display:flex;flex-direction:column;align-items:center;border:1px solid var(--line);border-radius:12px;padding:6px 4px;text-align:center}'
      + '.bb-hero .bb-three>span:nth-child(1){border-color:var(--ljr-5);background:color-mix(in srgb,var(--ljr-5) 8%,transparent)}.bb-hero .bb-three>span:nth-child(2){border-color:var(--ljr-6);background:color-mix(in srgb,var(--ljr-6) 8%,transparent)}.bb-hero .bb-three>span:nth-child(3){border-color:var(--ljr-2);background:color-mix(in srgb,var(--ljr-2) 8%,transparent)}}',
    /* 4 Dec 2026, Calendar: the due lists by dog, the dog's name at the heading size. Screen only. */
    '@media screen{.bb-calsec{margin:0 0 12px}.bb-calgrp{margin:8px 0 0}.bb-caldog{margin:8px 0;font-size:var(--fs-head);font-weight:600}.bb-calsum{margin:0 0 8px}}',
    /* the five tabs, fixed at the bottom of Breed Better, directly above the house bar; the page pads so nothing hides under them */
    '#bbRoot{padding-bottom:calc(var(--bb-tabs-h) + 16px)}',
    '.bb-tabs{margin:0;position:fixed;left:0;right:0;bottom:calc(var(--house-tabs-h,70px) + env(safe-area-inset-bottom,0px));z-index:19;display:flex;justify-content:center;gap:4px;height:var(--bb-tabs-h);padding:4px 8px;box-sizing:border-box;background:var(--card);border-top:1px solid var(--line)}',
    '.bb-tab{flex:1 1 0;max-width:128px;min-width:0;border-color:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:0;font-size:var(--fs-small);color:var(--ink)}',
    '.bb-tabic{width:32px;height:32px;border-radius:50%;border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}',
    '.bb-tabw{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.bb-tab[aria-current=page]{background:var(--hov);font-weight:600}.bb-tab[aria-current=page] .bb-tabic{border-color:transparent}',
    '.bb-tab:focus-visible{border-color:var(--ink)}',
    /* 18 Dec 2026 (owner: Breed 7 icons sat on the row's bottom edge, and sex and age were heavier than the name).
       CD Hub's "#main button" rule (padding 0 14px, weight 600, cdhub/index.html) outranks a single class, so the row's
       own 12px pad never applied and sex and age inherited 600 while the name was 500. Two ids sit above that rule.
       House (tokens.css / house.css): --house-pad inside a card, the name at card-title weight 600, meta at 400.
       The left pad keeps the 3px colour bar (--house-bar) and then the same 12px. Screen only, every width. */
    '@media screen{#main #bbRoot button.bb-dog{box-sizing:border-box;display:flex;flex-wrap:nowrap;align-items:center;gap:var(--house-gap);width:100%;min-height:44px;margin:0 0 8px;padding:var(--house-pad) var(--house-pad) var(--house-pad) calc(var(--house-pad) + var(--house-bar));font-weight:400;text-align:left;line-height:1.5}}',
    '@media screen{#main #rows section.bb-sec button.bb-sechd{box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;width:100%;min-height:44px;margin:0;padding:6px 11px;gap:6px 8px;font-weight:400;text-align:left;line-height:1.5}}'
  ];
  function cssText() { return STYLE.join('') + (Dna ? Dna.css() : ''); }
  function css() {
    if (typeof document === 'undefined' || document.getElementById('bbStyle')) return;
    var s = document.createElement('style'); s.id = 'bbStyle';
    s.textContent = cssText();
    document.head.appendChild(s);
  }

  /** After a draw: bring the section a button asked for into view (data-bb-band-go). */
  function focusSoon() {
    if (!state.focus || typeof document === 'undefined') return;
    var f = state.focus; state.focus = '';
    setTimeout(function () {
      var el = document.querySelector('[data-bb-band="' + (window.CSS && window.CSS.escape ? window.CSS.escape(f) : f) + '"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    }, 0);
  }

  /** The whole page. v = { T, today, esc } */
  function page(v) {
    v = withSetup(v);
    last = v; css();
    focusSoon();
    if (v.photos && typeof BLDGallery !== 'undefined' && typeof document !== 'undefined') BLDGallery.bind(document, PHOTOS);
    /* the heading drops the label only when every scored animal's scheme is signed off; nothing scored keeps it */
    var res = compute(v).results, done = res.length && res.every(function (r) { return signedOff(r, v.today); });
    return '<h2 class="bb-top">' + LOGO + '<span>' + nm() + '</span>' + (done ? '' : ' ' + TESTING) + '</h2><div class="bb-rb" aria-hidden="true"></div><div id="bbRoot">' + inner(v) + '</div>';
  }

  /** The score on a dog card, as one small button. Empty when that animal is not enrolled. */
  function chip(v, id) {
    v = withSetup(v);
    last = v; css();
    var r = compute(v).byId[id];
    if (!r) return '';
    var off = signedOff(r, v.today);
    return '<button type="button" class="bb-chip" data-go="breed" data-bb-dog="' + v.esc(id) + '" aria-label="' + nm() + ' score' + (off ? '' : ', testing: trial scores, not yet signed off') + '">' + pill(r) + '<span class="bb-pts">' + total(r) + '</span>' + (off ? '' : TESTING) + '</button>';
  }

  /* The Breed Better logo file sits beside this script (bb-logo.svg). */
  var LOGO_SRC = (function () { try { var c = document.currentScript && document.currentScript.src; return c ? c.replace(/[^/]*$/, '') + 'bb-logo.svg' : 'bb-logo.svg'; } catch (e) { return 'bb-logo.svg'; } }());
  var LOGO = '<img class="bb-logo" src="' + LOGO_SRC + '" width="32" height="32" alt="' + nm() + ' logo">';
  var GATE_WORD = { pass: 'Passed', fail: 'Failed', unverified: 'Missing' };
  var GATE_ICON = { pass: ICON.pass, fail: ICON.fail, unverified: 'M12 8v5 M12 16h.01 M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0' };

  /** The Breed Better section on a dog card: ONE line, folded (logo, verdict, Testing, "x of y" points, chevron).
   *  Unfolds in place to the checks grouped by section, must pass first, things to do first in each.
   *  Every line opens that animal's Score tab at that check's section. */
  function section(v, id) {
    v = withSetup(v);
    last = v; css();
    var c = compute(v), r = c.byId[id];
    if (c.young[id]) return '';
    if (!r) return notInHtml(v, c, id);
    var esc = v.esc, all = r.points_available || 0, hasT = r.target !== '' && r.target !== undefined;
    var pc = all ? Math.min(100, 100 * r.points_earned / all) : 0, tp = hasT && all ? Math.min(100, 100 * r.target / all) : null;
    var gates = r.lines.filter(function (l) { return l.kind === 'gate'; });
    /* the owner, 15 Nov 2026 (later): the score is a normal part of the card and always shows; the must-pass list is folded
       behind one line ("3 missing"), as it may grow long; open or folded is remembered per dog on this device.
       A tap on the heading opens this dog's Breed Better entry; "Back to <dog>" there returns to this card. */
    var cnt = { fail: 0, unverified: 0, pass: 0 }, k = verdictOf(r);
    gates.forEach(function (l) { var o = l.gate_outcome || 'unverified'; cnt[o] = (cnt[o] || 0) + 1; });
    var miss = [cnt.unverified ? cnt.unverified + ' missing' : '', cnt.fail ? cnt.fail + ' failed' : ''].filter(Boolean).join(' · ')
      || 'All ' + gates.length + ' passed';
    var acts = unenrolHtml(v, c.enrol[id]), off = signedOff(r, v.today);
    return '<section class="bb-sec" data-k="bb" aria-label="' + nm() + '">'
      + '<button type="button" class="bb-chip bb-sechd" data-go="breed" data-bb-dog="' + esc(id) + '" aria-label="' + nm() + ': ' + esc((r.words && r.words[k]) || VERDICT[k] || '') + ', ' + total(r) + (off ? '' : '. Testing') + '. Open the ' + nm() + ' page">'
      + LOGO + '<span class="bb-sect">' + nm() + '</span>' + pill(r) + (off ? '' : TESTING)
      /* 3 Dec 2026 (the owner): the figure shows once, on the bar line; the heading keeps only title, badges and the arrow */
      + (all ? '' : '<span class="bb-pts bb-secpts">' + total(r) + '</span>') + ic('M9 6l6 6l-6 6', 16) + '</button>'
      + (all ? '<div class="bb-secbar"><div class="bb-barw"><div class="bb-bar" role="img" aria-label="' + r.points_earned + ' of ' + all + ' points' + (hasT ? ', target ' + r.target : '') + '">'
        + '<span style="width:' + pc.toFixed(1) + '%;background:var(' + VTEXT[k] + ')"></span></div>'
        + (tp !== null ? '<span class="bb-tmark" style="left:' + tp.toFixed(1) + '%" title="Target ' + r.target + '"></span>' : '') + '</div>'
        + '<div class="bb-three"><span>' + r.points_earned + ' of ' + all + '</span>' + (hasT ? '<span>target ' + r.target + ' (' + Math.round(tp) + '%)</span>' : '') + '</div></div>' : '')
      + (gates.length ? '<details class="bb-secf bb-miss" data-bb-sec="' + esc(id) + '"' + (secOpen(id) ? ' open' : '') + '>'
        + '<summary class="bb-misshd"><span class="bb-strong">Must pass</span><span class="bb-pts bb-misscnt">' + miss + '</span>' + ic('M6 9l6 6l6 -6', 16) + '</summary>'
        + '<ul class="bb-gates">' + gates.map(function (l) {
          var o = l.gate_outcome || 'unverified';
          return '<li data-gate="' + esc(o) + '">' + ic(GATE_ICON[o] || GATE_ICON.unverified, 16, 'var(' + (VTEXT[o] || '--muted') + ')')
            + '<span class="bb-gl">' + esc(l.label_then) + '</span><span class="bb-gw">' + (GATE_WORD[o] || o) + '</span></li>';
        }).join('') + '</ul></details>' : '')
      + (acts ? '<span class="bb-acts">' + acts + '</span>' : '')
      + '</section>';
  }


  /** What an inspector link may show of one animal's must-pass checks: the word, the answer, its date and when it is next due.
   *  Never points, target or ranking. For the save script to send to an inspector (it does not yet; see the PR). */
  function mustPassFor(r) {
    return r.lines.filter(function (l) { return l.kind === 'gate'; }).map(function (l) {
      return { subject_id: r.subject_id, label: l.label_then, outcome: l.gate_outcome || 'unverified', answer: l.answer_then, date: l.date_then, due_date: l.due_date,
        evidence_table: l.evidence_table, evidence_id: l.evidence_id };
    });
  }

  /* Back to where the owner came from (15 Nov 2026): a tap on a dog card's Breed Better heading keeps that card and its place.
     The hub pushes a real history entry for #/breed (HubNav.back, NAV #610), so the phone's Back works too; this button
     is HubNav's own "\u2190 Back to <dog>" (data-hub-back: HubNav steps back). Only a dog card sets the dog (from.id);
     the hub's menu leaves it blank, so no button then. A cold link has no entry and shows none. */
  function nav() { return typeof window !== 'undefined' && window.HubNav && window.HubNav.back ? window.HubNav.back : null; }
  function fromHtml(v) {
    var f = state.from || fromHistory();
    if (!f || !f.id) return '';
    if (!state.from) state.from = f;
    var inHistory = fromHistory();
    /* the history entry is ours: HubNav's button and Back. Otherwise (no entry yet), the old way back by address. */
    if (nav() && inHistory) return '<button type="button" class="cb hback bb-ret" data-hub-back>\u2190 Back to ' + v.esc(f.label || 'the card') + '</button>';
    return '<button type="button" class="bb-f bb-ret hback" data-bb-return="1">' + ic('M15 6l-6 6l6 6', 18) + 'Back to ' + v.esc(f.label || 'the card') + '</button>';
  }
  function fromHistory() {
    var h = null, n = nav();
    try { h = n ? n.from() : (history.state && history.state.from); } catch (err) { h = null; }
    return h && h.hash && h.id && /^#\/breed(\/|$)/.test(location.hash) ? { id: h.id, label: h.label, hash: h.hash, y: h.y, top: null } : null;
  }
  function cameFrom(b) {
    var card = b.closest && b.closest('article.dc'), id = b.getAttribute('data-bb-dog'), v = last || {};
    if (!card) { state.from = null; return; }
    var d = (v.dogs || {})[id] || {}, r = v.T ? compute(v).byId[id] || {} : {};
    var from = { id: card.getAttribute('data-dog') || id, label: t(d.name) || t(r.name), hash: location.hash || '#/dogs', y: window.scrollY };
    state.from = { id: from.id, label: from.label, hash: from.hash, y: from.y, top: card.getBoundingClientRect().top };
    state.tab = 'dogs';
    /* the hub pushes #/breed on this same click; then its entry carries where we came from */
    setTimeout(function () { try { if (location.hash === '#/breed') history.replaceState(Object.assign({}, history.state || {}, { from: from }), '', location.href); } catch (err) { /* no history: the button still works */ } }, 0);
  }
  function backToCard() {
    var f = state.from;
    if (!f) return;
    if (location.hash !== f.hash) { if (!/^#\/breed(\/|$)/.test(location.hash)) state.from = null; return; }
    state.from = null;
    setTimeout(function () {   /* after the hub has drawn the page again */
      var card = f.top === null ? null : document.querySelector('article.dc[data-dog="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]');
      window.scrollTo(0, card ? card.getBoundingClientRect().top + window.scrollY - f.top : f.y);
    }, 0);
  }

  /* ---- Enrol and un-enrol on every animal's card (the owner, 15 Nov 2026). Saves go through the host: v.canWrite(),
     v.enrol(subjectId, schemeId, fromDate), v.unenrol(enrolment, reason, toDate), then v.refresh(). Nothing is deleted:
     un-enrol fills the enrolment's to date with a reason; the animal moves to the Archive, where Enrol brings it back. ---- */
  var enrolMsg = {};
  /* the open set-up form: { what, at, add } (My system) */
  state.sys = null;
  function canSave(v) { return !!(v.canWrite && v.canWrite() && v.enrol && v.unenrol); }
  function msgHtml(id) {
    var m = enrolMsg[id];
    if (!m) return '';
    return m.ok ? '<p class="bb-done" role="status" data-bb-enrol-msg>' + ic('M5 12l5 5l10 -10', 16, 'var(--ljr-5-text)') + last.esc(m.text) + '</p>'
      : '<p class="bb-err" role="alert" data-bb-enrol-msg>' + last.esc(m.text) + '</p>';
  }
  function refresh() { memo = null; if (last && typeof last.refresh === 'function') last.refresh(); else redraw(); }
  function hhmm() { try { return new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date()); } catch (e) { return ''; } }
  /* un-enrol ends the enrolment yesterday, so today it is already out; an enrolment that began today ends today */
  function endDay(e, today) { var y = addDays(today, -1); return e.from && y < e.from ? today : y; }
  /* Amend names the newest saved row for that id: the original, or the last row that fixed it (S1 refuses a second fix of
     the same row). */
  function fixTarget(v, what, id) {
    var rows = (v.rawT || v.T)[{ scheme: 'BLD-score_scheme.csv', section: 'BLD-score_band.csv', check: 'BLD-score_criterion.csv', answer: 'BLD-score_point.csv' }[what]] || [];
    var cur = id, moved = true;
    while (moved) { moved = false; for (var i = 0; i < rows.length; i++) if (t(rows[i].corrects_id) === cur) { cur = t(rows[i].id); moved = true; break; } }
    return cur;
  }
  /** Update a form's running total from the box being typed in. */
  function liveTotal(el) {
    var live = el.form.querySelector('[data-bb-sys-live="' + el.name + '"]');
    if (!live) return;
    var n = Number(el.value); if (isNaN(n)) n = 0;
    var base = Number(live.getAttribute('data-base')) || 0, floor = Number(live.getAttribute('data-floor')) || 0, of = Number(live.getAttribute('data-of')) || 0;
    var sum = tidyN(base + (live.hasAttribute('data-floor') ? Math.max(floor, n) : n));
    live.textContent = live.getAttribute('data-word') + ': ' + fmt(sum) + ' of ' + fmt(of);
    live.className = sum === of ? 'bb-pts' : 'bb-pts bb-err';
  }
  function setupSubmit(f) {
    var v = last, msg = f.querySelector('[data-bb-sys-msg]');
    function say(text, bad) { if (msg) { msg.textContent = text; msg.className = bad ? 'bb-err' : 'bb-pts'; } }
    var p = setupFields(v, f), why = setupWhy(v, p.what || f.getAttribute('data-bb-sys-form'));
    if (why) { say(why, true); return; }
    if (p.error) { say(p.error, true); return; }
    var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    say('Saving…');
    var id = 'sys:' + p.what + ':' + p.at, done = 0;
    /* one save after another; a change from a date saves the new check, then each of its answers again under the new check */
    var chain = Promise.resolve();
    p.saves.forEach(function (sv) {
      chain = chain.then(function () {
        return Promise.resolve(v.saveSetup(sv.table, sv.fields)).then(function (r) {
          done++;
          if (sv.answers) {
            if (!(r && r.id)) throw new Error('The check was saved, but its answers could not be moved. Add them again under it.');
            return sv.answers.reduce(function (c3, a) { return c3.then(function () { var fa = Object.assign({}, a, { criterion_id: r.id }); return v.saveSetup('score_point', fa); }); }, Promise.resolve());
          }
          if (!sv.copyAnswersFrom) return null;
          var newId = r && r.id;
          if (!newId) throw new Error('The check was saved, but its answers could not be copied. Add them again under the new version.');
          var answers = ((v.T['BLD-score_point.csv']) || []).filter(function (a) { return t(a.criterion_id) === sv.copyAnswersFrom && Score.inForce(a, sv.fields.from_date); });
          return answers.reduce(function (c2, a) {
            return c2.then(function () {
              var fa = {}; SETUP_COLS.answer.forEach(function (k) { if (t(a[k])) fa[k] = t(a[k]); });
              fa.criterion_id = newId; fa.from_date = sv.fields.from_date; delete fa.to_date;
              return v.saveSetup('score_point', fa);
            });
          }, Promise.resolve());
        });
      });
    });
    chain.then(function () {
      state.sys = null; enrolMsg[id] = { ok: true, text: 'Saved ' + hhmm() }; setupMemo = null; refresh();
    }, function (err) { if (btn) btn.disabled = false; say((err && err.message) || 'Not saved. Try again.', true); if (done) { setupMemo = null; } });
  }
  function ftbSubmit(f) {
    var v = last, msg = f.querySelector('[data-bb-edit-msg]');
    function say(text, bad) { if (msg) { msg.textContent = text; msg.className = bad ? 'bb-err' : 'bb-pts'; } }
    if (!v || !v.saveFtb || !(v.canWrite && v.canWrite())) { say('Saving needs the save address on this device.', true); return; }
    var on = t(f.on && f.on.value), answer = t(f.answer && f.answer.value), field = f.getAttribute('data-bb-ftb-field');
    if (!on || !answer) { say('Pick the date and the result.', true); return; }
    var fields = { subject_id: f.getAttribute('data-bb-subject'), assessed_on: on }; fields[field] = answer;
    var fnote = t(f.note && f.note.value); if (fnote) fields.notes = fnote;
    var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    say('Saving…');
    Promise.resolve(v.saveFtb(fields)).then(function () { state.edit = ''; state.editPushed = false; refresh(); },
      function (err) { if (btn) btn.disabled = false; say((err && err.message) || 'Not saved. Try again.', true); });
  }
  /* 4 Dec 2026 (the owner: "remove time from requirements, not needed"): Breed Better asks for a date only. A check row
     needs a time with its zone, so the app fills it behind the scenes: now when the date is today, else 12:00 London on that
     day with confirm_unusual (the owner chose an earlier day on purpose). The owner never sees or types a time. */
  function londonNoon(day) {
    var p = String(day || '').split('-').map(Number);
    if (p.length < 3 || !(p[0] > 0)) return '';
    var guess = Date.UTC(p[0], p[1] - 1, p[2], 12, 0), g = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess)).forEach(function (x) { g[x.type] = Number(x.value); });
    return new Date(guess - (Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - guess)).toISOString();
  }
  function checkFields(ctype, subjectId, on, outcome, note, today, nowIso) {
    var f = { check_type_id: ctype, subject_id: subjectId, outcome: outcome, note: note, how_recorded: 'typed' };
    if (!on || on === today) f.happened_at = nowIso || new Date().toISOString();
    else { f.happened_at = londonNoon(on); f.confirm_unusual = 'yes'; }
    return f;
  }
  /** A refusal about a time or time zone is never shown: the owner only ever picks a date. */
  function plainErr(err) {
    var m = (err && err.message) || '';
    return /time zone|date and time/i.test(m) ? 'Not saved: check the date and try again.' : m;
  }
  function manySubmit(f) {
    var v = last, critId = f.getAttribute('data-bb-many-form'), msg = f.querySelector('[data-bb-many-msg]');
    function say(text, bad) { manyMsg = { text: text, bad: !!bad }; if (msg) { msg.textContent = text; msg.className = bad ? 'bb-err' : 'bb-pts'; } }
    var crit = v && (v.T['BLD-score_criterion.csv'] || []).filter(function (x) { return x.id === critId; })[0], target = saveTarget(crit);
    if (!target || !(v.canWrite && v.canWrite()) || !(target.kind === 'check' ? v.saveCheck : v.saveFtb)) { say('Saving needs the save address on this device.', true); return; }
    var on = t(f.on && f.on.value), ids = Array.prototype.filter.call(f.querySelectorAll('input[name=dog]'), function (x) { return x.checked; }).map(function (x) { return x.value; });
    var outcome = f.outcome ? t(f.outcome.value) : '', note = f.note ? t(f.note.value) : '', answer = f.answer ? t(f.answer.value) : '';
    if (!on) { say('Pick the date.', true); return; }
    if (!ids.length) { say('Tick at least one ' + spWords(v).one + '.', true); return; }
    if (target.kind === 'check' && outcome !== 'ok' && !note) { say('Add a note: say briefly what the concern is or why it was not done.', true); return; }
    if (target.kind === 'ftb' && !answer) { say('Pick the result.', true); return; }
    var names = {}; (compute(v).results || []).forEach(function (r) { names[r.subject_id] = r.name; });
    var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    var done = 0, failed = [], held = 0;
    function one(i) {
      if (i >= ids.length) {
        var off = held && v.tableOff ? v.tableOff(target.kind === 'check' ? 'check_log' : 'fit_to_breed') : '';
        say('Saved ' + done + ' of ' + ids.length + '.' + (held ? ' Kept on this device ' + held + '.' + (off ? ' ' + off + '.' : '') : '') + (failed.length ? ' Not saved: ' + failed.join('; ') + '.' : ''), failed.length > 0 || held > 0);
        refresh(); return;
      }
      say('Saving ' + (i + 1) + ' of ' + ids.length + '…');
      var fields;
      if (target.kind === 'check') fields = checkFields(target.ctype, ids[i], on, outcome, note, v.today);
      else { fields = { subject_id: ids[i], assessed_on: on }; fields[target.field] = answer; if (note) fields.notes = note; }
      Promise.resolve(target.kind === 'check' ? v.saveCheck(fields) : v.saveFtb(fields)).then(function () { done++; one(i + 1); },
        function (err) {
          /* switched off on the save script (4 Dec 2026): the save is kept on this phone, held until Send now; the rest are
             held the same way without being sent, one per dog */
          if (v.tableOff && v.tableOff(target.kind === 'check' ? 'check_log' : 'fit_to_breed')) { held++; one(i + 1); return; }
          failed.push((names[ids[i]] || ids[i]) + ' (' + (plainErr(err) || 'not saved') + ')'); one(i + 1); });
    }
    one(0);
  }
  function enrolClick(b) {
    var v = last, id;
    if (!v) return false;
    if (b.hasAttribute('data-bb-unenrol')) { state.unenrol = b.getAttribute('data-bb-unenrol'); delete enrolMsg[state.unenrol]; refresh(); return true; }
    if (b.hasAttribute('data-bb-unenrol-x')) { state.unenrol = ''; refresh(); return true; }
    if (b.hasAttribute('data-bb-unenrol-go')) {
      id = b.getAttribute('data-bb-unenrol-go');
      var box = b.closest('.bb-unf'), inp = box && box.querySelector('[data-bb-reason]'), reason = inp ? t(inp.value) : '';
      var en = compute(v).enrol[id];
      if (!reason) { enrolMsg[id] = { ok: false, text: 'Add a reason.' }; refresh(); return true; }
      if (!en) { state.unenrol = ''; refresh(); return true; }
      b.disabled = true;
      Promise.resolve(v.unenrol(en, reason, endDay(en, v.today))).then(function () {
        state.unenrol = ''; enrolMsg[id] = { ok: true, text: 'Un-enrolled ' + hhmm() + '. It is in the Archive.' }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    if (b.hasAttribute('data-bb-score-save')) {
      var r0 = compute(v).byId[b.getAttribute('data-bb-score-save')];
      if (!r0) return true;
      id = 'score:' + r0.subject_id; b.disabled = true;
      Promise.resolve(v.saveScore(scoreFields(r0))).then(function () {
        enrolMsg[id] = { ok: true, text: 'Saved ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    if (b.hasAttribute('data-bb-auto')) {
      var sid = b.getAttribute('data-bb-auto'), val = b.getAttribute('data-bb-auto-v');
      id = 'auto:' + sid; b.disabled = true;
      Promise.resolve(v.setRule(AUTO_KEY, autoNext(v.T, v.today, sid, val === 'on'), v.today, 'Owner setting, ' + nm() + ' My system')).then(function () {
        enrolMsg[id] = { ok: true, text: 'Saved ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    if (b.hasAttribute('data-bb-enrol')) {
      id = b.getAttribute('data-bb-enrol');
      b.disabled = true;
      Promise.resolve(v.enrol(id, b.getAttribute('data-bb-scheme'), v.today)).then(function () {
        enrolMsg[id] = { ok: true, text: 'Enrolled ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    return false;
  }

  /* ---- Animals inside Breed Better (the owner, 4 Dec 2026): Add (an animal already held, or a new one) and enrol it from a
     date; Edit its name, sex and date of birth; Archive (end the enrolment from a date, with a reason: never deleted) and
     Re-enrol, as an Active / Archived switch. Saves go through the host, the same in the hub and standalone:
     v.createSubject(fields, photo) -> {id}, v.editSubject(id, fields), v.enrol, v.unenrol. Without them it says so, once. ---- */
  var addState = null, actState = { arch: '', edit: '', words: '', typed: {} };   /* typed: what she has typed, kept across a redraw */
  function sexWords(v) {
    var o = [];
    (v.T['BLD-subject.csv'] || []).forEach(function (x) { var w = t(x.sex); if (w && o.indexOf(w) < 0) o.push(w); });
    return o.length ? o.sort() : ['Female', 'Male'];
  }
  function addAdapter(v, c) {
    var sexes = sexWords(v), enrolled = c ? c.byId : {};
    return {
      canWrite: function () { return !!(v.canWrite && v.canWrite() && v.enrol && v.createSubject); },
      listCandidates: function () {
        var st = {};
        (v.T['BLD-subject_status.csv'] || []).forEach(function (x) { if (!st[x.subject_id] || t(x.from_date) >= t(st[x.subject_id].from_date)) st[x.subject_id] = x; });
        return (v.T['BLD-subject.csv'] || []).filter(function (x) {
          var s0 = st[x.id]; return !enrolled[x.id] && (!s0 || /^active$/i.test(t(s0.state)));
        }).map(function (x) { return { id: x.id, name: t(x.name), sex: t(x.sex), dob: t(x.dob) }; })
          .sort(function (a, b) { return a.name.localeCompare(b.name); });
      },
      species: function () {
        var rows = (v.T['BLD-species.csv'] || []).filter(function (x) { return !/^no$/i.test(t(x.active)); });
        var sch = (v.T['BLD-score_scheme.csv'] || [])[0] || {}, want = t(sch.species_id).toLowerCase();
        rows.sort(function (a, b) { return ([t(b.id), t(b.code)].indexOf(want) >= 0 ? 1 : 0) - ([t(a.id), t(a.code)].indexOf(want) >= 0 ? 1 : 0); });
        return (rows.length ? rows : [{ id: want || 'animal', common_name: cap(spWords(v).one) }]).map(function (x) { return { id: t(x.id), name: t(x.common_name) || t(x.id), sexes: sexes }; });
      },
      kinds: function () {
        var o = []; (v.T['BLD-subject.csv'] || []).forEach(function (x) { var k = t(x.kind); if (k && o.indexOf(k) < 0) o.push(k); });
        return o.sort();
      },
      noColour: true,
      createSubject: function (f, photo) { return v.createSubject(f, photo); },
      enrol: function (id, scheme, from) { return v.enrol(id, scheme, from); },
      photos: !!v.subjectPhotos
    };
  }
  function addHtml(v, c) {
    if (!AddDog) return '';
    if (!addState) return '<p class="bb-acts"><button type="button" class="bb-f" data-bb-add-open="1">Add</button></p>';
    var ad = addAdapter(v, c);
    if (!ad.listCandidates().length && addState.mode === 'pick') addState.mode = 'new';
    return '<div class="card bb-addbox" data-bb-addbox="1"><div class="bb-sys-row"><span class="bb-strong">' + v.esc('Add ' + (/^[aeiou]/.test(spWords(v).one) ? 'an ' : 'a ') + spWords(v).one) + '</span>'
      + '<button type="button" class="bb-f" data-bb-add-close="1">Close</button></div>'
      + AddDog.html(ad, { mode: addState.mode, schemeId: enrolScheme(v, c, ''), today: v.today, words: spWords(v) }, addState) + '</div>';
  }
  function typed(k, dflt) { return actState.typed[k] !== undefined ? actState.typed[k] : dflt; }
  function canEdit(v) { return !!(v.canWrite && v.canWrite() && v.editSubject); }
  /** Active / Archived, the animal's place in Breed Better (not its own status). Archived asks for the last day and why. */
  function switchHtml(v, c, id, archived) {
    var esc = v.esc, can = canSave(v), open = actState.arch === id && !archived;
    var out = '<div class="bb-filt" role="group" aria-label="In ' + nm() + '">'
      + '<button type="button" class="bb-f" data-bb-act="' + esc(id) + '" aria-pressed="' + !archived + '"' + (can ? '' : ' disabled') + '>Active</button>'
      + '<button type="button" class="bb-f" data-bb-arch="' + esc(id) + '" aria-pressed="' + archived + '"' + (can ? '' : ' disabled') + '>Archived</button></div>';
    if (open) out += '<div class="bb-unf" data-bb-arch-form="' + esc(id) + '"><label class="bb-lab">Last day<input type="date" data-bb-arch-to max="' + esc(v.today) + '" value="' + esc(typed('to', v.today)) + '"></label>'
      + '<label class="bb-lab">Why<input type="text" data-bb-arch-why autocomplete="off" maxlength="200" value="' + esc(typed('why', '')) + '"></label>'
      + '<button type="button" class="bb-f" data-bb-arch-go="' + esc(id) + '">Archive</button><button type="button" class="bb-f" data-bb-arch-x="1">Cancel</button></div>';
    return out + (can ? '' : '<span class="bb-pts">' + NOSAVE + '</span>');
  }
  function editSubjectHtml(v, id) {
    var esc = v.esc, x = (v.T['BLD-subject.csv'] || []).filter(function (s0) { return s0.id === id; })[0] || {};
    if (actState.edit !== id) return '<button type="button" class="bb-f" data-bb-ed="' + esc(id) + '"' + (canEdit(v) ? '' : ' disabled') + '>Edit</button>';
    return '<div class="card bb-unf" data-bb-ed-form="' + esc(id) + '">'
      + '<label class="bb-lab">Name<input type="text" data-bb-ed-f="name" autocomplete="off" maxlength="80" value="' + esc(typed('name', t(x.name))) + '"></label>'
      + '<label class="bb-lab">Sex<select data-bb-ed-f="sex">' + sexWords(v).map(function (w) { return '<option' + (typed('sex', t(x.sex)) === w ? ' selected' : '') + '>' + esc(w) + '</option>'; }).join('') + '</select></label>'
      + '<label class="bb-lab">Date of birth<input type="date" data-bb-ed-f="dob" max="' + esc(v.today) + '" value="' + esc(typed('dob', t(x.dob))) + '"></label>'
      + '<button type="button" class="bb-f" data-bb-ed-go="' + esc(id) + '">Save</button><button type="button" class="bb-f" data-bb-ed-x="1">Cancel</button></div>';
  }
  /** On the animal's Score page, after the groups: its place in Breed Better and Edit. */
  function animalActsHtml(v, c, id) {
    return '<div class="card bb-animal" data-bb-animal="' + v.esc(id) + '">' + switchHtml(v, c, id, false) + ' ' + editSubjectHtml(v, id) + msgHtml(id) + '</div>';
  }
  function animalClick(b) {
    var v = last, id, c;
    if (!v) return false;
    if (b.hasAttribute('data-bb-add-open')) { addState = { mode: 'pick', fields: {} }; redraw(); return true; }
    if (b.hasAttribute('data-bb-add-close')) { addState = null; redraw(); return true; }
    if (addState && b.hasAttribute('data-ad-mode')) { addState.mode = b.getAttribute('data-ad-mode'); addState.message = ''; redraw(); return true; }
    if (addState && b.hasAttribute('data-ad-pick')) { addState.picked = b.getAttribute('data-ad-pick'); redraw(); return true; }
    if (addState && b.hasAttribute('data-ad-save')) {
      c = compute(v);
      var opts = { mode: addState.mode, schemeId: enrolScheme(v, c, ''), today: v.today, words: spWords(v) };
      addState.busy = true; addState.message = ''; addState.errors = {}; redraw();
      AddDog.save(addAdapter(v, c), opts, addState, addState.photo || null).then(function (nid) {
        addState = null; enrolMsg[nid] = { ok: true, text: 'Added ' + hhmm() }; state.dog = nid; refresh();
      }, function (err) { if (!addState) return; addState.busy = false; addState.errors = err.fields || {}; addState.message = (err && err.message) || 'Not saved.'; redraw(); });
      return true;
    }
    if (b.hasAttribute('data-bb-arch')) { actState.typed = {}; actState.arch = b.getAttribute('data-bb-arch'); delete enrolMsg[actState.arch]; redraw(); return true; }
    if (b.hasAttribute('data-bb-arch-x')) { actState.typed = {}; actState.arch = ''; redraw(); return true; }
    if (b.hasAttribute('data-bb-arch-go')) {
      id = b.getAttribute('data-bb-arch-go');
      var box = b.closest('[data-bb-arch-form]'), to = t(box && box.querySelector('[data-bb-arch-to]').value), why = t(box && box.querySelector('[data-bb-arch-why]').value);
      var en = compute(v).enrol[id];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) { enrolMsg[id] = { ok: false, text: 'Pick the last day.' }; redraw(); return true; }
      if (!why) { enrolMsg[id] = { ok: false, text: 'Say why.' }; redraw(); return true; }
      if (!en) { actState.arch = ''; redraw(); return true; }
      if (en.from && to < en.from) { enrolMsg[id] = { ok: false, text: 'The last day is before it was enrolled.' }; redraw(); return true; }
      b.disabled = true;
      Promise.resolve(v.unenrol(en, why, to)).then(function () {
        actState.arch = ''; actState.typed = {}; enrolMsg[id] = { ok: true, text: 'Archived ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    if (b.hasAttribute('data-bb-act')) {
      id = b.getAttribute('data-bb-act'); c = compute(v);
      if (c.byId[id]) return true;   /* already active */
      var sch = enrolScheme(v, c, id);
      if (!sch) { enrolMsg[id] = { ok: false, text: 'No scheme in use to enrol into.' }; redraw(); return true; }
      b.disabled = true;
      Promise.resolve(v.enrol(id, sch, v.today)).then(function () {
        enrolMsg[id] = { ok: true, text: 'Active again ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    if (b.hasAttribute('data-bb-ed')) { actState.typed = {}; actState.edit = b.getAttribute('data-bb-ed'); redraw(); return true; }
    if (b.hasAttribute('data-bb-ed-x')) { actState.typed = {}; actState.edit = ''; redraw(); return true; }
    if (b.hasAttribute('data-bb-ed-go')) {
      id = b.getAttribute('data-bb-ed-go');
      var f = {}, form = b.closest('[data-bb-ed-form]');
      Array.prototype.forEach.call(form.querySelectorAll('[data-bb-ed-f]'), function (el) { f[el.getAttribute('data-bb-ed-f')] = t(el.value); });
      if (!f.name) { enrolMsg[id] = { ok: false, text: 'Add a name.' }; redraw(); return true; }
      if (f.dob && f.dob > v.today) { enrolMsg[id] = { ok: false, text: 'Date of birth is in the future.' }; redraw(); return true; }
      b.disabled = true;
      Promise.resolve(v.editSubject(id, f)).then(function () {
        actState.edit = ''; actState.typed = {}; enrolMsg[id] = { ok: true, text: 'Saved ' + hhmm() }; refresh();
      }, function (err) { enrolMsg[id] = { ok: false, text: (err && err.message) || 'Not saved.' }; refresh(); });
      return true;
    }
    return false;
  }
  function unenrolHtml(v, e) {
    if (!e) return '';
    var esc = v.esc, id = e.subject_id;
    if (state.unenrol !== id) return '<button type="button" class="bb-f" data-bb-unenrol="' + esc(id) + '"' + (canSave(v) ? '' : ' disabled') + '>Un-enrol</button>'
      + (canSave(v) ? '' : ' <span class="bb-pts">' + NOSAVE + '</span>') + msgHtml(id);
    return '<span class="bb-unf"><label class="bb-lab">Reason<input type="text" data-bb-reason="' + esc(id) + '" autocomplete="off" maxlength="200" placeholder="e.g. Rehomed, retired"></label>'
      + '<button type="button" class="bb-f" data-bb-unenrol-go="' + esc(id) + '">Un-enrol</button><button type="button" class="bb-f" data-bb-unenrol-x="1">Cancel</button></span>' + msgHtml(id);
  }
  var NOSAVE = 'Saving is not set up yet.';
  /* ---- Saved dated scores (15 Nov 2026, OV11 for the owner; draft Stage 4 names). Scores are still worked out on load;
     Save score keeps what this page says today, so a later rule or record change never rewrites the past. ---- */
  function scoreFields(r) {
    return { subject_id: r.subject_id, scheme_id: r.scheme_id, period: r.as_of, verdict: verdictOf(r),
      points_earned: String(r.points_earned), points_available: String(r.points_available),
      points_unverified: String(r.points_unverified || 0), unknown_count: String(r.unknown_count || 0),
      lines: r.lines.map(function (l) {
        return { criterion_id: l.criterion_id, label_then: l.label_then, evidence_table: l.evidence_table || '', evidence_record_id: l.evidence_id || '',
          answer_then: l.answer_then || '', points: l.points === '' ? '' : String(l.points), points_max: l.points_max === '' || l.points_max === undefined ? '' : String(l.points_max),
          gate_outcome: l.gate_outcome || '', unknown_reason: l.unknown_reason || '', judged_by: l.judged_by || '' };
      }) };
  }
  function lastSaved(T, r) {
    return (T['BLD-score_assessment.csv'] || []).filter(function (a) { return t(a.subject_id) === r.subject_id && t(a.scheme_id) === r.scheme_id; })
      .sort(function (a, b) { return t(a.calculated_at).localeCompare(t(b.calculated_at)); }).pop() || null;
  }
  function savedHtml(v, r) {
    if (!v.saveScore) return '';
    var esc = v.esc, id = 'score:' + r.subject_id, a = lastSaved(v.T, r), hub = !!(v.canWrite && v.canWrite());
    /* 4 Dec 2026: the save script keeps scores only once TABLE_ON_score_assessment is on. The button waits for the script's
       own answer (v.scoreOn: true, false, null while asking, 'error'), so it is never pressed only to be turned down. */
    var on = typeof v.scoreOn === 'function' ? v.scoreOn() : true, can = hub && on === true;
    var why = !hub ? NOSAVE : on === false ? 'Saving scores is not switched on yet.' : on === null ? 'Checking whether saving scores is on\u2026'
      : on === true ? '' : 'Could not check whether saving scores is on. Try again later.';
    return '<p class="bb-saved"><button type="button" class="bb-f" data-bb-score-save="' + esc(r.subject_id) + '"' + (can ? '' : ' disabled') + '>Save score</button>'
      + '<span class="bb-pts">' + (a ? 'Last saved ' + esc(day(t(a.period))) + ', ' + esc(((r.words && r.words[t(a.verdict)]) || VERDICT[t(a.verdict)] || t(a.verdict))) + ', ' + esc(t(a.points_earned)) + ' of ' + esc(t(a.points_available)) : 'Not saved yet') + '</span>'
      + (can ? '' : ' <span class="bb-pts" data-bb-score-why>' + why + '</span>') + '</p>' + msgHtml(id);
  }
  /* the scheme to enrol into: the one this animal was last in, else the one scheme in force today (newest if several) */
  function enrolScheme(v, c, id) {
    var was = c.ended.filter(function (x) { return x.id === id; })[0];
    if (was && was.scheme_id) return was.scheme_id;
    var on = (v.T['BLD-score_scheme.csv'] || []).filter(function (s) { return /^active$/i.test(t(s.status)) && (!t(s.to_date) || s.to_date >= v.today) && (!t(s.effective_from) || s.effective_from <= v.today); });
    on.sort(function (a, b) { return t(b.effective_from).localeCompare(t(a.effective_from)); });
    return on[0] ? on[0].id : '';
  }
  function enrolBtn(v, c, id) {
    var sch = enrolScheme(v, c, id);
    if (!sch) return '<span class="bb-pts">No scheme in use to enrol into.</span>';
    return '<button type="button" class="bb-f" data-bb-enrol="' + v.esc(id) + '" data-bb-scheme="' + v.esc(sch) + '"' + (canSave(v) ? '' : ' disabled') + '>Enrol</button>'
      + (canSave(v) ? '' : ' <span class="bb-pts">' + NOSAVE + '</span>') + msgHtml(id);
  }
  /** The folded section on a card whose animal is not enrolled: why (if it ended), the pup's DNA chances from its parents, and Enrol. */
  function notInHtml(v, c, id) {
    var T = v.T, esc = v.esc;
    if (!(T['BLD-score_scheme.csv'] || []).length) return '';   /* no scheme rows: Breed Better is not set up, or this reader cannot see it */
    var sub = (T['BLD-subject.csv'] || []).filter(function (x) { return x.id === id; })[0] || hubDog(v, id);
    if (!sub) return '';
    var was = c.ended.filter(function (x) { return x.id === id; })[0];
    var lit = t(sub.birth_litter_id) && (T['BLD-litter.csv'] || []).filter(function (l) { return l.id === t(sub.birth_litter_id); })[0];
    var odds = lit && Dna && Dna.pupOdds ? Dna.pupOdds(T, t(lit.sire_subject_id), t(lit.dam_subject_id)) : [];
    var body = (was ? '<p class="bb-pts">Ended' + (was.to ? ' ' + day(was.to) : '') + (was.reason ? ': ' + esc(was.reason) : '') + '</p>' : '')
      + (odds.length ? '<p class="bb-pts">DNA chances from the parents</p><ul class="bb-odds">' + odds.map(function (o) {
        return '<li><span class="bb-gl">' + esc(o.name) + '</span><span class="bb-pts">' + o.kinds.clear + '% clear, ' + o.kinds.carrier + '% carrier, ' + o.kinds.affected + '% affected or at risk</span></li>';
      }).join('') + '</ul>' : '')
      + '<span class="bb-acts">' + enrolBtn(v, c, id) + '</span>';
    return '<section class="bb-sec bb-out" data-k="bb" aria-label="' + nm() + '"><details class="bb-secf" data-bb-sec="' + esc(id) + '"' + (secOpen(id) || enrolMsg[id] ? ' open' : '') + '>'
      + '<summary class="bb-chip bb-sechd">' + LOGO + '<span class="bb-sect">Not in ' + nm() + '</span><span class="bb-pts">' + (was ? 'Archived' : 'Enrol') + '</span>'
      + ic('M6 9l6 6l6 -6', 16) + '</summary><div class="bb-secbd">' + body + '</div></details></section>';
  }

  /* remembered open sections: { animal id: 1 }, newest last, at most SEC_MAX; a private window simply forgets */
  var SEC_KEY = 'bb-sec-open', SEC_MAX = 200, secMem = null;
  function secStore() {
    if (secMem) return secMem;
    try { secMem = JSON.parse(localStorage.getItem(SEC_KEY) || '{}'); } catch (e) { secMem = {}; }
    if (!secMem || typeof secMem !== 'object' || Array.isArray(secMem)) secMem = {};
    return secMem;
  }
  function secOpen(id) { return typeof localStorage !== 'undefined' && !!secStore()[id]; }
  function secSave(id, open) {
    var m = secStore(); delete m[id]; if (open) m[id] = 1;
    var ks = Object.keys(m); while (ks.length > SEC_MAX) delete m[ks.shift()];
    try { localStorage.setItem(SEC_KEY, JSON.stringify(m)); } catch (e) { /* not kept; the fold still works now */ }
  }

  /* typing or a new sort redraws the rows only, so the search box keeps focus */
  /* the hub loads the photos after each draw */
  function after() { if (last && typeof last.after === 'function') last.after(); }
  /* on a page of its own the photo taps go to the page's adapter (v.photos), whichever page drew last; a redraw follows a save */
  var PHOTOS = {
    esc: function (x) { return last.photos.esc(x); },
    msgHtml: function (x) { var p = last.photos; return p.msgHtml ? p.msgHtml(x) : p.esc(x); },
    addPhoto: function (rec, f, src) { return last.photos.addPhoto(rec, f, src); },
    setMain: function (rec, id) { return last.photos.setMain(rec, id); },
    remove: function (rec, id) { return last.photos.remove(rec, id); },
    redraw: function (rec, text) { GAL_SAID[rec.id] = text; redraw(); }
  }, GAL_SAID = {};
  function redrawRows() {
    var el = document.getElementById('bbList'); if (el && last && memo) { el.innerHTML = rowsHtml(last, memo); after(); }
    var n = document.getElementById('bbShown'); if (n && memo) n.textContent = shownText(memo);
  }
  function redraw() { var el = document.getElementById('bbRoot'); if (el && last) { el.innerHTML = inner(last); after(); focusSoon(); } }

  if (typeof document !== 'undefined') {
    /* remember which sections are open, so a redraw keeps them */
    /* a date box changed: its words beside the label follow ("23 Feb 2023") */
    document.addEventListener('input', function (e) {
      var i = e.target;
      if (!i || !i.matches || !i.matches('#bbRoot input[data-date-shown]')) return;
      var w = i.parentNode && i.parentNode.querySelector('[data-date-words]');
      if (w) w.textContent = DH ? DH.dateText(i.value) : i.value;
    });
    document.addEventListener('toggle', function (e) {
      var d = e.target;
      if (d && d.getAttribute && d.hasAttribute('data-bb-band')) state.open[d.getAttribute('data-bb-band')] = d.open;
      if (d && d.getAttribute && d.hasAttribute('data-bb-sec')) secSave(d.getAttribute('data-bb-sec'), d.open);
    }, true);
    document.addEventListener('input', function (e) {
      if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-bb-search')) { state.q = e.target.value.trim(); redrawRows(); }
      if (addState && e.target && e.target.hasAttribute && e.target.hasAttribute('data-ad-f') && e.target.closest('#bbRoot')) addState.fields[e.target.getAttribute('data-ad-f')] = e.target.value;
      if (e.target && e.target.hasAttribute && (e.target.hasAttribute('data-bb-arch-to') || e.target.hasAttribute('data-bb-arch-why') || e.target.hasAttribute('data-bb-ed-f'))) {
        actState.typed[e.target.hasAttribute('data-bb-arch-to') ? 'to' : e.target.hasAttribute('data-bb-arch-why') ? 'why' : e.target.getAttribute('data-bb-ed-f')] = e.target.value;
      }
      if (e.target && e.target.hasAttribute && (e.target.hasAttribute('data-bb-words-f') || e.target.hasAttribute('data-bb-words-why'))) {
        actState.typed['w:' + (e.target.getAttribute('data-bb-words-f') || 'why')] = e.target.value;
      }
      if (addState && e.target && e.target.hasAttribute && e.target.hasAttribute('data-ad-q') && e.target.closest('#bbRoot')) {
        addState.q = e.target.value; redraw(); var q = document.getElementById('adQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      }
      if (e.target && e.target.form && e.target.form.hasAttribute && e.target.form.hasAttribute('data-bb-sys-form')) liveTotal(e.target);   /* running totals as she types */
    });
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || !el.hasAttribute) return;
      if (el.hasAttribute('data-bb-sort')) { state.sort = el.value; redrawRows(); }
      if (addState && el.hasAttribute('data-ad-f') && el.closest('#bbRoot')) { addState.fields[el.getAttribute('data-ad-f')] = el.value; if (el.getAttribute('data-ad-f') === 'species') redraw(); }
      if (addState && el.hasAttribute('data-ad-photo')) addState.photo = (el.files && el.files[0]) || null;
      if (el.hasAttribute('data-bb-ed-f') || el.hasAttribute('data-bb-arch-to')) actState.typed[el.hasAttribute('data-bb-arch-to') ? 'to' : el.getAttribute('data-bb-ed-f')] = el.value;
      if (el.hasAttribute('data-bb-calc-test')) { state.calc = { code: el.value }; redraw(); }
      if (el.hasAttribute('data-bb-evcheck')) { state.evCheck = el.value; redraw(); }
      if (el.form && el.form.hasAttribute && el.form.hasAttribute('data-bb-sys-form')) liveTotal(el);
      if (el.hasAttribute('data-bb-mv-to') && el.form) {
        var opt = el.options[el.selectedIndex];
        el.form.setAttribute('data-target-kind', (opt && opt.getAttribute('data-kind')) || '');
      }
      if (el.hasAttribute('data-bb-sys-src')) {
        var fmap = {}; try { fmap = JSON.parse(el.getAttribute('data-bb-sys-fmap') || '{}'); } catch (x) { fmap = {}; }
        var flds = fmap[el.value] || [], frm = el.form;
        Array.prototype.forEach.call(frm ? frm.querySelectorAll('select[data-bb-sys-fields]') : [], function (sel) {
          if (/^a\d+f$/.test(sel.name)) return;   /* the "only animals where" fields are the animal's own */
          sel.innerHTML = '<option value="">Choose</option>' + flds.map(function (k) { return '<option value="' + last.esc(k) + '">' + last.esc(plainWord(k)) + '</option>'; }).join('');
        });
      }
    });
    /* capture, so the state is set before the hub's own click handler changes the address and draws the page */
    document.addEventListener('click', function (e) {
      /* View on a certificate: over this page, not in Drive (a phone would leave the hub); the link itself stays as the fallback */
      var vf = e.target && e.target.closest && e.target.closest('a[data-bb-viewfile]');
      if (vf && last && typeof last.viewFile === 'function') {
        e.preventDefault();
        var li = vf.closest('li'), nm = (li && li.textContent || '').replace(/\s*View\s*$/, '').trim() || 'Certificate';
        Promise.resolve(last.viewFile(vf.getAttribute('data-bb-viewfile'), nm, vf.getAttribute('href'))).catch(function () { window.open(vf.getAttribute('href'), '_blank', 'noopener'); });
        return;
      }
      var cb = e.target.closest && e.target.closest('[data-bb-cert-add]');
      if (cb && last && last.certOffer) {
        e.preventDefault(); e.stopPropagation();
        var hostEl = cb.parentNode.querySelector('[data-bb-cert-host]');
        if (hostEl && !hostEl.firstChild) { cb.hidden = true; last.certOffer(hostEl, cb.getAttribute('data-bb-cert-add'), cb.getAttribute('data-bb-cert-id'), function () { memo = null; redraw(); }); }
        return;
      }
      var sb = e.target.closest && e.target.closest('[data-bb-sys-add],[data-bb-sys-amend],[data-bb-sys-end],[data-bb-sys-move],[data-bb-sys-cancel]');
      if (sb && !sb.disabled && last) {
        e.preventDefault(); e.stopPropagation();
        if (sb.hasAttribute('data-bb-sys-cancel')) state.sys = null;
        else {
          var add = sb.hasAttribute('data-bb-sys-add'), ending = sb.hasAttribute('data-bb-sys-end'), moving = sb.hasAttribute('data-bb-sys-move');
          var val = sb.getAttribute(add ? 'data-bb-sys-add' : ending ? 'data-bb-sys-end' : moving ? 'data-bb-sys-move' : 'data-bb-sys-amend'), at = val.indexOf(':');
          state.sys = { what: val.slice(0, at), at: val.slice(at + 1), add: add, end: ending, move: moving };
          if (!add) state.sys.fixId = fixTarget(last, state.sys.what, state.sys.at);
        }
        redraw();
        return;
      }
      var ab = e.target.closest && e.target.closest('[data-bb-add-open],[data-bb-add-close],#bbRoot [data-ad-mode],#bbRoot [data-ad-pick],#bbRoot [data-ad-save],[data-bb-arch],[data-bb-arch-x],[data-bb-arch-go],[data-bb-act],[data-bb-ed],[data-bb-ed-x],[data-bb-ed-go]');
      if (ab && !ab.disabled && last) { e.preventDefault(); e.stopPropagation(); animalClick(ab); return; }
      var wb = e.target.closest && e.target.closest('[data-bb-words-amend],[data-bb-words-x],[data-bb-words-go]');
      if (wb && !wb.disabled && last) { e.preventDefault(); e.stopPropagation(); wordsClick(wb); return; }
      var eb = e.target.closest && e.target.closest('[data-bb-enrol],[data-bb-unenrol],[data-bb-unenrol-go],[data-bb-unenrol-x],[data-bb-auto],[data-bb-score-save]');
      if (eb && !eb.disabled) { e.preventDefault(); e.stopPropagation(); enrolClick(eb); return; }
      var hubGo = e.target.closest && e.target.closest('[data-go]');
      if (hubGo && !hubGo.hasAttribute('data-bb-dog') && !(hubGo.closest && hubGo.closest('#bbRoot'))) state.from = null;   /* left by the hub's own menu */
      var b = e.target.closest && e.target.closest('[data-bb-dog],[data-bb-return],[data-bb-filter],[data-bb-open],[data-bb-back],[data-bb-tab],[data-bb-sex],[data-bb-age],[data-bb-cal],[data-bb-caljump],[data-bb-month],[data-bb-calc],[data-bb-edit],[data-bb-edit-back],[data-bb-many],[data-bb-many-back],[data-bb-sec],[data-bb-day],[data-bb-evkind],[data-bb-step]');
      if (!b) return;
      var viaHub = b.hasAttribute('data-go');
      if (!b.hasAttribute('data-bb-many')) state.many = '';   /* any other button leaves the many-dogs screen */
      /* a dog card's heading: that dog's Score tab, and Back returns to the card (HubNav) */
      if (b.hasAttribute('data-bb-dog')) { cameFrom(b); state.dog = b.getAttribute('data-bb-dog'); state.tab = 'score'; state.edit = ''; return; }
      if (b.hasAttribute('data-bb-return')) {
        e.preventDefault(); e.stopPropagation();
        var hs = history.state;
        if (hs && hs.id === 'breed') history.back(); else if (state.from) location.hash = state.from.hash;
        return;
      }
      if (b.hasAttribute('data-bb-edit')) {
        e.preventDefault();
        e.stopPropagation();
        state.edit = b.getAttribute('data-bb-edit');
        state.editPushed = true;
        try { history.pushState({ bbEdit: 1 }, '', location.href); } catch (err) { state.editPushed = false; }
      } else if (b.hasAttribute('data-bb-edit-back')) {
        e.preventDefault();
        e.stopPropagation();
        var pushed = state.editPushed;
        state.edit = '';
        state.editPushed = false;
        if (pushed) { history.back(); return; }
      } else if (b.hasAttribute('data-bb-many')) {
        e.preventDefault(); e.stopPropagation();
        state.many = b.getAttribute('data-bb-many'); manyMsg = { text: '', bad: false };
      } else if (b.hasAttribute('data-bb-many-back')) {
        e.preventDefault(); e.stopPropagation();
        state.many = ''; manyMsg = { text: '', bad: false };
      } else if (b.hasAttribute('data-bb-sec')) {
        state.dog = b.getAttribute('data-bb-sec'); state.tab = 'score'; state.edit = '';
        var band = b.getAttribute('data-bb-band-go');
        if (band) { state.open[band] = true; state.focus = band; }
      } else if (b.hasAttribute('data-bb-filter')) state.filter = b.getAttribute('data-bb-filter');
      else if (b.hasAttribute('data-bb-open')) { state.dog = b.getAttribute('data-bb-open'); state.tab = 'score'; state.edit = ''; }
      else if (b.hasAttribute('data-bb-back')) { state.tab = 'dogs'; state.edit = ''; }
      else if (b.hasAttribute('data-bb-step')) { state.edit = ''; }
      else if (b.hasAttribute('data-bb-tab')) { state.tab = b.getAttribute('data-bb-tab'); state.edit = ''; }
      else if (b.hasAttribute('data-bb-sex')) state.sex = b.getAttribute('data-bb-sex');
      else if (b.hasAttribute('data-bb-age')) state.age = b.getAttribute('data-bb-age');
      else if (b.hasAttribute('data-bb-cal')) { state.cal = b.getAttribute('data-bb-cal'); state.calDay = ''; }
      else if (b.hasAttribute('data-bb-caljump')) { var cj = 'cal-' + b.getAttribute('data-bb-caljump'); if (state.cal === 'done') state.cal = 'due'; state.calDay = ''; state.open[cj] = true; state.focus = cj; }
      else if (b.hasAttribute('data-bb-day')) { var dd = b.getAttribute('data-bb-day'); state.calDay = dd && state.calDay !== dd ? dd : ''; }
      else if (b.hasAttribute('data-bb-evkind')) state.evKind = b.getAttribute('data-bb-evkind');
      else if (b.hasAttribute('data-bb-calc')) { var cv = b.getAttribute('data-bb-calc').split(':'); state.calc[cv[0]] = Number(cv[1]); }
      else if (b.hasAttribute('data-bb-month')) { state.month = b.getAttribute('data-bb-month'); state.calDay = ''; }
      /* a button that also changes the address: the hub draws the page itself. Came from a dog card: the address changes
         without a new Back step (HubNav.back.replace), so "Back to <dog>" still returns to that card in one step. */
      if (viaHub && state.from && nav() && nav().replace && b.closest && b.closest('#bbRoot') && fromHistory()) {
        e.preventDefault(); e.stopPropagation();
        var go = b.getAttribute('data-go');
        nav().replace('#/' + go);
        open(go.replace(/^breed\/?/, ''));
        redraw(); focusSoon();
        if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
        return;
      }
      if (viaHub) return;
      redraw();
    }, true);
    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (f && f.hasAttribute && f.hasAttribute('data-bb-many-form')) { e.preventDefault(); manySubmit(f); return; }
      if (f && f.hasAttribute && f.hasAttribute('data-bb-sys-form')) { e.preventDefault(); setupSubmit(f); return; }
      if (!f || !f.getAttribute || !f.hasAttribute('data-bb-result')) return;
      e.preventDefault();
      if (f.hasAttribute('data-bb-ftb-field')) { ftbSubmit(f); return; }
      var msg = f.querySelector('[data-bb-edit-msg]'), v = last, ctype = f.getAttribute('data-bb-ctype');
      function say(text, bad) { if (msg) { msg.textContent = text; msg.className = bad ? 'bb-err' : 'bb-pts'; } }
      if (f.hasAttribute('data-bb-own')) {
        if (!v || !v.saveStatus || !(v.canWrite && v.canWrite()) || !(v.statusOn && v.statusOn() === true)) { say('Changing the status is not switched on yet.', true); return; }
        ownSubmit(f, v, say); return;
      }
      if (!ctype || !v || !v.saveCheck || !(v.canWrite && v.canWrite())) {
        say(ctype ? 'Saving needs the save address on this device.' : 'Saving this check from here is not set up yet. Record it where the result is kept.', true);
        return;
      }
      var on = t(f.on && f.on.value), outcome = t(f.outcome && f.outcome.value), note = t(f.note && f.note.value);
      if (!on) { say('Pick the date.', true); return; }
      if (outcome !== 'ok' && !note) { say('Add a note: say briefly what the concern is or why it was not done.', true); return; }
      var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      say('Saving\u2026');
      Promise.resolve(v.saveCheck(checkFields(ctype, f.getAttribute('data-bb-subject'), on, outcome, note, v.today)))
        .then(function () { state.edit = ''; state.editPushed = false; refresh(); },
          function (err) { if (btn) btn.disabled = false; say(plainErr(err) || 'Not saved. Try again.', true); });
    }, true);
    window.addEventListener('popstate', backToCard);
    window.addEventListener('hashchange', backToCard);
    window.addEventListener('popstate', function () {
      if (!state.editPushed) return;
      state.edit = '';
      state.editPushed = false;
    });
  }

  /** The hub's #/breed/<sub> address: a tab (calendar, more ...), a tab and an animal (score.<id>, evidence.<id>,
   *  history.<id>), or just an animal id (its Score tab). Blank goes back to the list. */
  function open(sub) {
    sub = t(sub); state.edit = ''; state.editPushed = false;
    if (!sub) { state.tab = 'dogs'; state.dog = ''; return; }
    var m = /^([a-z]+)(?:\.(.+))?$/.exec(sub), tab = m && KEYTAB[m[1]];
    if (tab) {
      state.tab = tab;
      if (m[2] && DOG_TABS[tab]) { try { state.dog = decodeURIComponent(m[2]); } catch (e) { state.dog = m[2]; } }
    } else { state.tab = 'score'; state.dog = sub; }
  }
  function setTab(k) { state.tab = k; state.edit = ''; if (!DOG_TABS[k]) state.dog = state.dog || ''; }
  /** For tests: the parts of the state a test may set, and a reset. */
  function setState(o) { Object.keys(o || {}).forEach(function (k) { state[k] = o[k]; }); }
  function getState() { return Object.assign({}, state); }

  return {
    scoreFields: scoreFields, withValues: withValues, ruleOn: ruleOn, autoKey: autoKey, autoOn: autoOn, autoNext: autoNext, enrolments: enrolments, endDay: endDay,
    openAdd: function (mode) { addState = mode ? { mode: mode, fields: {} } : null; }, addAdapter: addAdapter,
    FILES: FILES, checkFields: checkFields, londonNoon: londonNoon, plainErr: plainErr, bandColour: bandColour, secResult: secResult, secIcon: secIcon, compute: compute, showFromMonths: showFromMonths, page: page, chip: chip, section: section,
    open: open, setTab: setTab, setState: setState, getState: getState, age: age, months: months, ageGroups: ageGroups, inAge: inAge,
    bandStats: bandStats, bandCount: bandCount, plainRule: plainRule, plainWord: plainWord, sentence: sentence, totalsFor: totalsFor, unfinished: unfinished, setupView: setupView, resolveRows: resolveRows, day: day, lineHtml: lineHtml, wordsFor: wordsFor, pctLine: pctLine, judgementsFor: judgementsFor,
    calItems: calItems, calCounts: calCounts, evidenceItems: evidenceItems, historyRows: historyRows, mustPassFor: mustPassFor, cssText: cssText,
    toProve: toProve, href: href,
    SORTS: SORTS, sortRows: function (rows, k) { return rows.slice().sort(SORT_FN[k] || SORT_FN.verdict); }
  };
}));
