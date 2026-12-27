/*!
 * ROTA SETTINGS (Settings -> Rota), owner only. Loaded when its card opens (admin.js).
 *   Switches: Rota (duty_assignment) and Leave (leave) on or off, Set up when their lists are missing (save script rota_switch).
 *   Managers: a tick list of staff from the code list; Save writes one rule row rota.managers = person:<id>|... (table save).
 *   Year start: leave.year_start as MM-DD (table save).
 *   Allowance: one leave.allowance_hours.person.<id> rule row per person, in hours (table save).
 *   Share rota: the read rules staff and managers need (save script rota_share).
 * A save script without rota_switch / rota_share shows "Not available yet." for those parts; the rule rows still save.
 */
var BLDRotaSettings = (function () {
  'use strict';
  var RULES = 'BLD-breeding_rule.csv', REG = 'BLD-code_register.csv';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var S = { sw: null, swErr: '', loading: false, msg: {}, busy: false };

  function rows(v, f) { return (v.T && v.T[f]) || []; }
  /** The value of a rule row in force on day: the latest effective_from not after day, not ended. */
  function rule(v, key) {
    var best = null, day = v.today;
    rows(v, RULES).forEach(function (r) {
      if (String(r.rule_key || '') !== key) return;
      var from = String(r.effective_from || ''), to = String(r.to_date || '');
      if (!from || from > day || (to && to < day)) return;
      if (!best || from >= String(best.effective_from)) best = r;
    });
    return best ? String(best.value || '').trim() : '';
  }
  /** Staff with a code in force today, by name: [{id, name}]. */
  function people(v) {
    var by = {}, day = v.today;
    rows(v, REG).forEach(function (r) {
      var id = String(r.code_id || '');
      if (!/^sc-/.test(id) || !/^(OWNER|STAFF)$/.test(String(r.role || ''))) return;
      if ((r.from_date && r.from_date > day) || (r.to_date && r.to_date < day)) return;
      if (!by[id] || String(r.from_date || '') >= by[id].from) by[id] = { id: id, name: String(r.who || id), from: String(r.from_date || '') };
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  function managerIds(v) {
    var out = {};
    rule(v, 'rota.managers').split('|').forEach(function (x) { var id = String(x || '').trim().replace(/^person:/, ''); if (id) out[id] = true; });
    return out;
  }
  function msg(key) { return '<span class="mut" role="status" data-rs-msg="' + key + '">' + (S.msg[key] ? S.msg[key] : '') + '</span>'; }

  function loadSwitches(v) {
    if (S.loading || typeof v.send !== 'function') return;
    S.loading = true;
    v.send({ action: 'rota_switch', fields: { op: 'list' } }).then(function (j) {
      S.loading = false;
      if (j && j.ok && j.result && j.result.switches) { S.sw = j.result.switches; S.swErr = ''; }
      else { S.sw = []; S.swErr = 'na'; }
      v.rerender();
    }, function () { S.loading = false; S.sw = []; S.swErr = 'na'; v.rerender(); });
  }

  function switchesHtml(v) {
    if (S.sw === null) { loadSwitches(v); return '<p class="mut">Loading\u2026</p>'; }
    if (S.swErr) return '<p class="mut" data-rs-na>Not available yet.</p>';
    var label = { duty_assignment: 'Rota', leave: 'Leave' };
    return '<ul class="rs-sw">' + S.sw.map(function (s) {
      var btn = s.ready
        ? '<button type="button" class="btn" role="switch" aria-checked="' + (s.on ? 'true' : 'false') + '" data-rs-switch="' + v.esc(s.key) + '">' + (s.on ? 'On' : 'Off') + '</button>'
        : '<button type="button" class="btn" data-rs-setup="' + v.esc(s.key) + '">Set up</button>';
      return '<li><span>' + label[s.key] + '</span> ' + btn + ' ' + msg('sw-' + s.key) + '</li>';
    }).join('') + '</ul>';
  }

  function managersHtml(v) {
    var list = people(v), mgr = managerIds(v);
    if (!list.length) return '<h4>Managers</h4><p class="mut">Forms appear once staff have codes.</p>';
    return '<h4>Managers</h4><div data-rs-managers>' + list.map(function (p) {
      return '<label class="rs-tick"><input type="checkbox" value="' + v.esc(p.id) + '"' + (mgr[p.id] ? ' checked' : '') + '> ' + v.esc(p.name) + '</label>';
    }).join('') + '</div><p><button type="button" class="btn" data-rs-save="managers">Save</button> ' + msg('managers') + '</p>';
  }

  function yearHtml(v) {
    var cur = /^(\d{2})-(\d{2})$/.exec(rule(v, 'leave.year_start') || '04-01') || [null, '04', '01'];
    var day = '', mon = '';
    for (var d = 1; d <= 31; d++) { var dd = (d < 10 ? '0' : '') + d; day += '<option value="' + dd + '"' + (dd === cur[2] ? ' selected' : '') + '>' + d + '</option>'; }
    MONTHS.forEach(function (m, i) { var mm = (i < 9 ? '0' : '') + (i + 1); mon += '<option value="' + mm + '"' + (mm === cur[1] ? ' selected' : '') + '>' + m + '</option>'; });
    return '<h4>Year start</h4><p data-rs-year><select data-rs-day aria-label="Day">' + day + '</select> <select data-rs-month aria-label="Month">' + mon + '</select> '
      + '<button type="button" class="btn" data-rs-save="year">Save</button> ' + msg('year') + '</p>';
  }

  function hoursHtml(v) {
    var list = people(v);
    if (!list.length) return '';
    return '<h4>Allowance</h4><div data-rs-hours>' + list.map(function (p) {
      var h = rule(v, 'leave.allowance_hours.person.' + p.id);
      return '<label class="rs-hours">' + v.esc(p.name) + ' <input class="inp" type="number" min="0" step="0.25" inputmode="decimal" data-rs-person="' + v.esc(p.id) + '" value="' + v.esc(h) + '"></label>';
    }).join('') + '</div><p><button type="button" class="btn" data-rs-save="hours">Save</button> ' + msg('hours') + '</p>';
  }

  function shareHtml(v) {
    if (S.swErr) return '';
    return '<p><button type="button" class="btn" data-rs-share>Share rota</button> ' + msg('share') + '</p>';
  }

  function body(v) {
    return '<div class="rs" data-rota-settings>' + switchesHtml(v) + managersHtml(v) + yearHtml(v) + hoursHtml(v) + shareHtml(v) + '</div>';
  }

  function say(v, key, text) { S.msg[key] = text; var el = document.querySelector('[data-rs-msg="' + key + '"]'); if (el) el.textContent = text; }
  function fail(v, j) { return 'Not saved: ' + (j && (j.message || (typeof v.msg === 'function' ? v.msg(j) : '')) || 'try again.'); }
  /** Saves rule rows one after another; resolves to the first failure, or null. */
  function saveRules(v, list) {
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(null);
      var r = list[i++];
      return v.save('breeding_rule', { rule_key: r[0], value: r[1], effective_from: v.today }).then(function (j) { return j && j.ok ? next() : j || {}; });
    }
    return next();
  }

  function onClick(e, v) {
    var t = e.target.closest && e.target.closest('[data-rs-switch],[data-rs-setup],[data-rs-save],[data-rs-share]');
    if (!t || S.busy) return;
    var d = t.dataset;
    if (d.rsSwitch || d.rsSetup) {
      var key = d.rsSwitch || d.rsSetup, cur = (S.sw || []).filter(function (s) { return s.key === key; })[0];
      var fields = d.rsSwitch ? { op: 'set', key: key, on: !(cur && cur.on) } : { op: 'setup', key: key };
      S.busy = true; t.disabled = true;
      v.send({ action: 'rota_switch', fields: fields }).then(function (j) {
        S.busy = false;
        if (j && j.ok && j.result) {
          S.sw = j.result.switches || S.sw;
          S.msg['sw-' + key] = d.rsSwitch ? (j.result.on ? 'On.' : 'Off.') : (j.result.message || '');
        } else S.msg['sw-' + key] = fail(v, j);
        v.rerender();
      }, function () { S.busy = false; t.disabled = false; say(v, 'sw-' + key, fail(v, null)); });
      return;
    }
    if (d.rsShare !== undefined) {
      S.busy = true; t.disabled = true;
      v.send({ action: 'rota_share', fields: {} }).then(function (j) {
        S.busy = false; t.disabled = false;
        say(v, 'share', j && j.ok && j.result ? j.result.message : fail(v, j));
      }, function () { S.busy = false; t.disabled = false; say(v, 'share', fail(v, null)); });
      return;
    }
    var list = [];
    if (d.rsSave === 'managers') {
      var ids = Array.prototype.map.call(document.querySelectorAll('[data-rs-managers] input:checked'), function (x) { return x.value; }).sort();
      if (!ids.length) return;
      list.push(['rota.managers', ids.map(function (id) { return 'person:' + id; }).join('|')]);
    } else if (d.rsSave === 'year') {
      var dd = document.querySelector('[data-rs-day]'), mm = document.querySelector('[data-rs-month]');
      list.push(['leave.year_start', (mm && mm.value) + '-' + (dd && dd.value)]);
    } else if (d.rsSave === 'hours') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-rs-person]'), function (x) {
        var val = String(x.value || '').trim(), key = 'leave.allowance_hours.person.' + x.getAttribute('data-rs-person');
        if (val !== '' && isFinite(+val) && +val >= 0 && val !== rule(v, key)) list.push([key, String(+val)]);
      });
      if (!list.length) { say(v, 'hours', 'Saved.'); return; }
    }
    S.busy = true; t.disabled = true;
    saveRules(v, list).then(function (bad) {
      S.busy = false; t.disabled = false;
      say(v, d.rsSave, bad ? fail(v, bad) : 'Saved.');
    }, function () { S.busy = false; t.disabled = false; say(v, d.rsSave, fail(v, null)); });
  }

  var bound = false;
  function bind(v) {
    BLDRotaSettings._v = v;
    if (bound || typeof document === 'undefined') return;
    bound = true;
    document.addEventListener('click', function (e) { if (BLDRotaSettings._v) onClick(e, BLDRotaSettings._v); });
  }
  function sub(v) { var n = Object.keys(managerIds(v)).length; return n ? n + (n === 1 ? ' manager' : ' managers') : 'Set up'; }

  return { body: body, bind: bind, sub: sub, people: people, managerIds: managerIds, rule: rule, saveRules: saveRules, _state: S };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = BLDRotaSettings;
