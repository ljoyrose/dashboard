/*!
 * BLDRotaView - People > Rota in the hub. Loads only when the page opens (LAZY.rota), with rota-rules.js.
 *
 * OWNER and rota.managers edit Day and Overnight (Overnight = key holder) as a weekly or fortnightly A/B pattern plus
 * one-day rows, and record holiday and sickness in hours. Holiday requests wait here for approval. Shift labels only,
 * no clock times. People are staff codes (BLD-code_register.csv). Rows are append-only: a change
 * is a new row with corrects_id; the save script checks who may do what (Specs.gs), this page only offers it.
 * Every rule (who is on, A/B weeks, leave, warnings) is cdhub/rota-rules.js, shared with the staff app.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rota-rules.js'));
  else root.BLDRotaView = factory(root.BLDRota);
}(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  var FILES = ['BLD-duty_assignment.csv', 'BLD-leave.csv'];
  var DUTY = FILES[0], LEAVE = FILES[1], REG = 'BLD-code_register.csv', RULES = 'BLD-breeding_rule.csv';
  var SHIFT_WORD = { DAY: 'Day', OVERNIGHT: 'Overnight' };
  var DAY_WORD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var S = { week: '', msg: '' };

  function rows(v, f) { return (v.T && v.T[f]) || []; }
  function short(d) { return DAY_WORD[R.dow(d)] + ' ' + (+d.slice(8, 10)) + ' ' + MONTH[+d.slice(5, 7) - 1]; }

  /** The rota's people: live staff codes (no end date, or one not passed), newest row per code. */
  function people(v) {
    var by = {}, today = v.today;
    rows(v, REG).forEach(function (r) {
      var id = String(r.code_id || '');
      if (!/^sc-/.test(id) || !/^(OWNER|STAFF)$/.test(String(r.role || ''))) return;
      if (r.to_date && r.to_date < today) { if (by[id] && by[id].from === r.from_date) delete by[id]; return; }
      if (!by[id] || String(r.from_date || '') >= by[id].from) by[id] = { id: id, name: String(r.who || id), role: r.role, from: String(r.from_date || '') };
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  /** The managers named in rule row rota.managers (person:<code id>|...). */
  function managers(v) {
    var out = {};
    R.rule(rows(v, RULES), 'rota.managers', v.today).split('|').forEach(function (x) {
      var id = String(x || '').trim().replace(/^person:/, ''); if (id) out[id] = true;
    });
    return out;
  }
  /** The context rota-rules.js works on: person_role-shaped roles built from the codes and the manager list. */
  function ctx(v) {
    var mg = managers(v);
    var roles = people(v).map(function (p) {
      return { person_id: p.id, role_code: p.role === 'OWNER' ? 'OWNER' : (mg[p.id] ? 'MANAGER' : 'STAFF'), started_on: p.from };
    });
    return { rules: rows(v, RULES), duties: rows(v, DUTY), leave: rows(v, LEAVE), roles: roles,
      dogsOn: function () { return v.dogs ? v.dogs() : 0; } };
  }
  function nameOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name; return id; }

  /** What is still to set up before the page can save, in set-up order. Empty when ready. */
  /* the set-up items done in Settings > Rota: shown as links there */
  var GO = { on: 'Turn on Rota and Leave', managers: 'Choose managers', share: 'Share rota' }, LINKED = {};
  LINKED[GO.on] = LINKED[GO.managers] = LINKED[GO.share] = true;
  /** Do staff have a rota read rule? Unknown (true) when the permissions list is not loaded here. */
  function shared(v) {
    var vis = v.T && v.T['BLD-field_visibility.csv'];
    if (!Array.isArray(vis)) return true;
    return vis.some(function (r) { return r.table_name === 'duty_assignment' && r.field_name === '*' && r.audience_id === 'aud-staff' && String(r.visible || '').toLowerCase() === 'yes'; });
  }
  function setupGaps(v) {
    var gaps = [];
    if (v.has && (!v.has(DUTY) || !v.has(LEAVE))) gaps.push(GO.on);
    if (!Object.keys(managers(v)).length) gaps.push(GO.managers);
    else if (!shared(v)) gaps.push(GO.share);
    if (R.rule(rows(v, RULES), 'rota.repeat', v.today) === 'fortnightly' && !R.rule(rows(v, RULES), 'rota.week_a_starts', v.today)) gaps.push('Set which Monday is week A.');
    if (!people(v).length) gaps.push('Give each person a staff code.');
    return gaps;
  }

  function opts(list, sel) {
    return list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === sel ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  }

  /* House colours for the page's own boxes, added once (the shared house rules leave a plain select or input grey). */
  function style() {
    if (typeof document === 'undefined' || document.getElementById('rota-css')) return;
    var st = document.createElement('style'); st.id = 'rota-css';
    st.textContent = '.rota-form form{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:8px 0}'
      + '#main .rota-form label{display:grid;gap:2px;min-width:72px;font-size:var(--fs-small);color:var(--muted)}'
      + '#main .rota-form input,#main .rota-form select{min-height:44px;min-width:72px;background:var(--bg);border:1px solid var(--press);border-radius:var(--radius);padding:0 8px;color:var(--ink)}'
      + '.rota-grid{width:100%;border-collapse:collapse}.rota-grid th,.rota-grid td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}'
      + '.rota-grid tr[aria-current] th{font-weight:700}';
    document.head.appendChild(st);
  }

  function page(v) {
    style();
    var esc = v.esc, c = ctx(v), list = people(v);
    var mon = R.weekStart(S.week || v.today), sun = R.addDays(mon, 6), fortnight = R.rule(c.rules, 'rota.repeat', mon) === 'fortnightly';
    var who = function (id) { return esc(nameOf(list, id)); };
    var gaps = setupGaps(v), h = [];
    h.push('<section class="card" data-rota style="margin-top:16px"><h2 class="hx5">Rota</h2>');
    if (gaps.length) h.push('<div class="card acc4" role="status" data-rota-setup><p style="margin:0 0 6px">To do:</p><ol style="margin:0">'
      + gaps.map(function (g) { return '<li>' + (LINKED[g] ? '<a href="#/admin?open=rota" data-rota-go>' + esc(g) + '</a>' : esc(g)) + '</li>'; }).join('') + '</ol></div>');
    h.push('<p class="rota-week" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
      + '<button type="button" class="btn" data-rota-week="-7" aria-label="Previous week">\u2039</button>'
      + '<strong>' + esc(short(mon)) + ' \u2013 ' + esc(short(sun)) + '</strong>'
      + (fortnight ? '<span class="mut">Week ' + R.weekLetter(mon, c.rules) + '</span>' : '')
      + '<button type="button" class="btn" data-rota-week="7" aria-label="Next week">\u203a</button>'
      + (S.week ? '<button type="button" class="btn" data-rota-week="0">This week</button>' : '') + '</p>');

    var warn = R.warnings(mon, c, 7).filter(function (w) { return w.kind !== 'requests' && w.date >= v.today; });
    // one line per day (at most 7), not a list: the house folds a long list on a narrow screen behind "+N more", and these must stay in view
    var byDay = {}, days = [];
    warn.forEach(function (w) {
      var t = w.kind === 'no_key_holder' ? 'No overnight key holder' : w.kind === 'day_short' ? 'Day: ' + w.have + ' of ' + w.need + ' on'
        : 'Day: ' + w.dogs + ' ' + (v.many ? v.many() : 'animals') + ', needs ' + w.need + ' on';
      if (!byDay[w.date]) { byDay[w.date] = []; days.push(w.date); }
      byDay[w.date].push(esc(t) + (w.cause === 'leave' ? ' (' + (w.away || 1) + ' away)' : ''));
    });
    if (days.length) h.push('<div class="rota-warn" data-rota-warn role="note">' + days.map(function (d) {
      return '<p style="margin:0 0 4px">' + esc(short(d)) + ': ' + byDay[d].join('; ') + '</p>';
    }).join('') + '</div>');

    h.push('<table class="rota-grid"><thead><tr><th scope="col">Day</th><th scope="col">Day</th><th scope="col">Overnight</th></tr></thead><tbody>');
    for (var i = 0; i < 7; i++) {
      var d = R.addDays(mon, i), day = R.onShift(d, 'DAY', c), night = R.onShift(d, 'OVERNIGHT', c);
      var cell = function (on) {
        return on.people.map(who).join(', ') + (on.away.length ? (on.people.length ? ' \u00b7 ' : '') + '<span class="mut">' + on.away.map(function (a) { return who(a.person_id) + (a.leave_type === 'sick' ? ' sick' : ' away'); }).join(', ') + '</span>' : '')
          || '<span class="mut">no one</span>';
      };
      h.push('<tr' + (d === v.today ? ' aria-current="date"' : '') + '><th scope="row">' + esc(short(d)) + '</th><td>' + cell(day) + '</td><td>' + cell(night) + '</td></tr>');
    }
    h.push('</tbody></table>');

    var inWeek = R.current(c.leave).filter(function (l) { return l.status !== 'declined' && l.from_date <= sun && (l.to_date || l.from_date) >= mon; });
    var waiting = R.current(c.leave).filter(function (l) { return l.leave_type === 'holiday' && l.status === 'requested'; });
    if (inWeek.length || waiting.length) {
      h.push('<h3 class="hx5">Away</h3><ul class="rota-away" data-rota-away>');
      waiting.concat(inWeek.filter(function (l) { return l.status !== 'requested'; })).forEach(function (l) {
        var span = esc(short(l.from_date)) + (l.to_date && l.to_date !== l.from_date ? ' \u2013 ' + esc(short(l.to_date)) : '');
        var used = R.holiday(l.person_id, l.from_date, c.leave, c.rules);
        h.push('<li><strong>' + (l.leave_type === 'sick' ? 'Sick' : l.status === 'requested' ? 'Asked' : 'Holiday') + '</strong> \u00b7 ' + who(l.person_id) + ' \u00b7 ' + span
          + ' \u00b7 ' + esc(String(l.hours)) + ' h'
          + (l.leave_type === 'holiday' && used.allowance !== '' ? ' <span class="mut">(' + esc(String(used.left)) + ' h left this leave year)</span>' : '')
          + (l.status === 'requested' ? ' <button type="button" class="btn" data-rota-answer="approved" data-id="' + esc(l.id) + '">Approve</button>'
            + ' <button type="button" class="btn" data-rota-answer="declined" data-id="' + esc(l.id) + '">Decline</button>' : '') + '</li>');
      });
      h.push('</ul>');
    }

    // no one to choose yet (no staff codes): no forms, so no empty Person box; the set-up list says what to do
    if (!list.length) h.push('<p class="mut" data-rota-nopeople>Forms appear once staff have codes.</p>');
    else {
      var people_ = opts([['', 'Choose']].concat(list.map(function (p) { return [esc(p.id), esc(p.name)]; })), '');
      var shift = opts([['DAY', 'Day'], ['OVERNIGHT', 'Overnight']], 'DAY');
      h.push('<details class="rota-form"><summary>Pattern</summary><form data-rota-form="pattern">'
        + '<label>Person <select name="person_id" required>' + people_ + '</select></label> '
        + '<label>Shift <select name="shift_code">' + shift + '</select></label> '
        + '<label>Weekday <select name="dow">' + opts([1, 2, 3, 4, 5, 6, 7].map(function (n) { return [String(n), DAY_WORD[n]]; }), '1') + '</select></label> '
        + (fortnight ? '<label>Week <select name="repeat_week">' + opts([['', 'Every week'], ['A', 'Week A'], ['B', 'Week B']], '') + '</select></label> ' : '')
        + '<button class="btn" type="submit">Add</button></form>');
      var pattern = R.current(c.duties).filter(function (r) { return !r.on_date && r.status !== 'off'; })
        .sort(function (a, b) { return (+a.dow - +b.dow) || String(a.shift_code).localeCompare(b.shift_code); });
      if (pattern.length) h.push('<ul class="rota-pattern">' + pattern.map(function (r) {
        return '<li>' + DAY_WORD[+r.dow] + ' \u00b7 ' + SHIFT_WORD[r.shift_code] + (r.repeat_week ? ' \u00b7 week ' + esc(r.repeat_week) : '') + ' \u00b7 ' + who(r.person_id)
          + ' <button type="button" class="btn" data-rota-drop="' + esc(r.id) + '" aria-label="Remove ' + who(r.person_id) + ' ' + DAY_WORD[+r.dow] + ' ' + SHIFT_WORD[r.shift_code] + '">Remove</button></li>';
      }).join('') + '</ul>');
      h.push('</details>');
      h.push('<details class="rota-form"><summary>One day</summary><form data-rota-form="day">'
        + '<label>Date <input type="date" name="on_date" required value="' + esc(v.today) + '"></label> '
        + '<label>Person <select name="person_id" required>' + people_ + '</select></label> '
        + '<label>Shift <select name="shift_code">' + shift + '</select></label> '
        + '<label>Type <select name="status">' + opts([['on', 'on'], ['off', 'off']], 'on') + '</select></label> '
        + '<button class="btn" type="submit">Save</button></form></details>');
      h.push('<details class="rota-form"><summary>Leave</summary><form data-rota-form="leave">'
        + '<label>Person <select name="person_id" required>' + people_ + '</select></label> '
        + '<label>Kind <select name="leave_type">' + opts([['holiday', 'Holiday'], ['sick', 'Sick']], 'holiday') + '</select></label> '
        + '<label>From <input type="date" name="from_date" required></label> '
        + '<label>To <input type="date" name="to_date"></label> '
        + '<label>Hours <input type="number" name="hours" min="0.25" step="0.25" required inputmode="decimal"></label> '
        + '<label>Note <input type="text" name="note" maxlength="200"></label> '
        + '<button class="btn" type="submit">Save</button></form></details>');
    }
    h.push('<p class="msg" data-rota-msg role="status">' + (S.msg ? esc(S.msg) : '') + '</p></section>');
    return h.join('');
  }

  /** The fields to save for a form, or a plain message saying what is missing. */
  function formFields(kind, form, v) {
    var g = function (n) { var el = form.elements[n]; return el ? String(el.value || '').trim() : ''; };
    if (!g('person_id')) return 'Choose a person.';
    if (kind === 'pattern') return { shift_code: g('shift_code'), person_id: g('person_id'), dow: g('dow'), repeat_week: g('repeat_week'), status: 'on' };
    if (kind === 'day') return g('on_date') ? { shift_code: g('shift_code'), person_id: g('person_id'), on_date: g('on_date'), status: g('status') || 'on' } : 'Choose a date.';
    var from = g('from_date'), to = g('to_date') || from, hours = g('hours');
    if (!from) return 'Choose the first day.';
    if (to < from) return 'The last day cannot be before the first.';
    if (!(parseFloat(hours) > 0)) return 'Give the hours.';
    return { person_id: g('person_id'), leave_type: g('leave_type'), from_date: from, to_date: to, hours: hours, note: g('note'), status: 'approved' };
  }

  /** Save rows one after another (a booking across 31 March is two rows), keep each in the page copy, then redraw. */
  function saveAll(v, file, table, list) {
    S.msg = 'Saving';
    return list.reduce(function (p, f) {
      return p.then(function () {
        return v.save(table, f).then(function (res) {
          var row = {}; for (var k in f) if (Object.prototype.hasOwnProperty.call(f, k)) row[k] = f[k];
          row.id = res && res.id ? res.id : 'new-' + Date.now();
          if (table === 'leave' && f.status !== 'requested') row.approved_at = v.today;
          (v.T[file] = v.T[file] || []).push(row);
        });
      });
    }, Promise.resolve()).then(function () { S.msg = 'Saved'; v.redraw(); }, function (e) { S.msg = 'Not saved: ' + (e && e.message || 'error'); v.redraw(); });
  }

  function bind(main, vfn) {
    main.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-rota-week],[data-rota-answer],[data-rota-drop]');
      if (!t) return;
      var v = vfn(), c = ctx(v);
      if (t.hasAttribute('data-rota-week')) {
        var step = +t.getAttribute('data-rota-week');
        S.week = step ? R.addDays(R.weekStart(S.week || v.today), step) : ''; S.msg = ''; v.redraw(); return;
      }
      var id = t.getAttribute('data-id') || t.getAttribute('data-rota-drop');
      if (t.hasAttribute('data-rota-answer')) {
        var l = R.current(c.leave).filter(function (x) { return x.id === id; })[0]; if (!l) return;
        saveAll(v, LEAVE, 'leave', [{ person_id: l.person_id, leave_type: l.leave_type, from_date: l.from_date, to_date: l.to_date || l.from_date, hours: l.hours,
          note: l.note || '', status: t.getAttribute('data-rota-answer'), corrects_id: l.id }]);
        return;
      }
      var r = R.current(c.duties).filter(function (x) { return x.id === id; })[0]; if (!r) return;
      saveAll(v, DUTY, 'duty_assignment', [{ shift_code: r.shift_code, person_id: r.person_id, dow: r.dow, repeat_week: r.repeat_week || '', status: 'off', corrects_id: r.id }]);
    });
    main.addEventListener('submit', function (e) {
      var form = e.target.closest && e.target.closest('form[data-rota-form]');
      if (!form) return;
      e.preventDefault();
      var v = vfn(), kind = form.getAttribute('data-rota-form'), f = formFields(kind, form, v);
      if (typeof f === 'string') { S.msg = f; var m = main.querySelector('[data-rota-msg]'); if (m) m.textContent = f; return; }
      if (kind !== 'leave') { saveAll(v, DUTY, 'duty_assignment', [f]); return; }
      var parts = R.splitByYear(f.from_date, f.to_date, f.hours, ctx(v).rules);
      var offs = f.leave_type === 'sick' ? sickOffRows(f.person_id, f.from_date, f.to_date, ctx(v)) : [];
      saveAll(v, LEAVE, 'leave', parts.map(function (p) {
        return { person_id: f.person_id, leave_type: f.leave_type, from_date: p.from_date, to_date: p.to_date, hours: String(p.hours), note: f.note, status: f.status };
      })).then(function () { if (offs.length && S.msg === 'Saved') saveAll(v, DUTY, 'duty_assignment', offs); });
    });
  }

  /** One-day off rows for each shift the person is planned on from..to (at most 62 days): staff devices read
      duty_assignment but not sick rows, so a sick day shows there as Off with no reason. */
  function sickOffRows(personId, from, to, c) {
    var out = [], d = from, end = to || from, n = 0;
    while (d <= end && n++ < 62) {
      R.SHIFTS.forEach(function (s) {
        if (R.onShift(d, s, c).planned.indexOf(personId) >= 0) out.push({ shift_code: s, person_id: personId, on_date: d, status: 'off' });
      });
      d = R.addDays(d, 1);
    }
    return out;
  }

  return { FILES: FILES, page: page, bind: bind, people: people, managers: managers, setupGaps: setupGaps, formFields: formFields, sickOffRows: sickOffRows, _state: S };
}));
