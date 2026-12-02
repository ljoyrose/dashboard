/*!
 * BLDHealthCheck - one dog's health check, worked out from rows (3 Dec 2026; per-dog health check PR 1). No screen, no saving.
 *   points(fieldRows, day)      the points to look at: the 12 defaults, changed by the owner's check_field rows for
 *                               health_check_all in force on the day (label, sort; active false hides one; a new field_key adds one)
 *   buildSave(o)                {action: 'add_site', fields} for health_check_all, the same save as the one-tap round, for one dog:
 *                               all fine is that dog covered (outcome ok); anything not normal is a dog concern exception
 *                               "<dog>:concern:Not normal: <labels>. <note>", which the register and the dog card both read as
 *                               needs action (BLDCheckRules.exceptions, BLDJobCal.dogIndex)
 *   summary(row, dogId, opts)   "12 of 12 normal" / "2 not normal: Ears, Behaviour" / "Not here" for one dog on a check_log row
 * Works in a browser (window.BLDHealthCheck) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDHealthCheck = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TYPE_KEY = 'health_check_all';
  /* PLACEHOLDER wording, from the mockup, until the SOP 12-point health check text is confirmed. The owner can change any
     label, its order, or switch one off with a check_field row (type_key health_check_all, field_key as below). */
  var DEFAULTS = [
    { key: 'appetite', label: 'Appetite', hint: 'Ate normally, normal thirst' },
    { key: 'mobility', label: 'Mobility', hint: 'Walks and rises without stiffness or limp' },
    { key: 'skin', label: 'Skin', hint: 'Coat and skin clean, no lumps, sores or parasites' },
    { key: 'eyes', label: 'Eyes', hint: 'Bright, clear, no discharge' },
    { key: 'ears', label: 'Ears', hint: 'Clean, no smell, no head shaking' },
    { key: 'nose', label: 'Nose', hint: 'Clean, no discharge' },
    { key: 'mouth', label: 'Mouth', hint: 'Gums pink, teeth clean, no bad breath' },
    { key: 'breathing', label: 'Breathing', hint: 'Quiet and even, no cough' },
    { key: 'poo', label: 'Poo', hint: 'Formed, normal colour' },
    { key: 'urine', label: 'Urine', hint: 'Normal amount and colour' },
    { key: 'behaviour', label: 'Behaviour', hint: 'Normal for this dog, alert' },
    { key: 'vocal', label: 'Vocal', hint: 'No unusual whining or barking' }
  ];
  var NOT_NORMAL = 'Not normal: ';

  function str(v) { return String(v == null ? '' : v).trim(); }
  function day10(v) { return str(v).slice(0, 10); }
  /** Words safe inside one exception: no | (it splits exceptions), no line breaks. */
  function clean(v) { return str(v).replace(/\|/g, '/').replace(/\s+/g, ' ').trim(); }

  /**
   * The points on the day. fieldRows: BLD-check_field rows. For each field_key of health_check_all the latest row whose
   * effective_from has started is the one in force; active false hides the point; label and sort override; a key not in
   * the defaults is a new point. Defaults keep their order (sort 1..12) unless a row gives a sort.
   */
  function points(fieldRows, day) {
    var d = day10(day) || '9999-12-31', latest = {};
    (fieldRows || []).forEach(function (r) {
      if (!r || str(r.type_key) !== TYPE_KEY || !str(r.field_key)) return;
      var from = day10(r.effective_from);
      if (from && from > d) return;
      var k = str(r.field_key), cur = latest[k];
      if (!cur || from >= day10(cur.effective_from)) latest[k] = r;
    });
    var out = DEFAULTS.map(function (p, i) { return { key: p.key, label: p.label, hint: p.hint, sort: i + 1 }; }), byKey = {};
    out.forEach(function (p) { byKey[p.key] = p; });
    Object.keys(latest).forEach(function (k) {
      var r = latest[k], p = byKey[k];
      if (!p) { p = byKey[k] = { key: k, label: str(r.label) || k, hint: '', sort: 100 }; out.push(p); }
      if (str(r.label)) p.label = str(r.label);
      if (/^\d+$/.test(str(r.sort))) { p.sort = +str(r.sort); p.own = true; }   // the owner's own place comes before a default with the same number
      if (str(r.active).toLowerCase() === 'false') p.off = true;
    });
    return out.filter(function (p) { return !p.off; })
      .sort(function (a, b) { return a.sort - b.sort || (b.own ? 1 : 0) - (a.own ? 1 : 0) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0); })
      .map(function (p) { return { key: p.key, label: p.label, hint: p.hint }; });
  }

  /**
   * The save for one dog. o: {dogId, checkTypeId, notNormal: [point keys], note, points (from points(); defaults when left
   * out), today, who}. today and who are not sent: the save script stamps the time and who saved.
   * Returns {action, fields, labels} or {error}. All fine: the dog is covered by its own health_check_all row (outcome ok).
   * Not normal: the dog is a concern exception with the labels and the note, so the row needs action. A note is needed then.
   */
  function buildSave(o) {
    o = o || {};
    var dog = str(o.dogId), type = str(o.checkTypeId);
    if (!dog) return { error: 'No dog.' };
    if (!type) return { error: 'The health check is not set up.' };
    var list = o.points || points([], o.today), label = {};
    list.forEach(function (p) { label[p.key] = p.label; });
    var keys = (o.notNormal || []).map(str).filter(Boolean), seen = {}, labels = [];
    keys.forEach(function (k) { if (!seen[k]) { seen[k] = 1; labels.push(clean(label[k] || k)); } });
    var fields = { check_type_id: type, outcome: 'ok', how_recorded: 'tapped', dog_ids: dog };
    if (!labels.length) return { action: 'add_site', fields: fields, labels: [] };
    var note = clean(o.note);
    if (!note) return { error: 'Say what is not normal and what was done.' };
    fields.exceptions = dog + ':concern:' + NOT_NORMAL + labels.join(', ') + '. ' + note;
    return { action: 'add_site', fields: fields, labels: labels };
  }

  /** This dog's exception on a row, if any: {kind, text}. */
  function exceptionOf(row, dogId) {
    var found = null;
    str(row && row.exceptions).split('|').forEach(function (p) {
      var b = String(p).split(':');
      if (!found && str(b[0]) === dogId) found = { kind: str(b[1]), text: b.slice(2).join(':').trim() };
    });
    return found;
  }
  /**
   * One line for one dog on a check_log row: "12 of 12 normal" when the dog was covered (or is the row's own dog, outcome ok),
   * "N not normal: A, B" from a concern exception this screen wrote ("Concern: <words>" for one written another way),
   * "Not here" for a not here exception, '' when the row is not about this dog. opts.count: the number of points (12).
   */
  function summary(row, dogId, opts) {
    var dog = str(dogId), n = (opts && opts.count) || DEFAULTS.length;
    if (!row || !dog) return '';
    var ex = exceptionOf(row, dog);
    if (ex) {
      if (ex.kind === 'not_here') return 'Not here';
      if (ex.kind !== 'concern') return ex.text ? 'Note: ' + ex.text : '';
      if (ex.text.indexOf(NOT_NORMAL) === 0) {
        var rest = ex.text.slice(NOT_NORMAL.length), stop = rest.indexOf('. '), names = (stop < 0 ? rest : rest.slice(0, stop)).replace(/\.$/, '');
        var list = names.split(',').map(str).filter(Boolean);
        return list.length + ' not normal: ' + list.join(', ');
      }
      return 'Concern: ' + ex.text;
    }
    var covered = str(row.covered_ids).split('|').map(str).indexOf(dog) >= 0 || str(row.subject_id) === dog;
    if (!covered) return '';
    if (str(row.outcome) === 'concern') return 'Concern' + (str(row.note) ? ': ' + str(row.note) : '');
    return n + ' of ' + n + ' normal';
  }

  return { TYPE_KEY: TYPE_KEY, DEFAULTS: DEFAULTS, points: points, buildSave: buildSave, summary: summary, exceptionOf: exceptionOf };
}));
