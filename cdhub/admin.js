/*!
 * ADMIN (More -> Admin), owner-only. the owner, 12 Nov 2026: one visual place for every admin job.
 * Shown only to someone whose Google sign-in can read BLD-field_visibility.csv (staff and visitors use the staff
 * page with codes and never sign in here). Everything is READ from live rows and never sees a code; only Visits
 * (visits.js, loaded when its card opens) saves, through the save script with the owner's code: codes are made and stopped in the Apps Script editor or on the save script's owner page.
 * No rule, limit or list of people lives here: who-sees-what comes from BLD-field_visibility + BLD-audience rows,
 * roles from BLD-role, links from BLD-inspect_link, rules from BLD-breeding_rule, record periods from
 * BLD-retention_setting. The future list (admin-future.json) is a list of jobs to build, not rules.
 */
var AdminView = (function () {
  'use strict';
  /* species words from the hub page (spW, spMany in index.html); neutral words without them */
  function sp() { var o = (typeof spW === 'function' ? spW('common_name', 'animal') : 'animal').toLowerCase(), m = typeof spMany === 'function' ? spMany() : 'Animals';
    return { one: o, a: (/^[aeiou]/.test(o) ? 'an ' : 'a ') + o, many: m.toLowerCase(), Many: m }; }
  var FILES = ['BLD-field_visibility.csv', 'BLD-audience.csv', 'BLD-inspect_link.csv', 'BLD-retention_setting.csv', 'BLD-code_register.csv', 'BLD-grant_type.csv', 'BLD-qr_tag.csv', 'BLD-delegation.csv', 'BLD-person_role.csv', 'BLD-grant_right.csv', 'BLD-check_type.csv', 'BLD-check_setting.csv'];
  var CK = { busy: {}, said: {} };   // per setting: a save running, and its last line (both survive a redraw)
  var S = { open: '', aud: '', cell: '', futureAll: false, future: null, futureErr: '', qr: false };
  var I = {   // Tabler outline paths, ours
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2',
    save: 'M7 18a4.6 4.4 0 0 1 0-9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1M9 15l3 3l3-3M12 12v6',
    staff: 'M9 8m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-1a6 6 0 0 1 12 0v1M19 8v6M16 11h6',
    visitor: 'M12 8m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M6 21v-1a6 6 0 0 1 12 0v1',
    inspect: 'M11 11m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M20 20l-4.5-4.5',
    lost: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2M3 3l18 18',
    print: 'M17 17h2a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h2M17 9V5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v4M7 13h10v8H7z',
    rules: 'M4 6h16M4 12h10M4 18h6',
    records: 'M3 4h18v4H3zM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4',
    health: 'M3 12h4l3-8l4 16l3-8h4',
    eye: 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0M21 12c-2.4 4-5.4 6-9 6s-6.6-2-9-6c2.4-4 5.4-6 9-6s6.6 2 9 6',
    dash: 'M5 12h14',
    shield: 'M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3',
    future: 'M12 7v5l3 3M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
    key: 'M16.5 3a4.5 4.5 0 1 1-2.6 8.2L5 20H3v-2l1-1v-2h2v-2h2l1.8-1.8A4.5 4.5 0 0 1 16.5 3zM17 7.5h.01',
    board: 'M4 4h16v16H4zM4 9h16M9 9v11',
    where: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 10m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    temp: 'M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0zM12 9v6',
    check: 'M5 12l5 5L20 7',
    toggle: 'M2 12a6 6 0 0 1 6-6h8a6 6 0 0 1 0 12H8a6 6 0 0 1-6-6zM16 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0'
  };
  // card id, title, icon, slot colour (LJR7), group
  var CARDS = [
    ['codes', 'Codes', 'key', 2, 'Codes'],
    ['phone', 'Set up a device', 'qr', 5, 'Devices'], ['saving', 'This device', 'save', 5, 'Devices'],
    ['visits', 'Visits', 'inspect', 7, 'People'], ['staff', 'Add staff', 'staff', 5, 'People'], ['visitor', 'Add visitor', 'visitor', 6, 'People'],
    ['inspect', 'Inspector links', 'inspect', 7, 'People'], ['lost', 'Lost device / code', 'lost', 2, 'People'],
    ['print', 'Print', 'print', 4, 'Tools'], ['rules', 'Rules & limits', 'rules', 3, 'Tools'],
    ['records', 'Records kept', 'records', 0, 'Tools'], ['checks', 'Check settings', 'check', 3, 'Tools'],
    ['health', 'System health', 'health', 5, 'Tools'], ['features', 'Features on/off', 'toggle', 3, 'Tools'],
    ['display', 'Display', 'eye', 6, 'Tools']   // the owner 17 Nov 2026: display choices are settings here, not buttons on cards
  ];


  /* look: colour lives in icons and the full-height left line; hover is the pale grey fill (the owner 11 Nov) */
  (function () {
    if (typeof document === 'undefined' || document.getElementById('adm-css')) return;
    var st = document.createElement('style'); st.id = 'adm-css';
    st.textContent = [
      '.adm-h{display:flex;align-items:center;gap:8px}.adm-h .ti{width:22px;height:22px}',
      '.adm-lock{font-size:var(--fs-small);font-weight:400;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:1px 8px}',
      '.adm-g{font-size:var(--fs-small);font-weight:500;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin:16px 0 6px}',
      '.adm-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}',
      '.adm-card{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:2px;min-height:76px;padding:10px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);color:var(--ink)}',
      '.adm-card .ti{width:22px;height:22px}.adm-card span{font-weight:500}.adm-card small{color:var(--muted);font-size:var(--fs-small)}',
      '.adm-card.adm-hero{grid-column:1/-1;min-height:64px}',
      '#main .adm-card:hover{outline:1px solid var(--hov-line);outline-offset:-1px}#main .adm-card:hover, #main .adm-card.sel {background:var(--hov)}.adm-card.sel{border-color:var(--sel-bd)}',
      '.adm-card:focus-visible,.adm-cell:focus-visible,.adm-aud:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}',
      '.adm-line{border-left:3px solid var(--ljr-0-icon)}',
      '.adm-line.l2{border-left-color:var(--ljr-2-icon)}.adm-line.l3{border-left-color:var(--ljr-3-icon)}.adm-line.l4{border-left-color:var(--ljr-4-icon)}.adm-line.l5{border-left-color:var(--ljr-5-icon)}.adm-line.l6{border-left-color:var(--ljr-6-icon)}.adm-line.l7{border-left-color:var(--ljr-7-icon)}',
      '.ti.c0{color:var(--ljr-0-icon)}.ti.c2{color:var(--ljr-2-icon)}.ti.c3{color:var(--ljr-3-icon)}.ti.c4{color:var(--ljr-4-icon)}.ti.c5{color:var(--ljr-5-icon)}.ti.c6{color:var(--ljr-6-icon)}.ti.c7{color:var(--ljr-7-icon)}',
      '.adm-body h3,#admMap h3,#admFuture h3{display:flex;align-items:center;gap:8px;margin:0 0 8px}',
      '.adm-steps{margin:0 0 10px;padding-left:22px}.adm-steps li{margin:4px 0}',
      '.adm-list{list-style:none;margin:0 0 10px;padding:0}.adm-list li{padding:4px 0;display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.adm-ok{color:var(--ljr-5-icon);font-weight:600}.adm-no{color:var(--muted);font-weight:600}',
      '.adm-qr{display:flex;flex-direction:column;align-items:center;gap:6px;margin:8px 0 12px}.adm-qr svg{width:min(260px,70vw);height:auto;background:#fff;padding:8px;border-radius:8px}',
      '.adm-map table{border-collapse:separate;border-spacing:0;font-size:var(--fs-small)}.adm-map th,.adm-map td{padding:2px 4px;text-align:center;white-space:nowrap}',
      '.adm-map tbody th{text-align:left;font-weight:400;position:sticky;left:0;background:var(--card)}',
      '.adm-cell,.adm-aud{all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;min-width:32px;min-height:32px;border-radius:6px;font-weight:500}',
      '.adm-aud{padding:0 6px}#main .adm-cell:hover,#main .adm-aud:hover,.adm-cell.sel,.adm-aud.sel{background:var(--hov)}',
      '.ti.adm-see,.adm-see .ti{color:var(--ljr-6-icon)}.adm-part .ti{color:var(--ljr-3-icon)}.ti.adm-hid,.adm-hid .ti{color:var(--muted)}',
      '.adm-key{display:flex;align-items:center;gap:4px;flex-wrap:wrap;color:var(--muted);font-size:var(--fs-small)}.adm-key .ti{width:16px;height:16px}',
      '.adm-why{border-top:1px solid var(--line);margin-top:8px;padding-top:8px}.adm-why ul{margin:6px 0 0;padding-left:18px}.adm-why li{margin:3px 0}',
      '.adm-later{margin-top:8px}',
      '.adm-codes,.adm-future{margin:0 0 10px}',
      '.adm-map table.house-table th,.adm-map table.house-table td{text-align:center}.adm-map table.house-table tbody th{text-align:left}',
      '.adm-future{list-style:none;margin:0;padding:0}.adm-future li{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}.adm-future li:last-child{border:0}',
      '.adm-future span{flex:1}.adm-future em{font-style:normal;color:var(--muted);font-size:var(--fs-small)}',
      '.adm-set{border-top:1px solid var(--line);padding:10px 0}.adm-set:first-of-type{border-top:0}',
      '.ck-bands{margin:6px 0}.ck-band{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}',
      '.adm-set b{display:block}.adm-set label{display:flex;flex-direction:column;gap:2px;font-size:var(--fs-small);color:var(--muted);margin:6px 0}',
      '.adm-set select,.adm-set input{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:8px;min-height:40px;padding:4px 8px}',
      '.adm-floor{font-size:var(--fs-small);color:var(--muted);margin:2px 0 6px}'
    ].join('\n');
    document.head.appendChild(st);
  }());

  function icon(k, cls) { return '<svg class="ti ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + I[k] + '"/></svg>'; }
  function rows(T, f) { return (T[f] || []).filter(function (r) { return r && Object.keys(r).length; }); }
  function on(T) { return rows(T, 'BLD-field_visibility.csv').length > 0; }
  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function scriptUrl() {
    // the same order the hub's save uses (index.html sinkGet), so the owner page makes codes in the script that checks them
    var u = ls('cdhub.sink.url') || ls('bld.scriptUrl') || ls('cdhub.save.url');
    return /^https:\/\/script\.google\.com\/(a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]+\/exec$/.test(u) ? u : '';
  }
  function staffBase() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'staff/'; }
  /* Printed QRs use the public staff address in config (qrBaseUrl). A Cloudflare or preview host is never used.
     An owner qr.base_url row in force wins when it is https and not that preview host. */
  function qrHostOk(v) {
    v = String(v || '').trim();
    if (!/^https:\/\/[^\s#?]+\/$/.test(v)) return '';
    var host = v.replace(/^https:\/\/([^/]+).*$/, '$1').toLowerCase();
    if (/(^|\.)pages\.dev$/.test(host) || host.indexOf('cloudflare') >= 0) return '';
    return v;
  }
  function qrConfigured() {
    var v = '';
    try { v = String((typeof DASH_CONFIG !== 'undefined' && DASH_CONFIG.cdhub && DASH_CONFIG.cdhub.qrBaseUrl) || '').trim(); } catch (e) { v = ''; }
    return qrHostOk(v);
  }
  function qrBase(T, today) {
    var best = null;
    rows(T, 'BLD-breeding_rule.csv').forEach(function (r) {
      var f = String(r.from_date || r.effective_from || ''), val = qrHostOk(r.value);
      if (r.rule_key !== 'qr.base_url' || !val || (f && f > today) || (r.to_date && String(r.to_date) < today)) return;
      if (!best || f >= best.f) best = { f: f, v: val };
    });
    return best ? best.v : qrConfigured();
  }
  function hostOf(url) { return String(url || '').replace(/^https?:\/\/([^/]+).*$/, '$1'); }
  /* The owner page (29 Nov 2026): the save address opens to anyone, so Google does not say who is looking and the page said
     "for the kennel owner" to the owner. The owner page is a second deployment of the same save script (run as the person
     opening it, owner only), so it shares the script's settings and codes. Its address is kept on this phone only
     (cdhub.owner.url), entered once below. With none, the links say so instead of opening a page that turns the owner away. */
  var OWNER_URL_KEY = 'cdhub.owner.url', EXEC_RE = /^https:\/\/script\.google\.com\/(a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]+\/exec$/;
  function ownerUrl() { var u = ls(OWNER_URL_KEY); return EXEC_RE.test(u) ? u : ''; }
  function ownerPage(v, label, section) {
    var u = ownerUrl();
    if (u) return '<a class="btn" href="' + v.esc(u + '?page=approve' + (section ? '&section=' + section : '')) + '" target="_blank" rel="noopener">' + (label || 'Open owner page') + '</a>';
    return scriptUrl() ? '<span class="mut" data-owner-url-missing>Owner page link not set up yet. <button type="button" class="cb" data-go="admin/owner-url">Add it in Settings</button></span>'
      : '<span class="mut">No save address in this browser. <button type="button" class="cb" data-go="round">Set it up</button></span>';
  }
  function ownerUrlForm(v) {
    var u = ownerUrl();
    return '<div class="adm-owner-url" data-owner-url-form><label for="admOwnerUrl">Owner page address</label> '
      + '<input id="admOwnerUrl" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/.../exec" value="' + v.esc(u) + '"> '
      + '<button type="button" class="btn" data-owner-url-save>Save</button>'
      + '<p class="mut help">The owner deployment of the save script (it runs as you, only you can open it). Kept on this device only.</p>'
      + '<p class="mut" role="status" data-owner-url-msg></p></div>';
  }
  function saveOwnerUrl(btn) {
    var box = btn.closest('[data-owner-url-form]'), inp = box && box.querySelector('#admOwnerUrl'), msg = box && box.querySelector('[data-owner-url-msg]');
    var u = String(inp && inp.value || '').trim();
    function say(t) { if (msg) msg.textContent = t; }
    if (u && !EXEC_RE.test(u)) { say('That address is not right. Copy it again.'); return false; }
    if (u && u === scriptUrl()) { say('That is the save address. The owner page needs its own address: the owner deployment.'); return false; }
    try { if (u) localStorage.setItem(OWNER_URL_KEY, u); else localStorage.removeItem(OWNER_URL_KEY); } catch (e) { say('This browser could not keep it.'); return false; }
    return true;
  }
  function steps(list) { return '<ol class="adm-steps">' + list.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>'; }

  /* ---- who sees what: from BLD-field_visibility rows + BLD-audience names ---- */
  function audName(T, id) {
    var a = rows(T, 'BLD-audience.csv').filter(function (r) { return r.id === id; })[0];
    if (a && a.name) return a.name;
    if (/^person:/.test(id)) return 'Person ' + id.slice(7);
    return id.replace(/^aud-/, '').replace(/^./, function (c) { return c.toUpperCase(); });
  }
  function audRank(T, id) { var a = rows(T, 'BLD-audience.csv').filter(function (r) { return r.id === id; })[0]; return a && a.rank !== '' && !isNaN(+a.rank) ? +a.rank : -1; }
  function tblName(t) { if (t === 'breeding_rule') return 'Settings'; return String(t || '').replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); }
  function access(T, today) {
    var fv = rows(T, 'BLD-field_visibility.csv').filter(function (r) { var d = String(r.set_on || '').slice(0, 10); return !d || d <= today; });
    var auds = {}, tables = {}, cell = {};
    fv.forEach(function (r) {
      var a = r.audience_id, t = r.table_name; if (!a || !t) return;
      auds[a] = auds[a] || { id: a, live: false, n: 0 }; auds[a].n++;
      tables[t] = 1;
      var k = t + '|' + a, c = cell[k] = cell[k] || { yes: [], no: [], star: null, rows: [] };
      c.rows.push(r);
      var yes = String(r.visible || '').toLowerCase() === 'yes';
      if (r.field_name === '*') { if (yes) { c.star = r; auds[a].live = true; } return; }
      (yes ? c.yes : c.no).push(r);
    });
    var A = Object.keys(auds).map(function (k) { return auds[k]; })
      .sort(function (x, y) { return (y.live - x.live) || (audRank(T, y.id) - audRank(T, x.id)) || (x.id < y.id ? -1 : 1); });
    var Tb = Object.keys(tables).sort();
    return { auds: A, tables: Tb, cell: cell };
  }
  function cellMark(c) {
    if (!c || !c.yes.length) return { k: 'dash', t: 'Hidden', cls: 'adm-hid' };
    return { k: 'eye', t: 'Sees ' + c.yes.length + ' column' + (c.yes.length === 1 ? '' : 's') + (c.star ? '' : ' (no rows rule: no rows)'), cls: c.star ? 'adm-see' : 'adm-part' };
  }
  function mapHtml(v) {
    var m = access(v.T, v.today), live = m.auds.filter(function (a) { return a.live; }), later = m.auds.filter(function (a) { return !a.live; });
    var grid = function (auds) {
      return '<div class="scroll adm-map" tabindex="0" role="group" aria-label="Who sees what, scroll sideways for more"><table class="house-table"><thead><tr><th data-w="12">List</th>'
        + auds.map(function (a) { return '<th><button type="button" class="adm-aud' + (S.aud === a.id ? ' sel' : '') + '" data-adm-aud="' + v.esc(a.id) + '">' + v.esc(audName(v.T, a.id)) + '</button></th>'; }).join('')
        + '</tr></thead><tbody>' + m.tables.filter(function (t) { return auds.some(function (a) { return m.cell[t + '|' + a.id]; }); }).map(function (t) {
          return '<tr><th scope="row">' + v.esc(tblName(t)) + '</th>' + auds.map(function (a) {
            var k = t + '|' + a.id, c = m.cell[k], mk = cellMark(c);
            return '<td><button type="button" class="adm-cell ' + mk.cls + (S.cell === k ? ' sel' : '') + '" data-adm-cell="' + v.esc(k) + '" aria-label="' + v.esc(audName(v.T, a.id) + ', ' + tblName(t) + ': ' + mk.t) + '">' + icon(mk.k) + '</button></td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    };
    var why = '';
    if (S.cell && m.cell[S.cell]) {
      var c = m.cell[S.cell], p = S.cell.split('|');
      why = '<div class="adm-why"><b>' + v.esc(audName(v.T, p[1])) + ' · ' + v.esc(tblName(p[0])) + '</b>'
        + '<ul>' + c.rows.map(function (r) {
          return '<li>' + (String(r.visible).toLowerCase() === 'yes' ? 'Sees ' : 'Hidden: ') + (r.field_name === '*' ? 'rows' + (r.condition ? ' (' + v.esc(r.condition) + ')' : ' (all)') : v.esc(String(r.field_name).replace(/_/g, ' ')))
            + (r.redaction ? ' · ' + v.esc(r.redaction) : '') + (r.condition && r.field_name !== '*' ? ' · if ' + v.esc(r.condition) : '')
            + ' <span class="mut">' + v.esc(r.id) + ', from <span class="dpill">' + v.esc(v.dmy(String(r.set_on || '').slice(0, 10))) + '</span>' + (r.reason ? ' · ' + v.esc(r.reason) : '') + '</span></li>';
        }).join('') + '</ul></div>';
    }
    var see = '';
    if (S.aud) {
      var mine = m.tables.map(function (t) { var c = m.cell[t + '|' + S.aud]; return c && c.yes.length ? [t, c] : null; }).filter(Boolean);
      see = '<div class="adm-why"><b>' + v.esc(audName(v.T, S.aud)) + ' sees</b>' + (mine.length ? '<ul>' + mine.map(function (x) {
        return '<li><b>' + v.esc(tblName(x[0])) + '</b>: ' + v.esc(x[1].yes.map(function (r) { return String(r.field_name).replace(/_/g, ' '); }).join(', '))
          + (x[1].star ? '' : ' <span class="mut">(no rows rule, so no rows)</span>') + '</li>';
      }).join('') + '</ul>' : '<p class="mut">Nothing.</p>') + '</div>';
    }
    return '<section class="card adm-line l6" id="admMap"><details class="compfold" data-adm-fold="map"' + (S.mapShut ? '' : ' open') + '><summary><h3>' + icon('eye', 'c6') + 'Who sees what</h3></summary>'
      + '<p class="adm-key">' + icon('eye', 'adm-see') + ' sees ' + icon('dash', 'adm-hid') + ' hidden · tap a name or a mark</p>'
      + (live.length ? grid(live) : '<p class="mut">No rows yet.</p>') + see + why
      + (later.length ? '<details class="adm-later"><summary class="mut">Website people, later (' + later.length + ')</summary>' + grid(later) + '</details>' : '')
      + '<p class="mut help">From BLD-field_visibility, today. Add and change: set in the save script, not rows yet (coming).</p>'
      + '</details></section>';
  }

  /* One row per check in force. The legal minimum sits next to each choice. A weaker choice is refused here and by the save. */
  function checksBody(v) {
    var R = window.BLDCheckRules, today = v.today, types = rows(v.T, 'BLD-check_type.csv'), settings = rows(v.T, 'BLD-check_setting.csv');
    if (!R) return '<p class="mut">Check settings did not load. Reload the page.</p>';
    var keys = {}, list = [];
    types.forEach(function (t) {
      if (!t.type_key) return;
      var live = R.typeInForce(types, t.type_key, today);
      if (live && live.id === t.id) { keys[t.type_key] = 1; list.push(live); }
    });
    list.sort(function (a, b) { return String(a.label).localeCompare(String(b.label)); });
    var years = R.keepYears(rows(v.T, 'BLD-retention_setting.csv'), today);
    function opt(val, cur, label) { return '<option value="' + v.esc(val) + '"' + (cur === val ? ' selected' : '') + '>' + label + '</option>'; }
    var keep = '<div class="adm-set" data-ck="__keep"><b>How long check records are kept</b>'
      + '<p class="adm-floor">Legal minimum: 6 years. With no row of your own, 6 years.</p>'
      + '<label>Years<input type="number" min="6" max="99" data-ck-years value="' + years + '"></label>'
      + '<label>From<input type="date" data-ck-from value="' + v.esc(today) + '"></label>'
      + '<label>Why<input type="text" data-ck-source value="owner" maxlength="200"></label>'
      + '<p><button type="button" class="btn" data-ck-keep="1"' + (CK.busy.__keep ? ' disabled' : '') + '>Save how long</button> <span class="mut" data-ck-msg role="status">' + (CK.said.__keep || '') + '</span></p></div>';
    if (!list.length) return keep + '<p class="mut">No checks in force.</p>';
    return keep + list.map(function (t) {
      var s = R.settingFor(settings, t.type_key, today), e = R.effective(t, s), floor = R.every(t.every_days);
      var ban = R.printBan(t), floorBits = [];
      if (t.frequency) floorBits.push(String(t.frequency));
      floorBits.push(floor ? ('every ' + floor + ' day' + (floor === 1 ? '' : 's')) : 'as needed');
      if (t.evidence) floorBits.push('evidence ' + t.evidence);
      if (t.sop) floorBits.push('SOP ' + t.sop);
      if (ban) floorBits.push(ban);
      var when = s ? (' · in force ' + v.esc(s.from_date || '') + (s.to_date ? ' to ' + v.esc(s.to_date) : '') + (s.set_by ? ', set by ' + v.esc(s.set_by) : '') + (s.source ? ', ' + v.esc(BLDDisplay.hideSource(s.source)) : '')) : '';
      var scope = (t.target === 'none' || t.target === 'area')
        ? '<label>How one tap is stored<select data-ck-scope>' + opt('per_dog', e.site_scope || 'per_dog', 'One line per ' + sp().one) + opt('one_line', e.site_scope, 'One line for the session') + '</select></label>'
        : '';
      var session = R.sessionAllowed(t.type_key)
        ? '<label>One line for the round<select data-ck-session>' + opt('false', e.session_row ? 'true' : 'false', 'Off: one line per ' + sp().one) + opt('true', e.session_row ? 'true' : 'false', 'On: one row lists the dogs') + '</select></label>'
        : '';
      /* Adults only (owner 4 Dec 2026): a dog job can leave young dogs (pups not yet grown) out. It is on the job's own row
         (check_type adults_only), so a change saves a new version of the job from the From day. */
      var dogJob = t.target === 'dog' || t.target === 'either' || t.target === 'none' || t.target === 'area';
      var adults = dogJob ? '<label>Young ' + sp().many + '<select data-ck-adults>' + opt('', flagOn(t.adults_only) ? 'true' : '', 'Every ' + sp().one + ', pups too') + opt('true', flagOn(t.adults_only) ? 'true' : '', 'Adults only: leave pups out') + '</select></label>' : '';
      var daily = R.every(e.every_days) === 1;
      var rules = rows(v.T, 'BLD-breeding_rule.csv');
      var timesNow = daily && window.BLDDue ? window.BLDDue.ruleValue(rules, 'job.times_per_day.' + t.type_key, today) : '';
      var timesField = daily
        ? '<label>Times a day<input type="number" min="1" max="99" step="1" data-ck-times value="' + v.esc(timesNow) + '" placeholder="1"></label>'
        : '';
      var bands = '';
      if (t.type_key === 'feeding' && window.BLDDue) {
        var saved = window.BLDDue.mealBands(window.BLDDue.ruleValue(rules, 'job.times_per_day.feeding.by_age', today));
        var rowsHtml = (saved.length ? saved : [{ from: '', to: '', n: '' }]).map(function (b) {
          return bandFields(v, b.from, b.to == null ? '' : b.to, b.n);
        }).join('');
        bands = '<p class="adm-floor">Meals by age, in whole days from birth. Leave the end age blank to keep going.</p>'
          + '<div data-ck-bands>' + rowsHtml + '</div>'
          + '<p><button type="button" class="btn quiet" data-ck-add="1">Add age band</button></p>';
      }
      return '<div class="adm-set" data-ck="' + v.esc(t.type_key) + '"><b>' + v.esc(t.label || t.type_key) + '</b>'
        + '<p class="adm-floor">Legal minimum: ' + v.esc(floorBits.join(' · ')) + when + '</p>'
        + '<label>Record as<select data-ck-as>' + opt('logged', e.record_as, 'Logged') + opt('print', e.record_as, 'Print sheet only') + opt('both', e.record_as, 'Both') + '</select></label>'
        + '<label>How often, in days<input type="number" min="1" max="999" data-ck-days value="' + v.esc(e.every_days || '') + '" placeholder="' + (floor ? floor : 'as needed') + '"></label>'
        + '<label>How often, in words<input type="text" data-ck-freq value="' + v.esc(e.frequency || '') + '" maxlength="80"></label>'
        + timesField + bands + scope + session + adults
        + '<label>From<input type="date" data-ck-from value="' + v.esc(today) + '"></label>'
        + '<label>To<input type="date" data-ck-to value="' + v.esc((s && s.to_date) || '') + '"></label>'
        + '<label>Why<input type="text" data-ck-source value="' + v.esc((s && s.source) || 'owner') + '" maxlength="200"></label>'
        + '<p><button type="button" class="btn" data-ck-save="' + v.esc(t.type_key) + '"' + (CK.busy[t.type_key] ? ' disabled' : '') + '>Save</button> <span class="mut" data-ck-msg role="status">' + (CK.said[t.type_key] || '') + '</span></p></div>';
    }).join('');
  }

  /* ---- the cards ---- */
  /* Visits: its code loads only when the card opens (byte budget) */
  var visLoading = false;
  function visits(v) {
    if (typeof VisitView !== 'undefined') { VisitView.bind(v); if (S.tag) { VisitView.rescan(v, S.tag); S.tag = ''; } return true; }
    if (!visLoading && typeof document !== 'undefined') {
      visLoading = true;
      var sc = document.createElement('script'); sc.src = 'visits.js';
      sc.onload = function () { v.rerender(true); };
      sc.onerror = function () { visLoading = false; S.visErr = 'Visits did not load. Try again.'; v.rerender(true); };
      document.head.appendChild(sc);
    }
    return false;
  }
  /* #/admin?visit_tag=<tag>: the owner rescanned a visitor card while signed in here */
  function query(q) {
    var m = /(?:^|&)visit_tag=([^&]+)/.exec(q || ''); if (!m) return;
    try { S.tag = decodeURIComponent(m[1]); } catch (e) { S.tag = m[1]; }
    S.open = 'visits';
  }
  function body(v, id) {
    if (id === 'visits') return visits(v) ? VisitView.body(v) : '<p class="mut">' + (S.visErr || 'Loading…') + '</p>';
    var T = v.T, u = scriptUrl(), host = location.host, qrHost = hostOf(qrBase(T, v.today));
    if (id === 'codes') {
      var C = rows(T, 'BLD-code_register.csv').filter(function (r) { return r.code_id; }), byCode = {};
      C.forEach(function (r) { (byCode[r.code_id] = byCode[r.code_id] || []).push(r); });
      var list = Object.keys(byCode).map(function (k) {
        var sp = byCode[k].slice().sort(function (a, b) { return (a.from_date || '') < (b.from_date || '') ? -1 : 1; }), last = sp[sp.length - 1];
        var live = (last.from_date || '') <= v.today && (!last.to_date || last.to_date >= v.today);
        return { r: last, live: live, n: sp.length };
      }).sort(function (a, b) { return (b.live - a.live) || (String(a.r.who) < String(b.r.who) ? -1 : 1); });
      var roleName = {}; rows(T, 'BLD-role.csv').forEach(function (r) { if (r.code) roleName[r.code] = r.name || r.code; });
      return (v.hasTable('BLD-code_register.csv') ? (list.length ? '<div class="scroll adm-codes" tabindex="0" role="group" aria-label="Codes"><table class="house-table"><thead><tr>'
        + '<th data-w="3"><span class="sr">live</span></th><th data-w="12">Who</th><th data-w="8">Role</th><th data-w="8">From</th><th data-w="8">To</th><th data-w="10">Code</th></tr></thead><tbody>' + list.map(function (x) {
        var r = x.r;
        return '<tr><td>' + mark(x.live) + '</td><td><b>' + v.esc(r.who || r.code_id) + '</b></td><td>' + v.esc(roleName[r.role] || r.role || '') + '</td>'
          + '<td>' + v.esc(v.dmy(String(r.from_date || '').slice(0, 10))) + '</td><td>' + (r.to_date ? v.esc(v.dmy(String(r.to_date).slice(0, 10))) + (x.live ? '' : ' <span class="mut">ended' + (r.ended_by ? ', ' + v.esc(r.ended_by) : '') + '</span>') : 'now') + '</td>'
          + '<td class="mut">' + v.esc(r.code_id) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="mut">Empty. On the owner page press <b>Fill the code register</b> once; your codes then list here.</p>')
        : '<p class="mut">The list shows here after the next save-script update. Until then it is on the owner page.</p>')
        + '<p>' + ownerPage(v, 'New \u00b7 rename \u00b7 end \u00b7 reset', 'codes') + ' <a class="cb" href="' + v.esc(staffBase() + 'vault/') + '">Codes vault</a></p>'
        + '<p class="mut"><b>Remind</b> = reset: codes are kept scrambled, so no one can see an old one, not even you. Reset gives a new code; their access stays.</p>'
        + '<p class="mut"><b>End</b> sets an end date. Nothing is deleted.</p>'
        + '<p class="mut help">Codes appear only on your screen, once. Vet: a code with role VET. Inspector: <button type="button" class="cb" data-adm-open="inspect">Inspector links</button></p>';
    }
    if (id === 'phone') {
      var link = u ? qrBase(T, v.today) + '#setup=' + encodeURIComponent(u) : '', qr = '';
      // the QR drawer loads only when asked for (keeps the hub's first load small). 15 Nov 2026: it stuck on "Drawing..." when
      // the redraw after loading did not happen, so the QR now goes straight into its own box, and a failed load says so.
      var qrHtml = function () { try { return '<div class="adm-qr">' + BLDQr.svg(link, 'Device set-up QR') + '<small>Show on screen. Do not pin up or photograph.</small></div>'; } catch (e) { return '<p class="mut">QR could not be drawn.</p>'; } };
      if (S.qr && link && typeof BLDQr === 'undefined') {
        if (S.qrFailed) qr = '<p class="mut">The QR drawer did not load. Check the connection, then press Hide QR and Show QR again.</p>';
        else {
          var fill = function (html) { var box = document.getElementById('adm-qr-box'); if (box) box.innerHTML = html; };
          if (!document.getElementById('adm-qrjs')) {
            var sc = document.createElement('script'); sc.id = 'adm-qrjs'; sc.src = 'staff/lib/qr.js';
            sc.onload = function () { if (S.qr && typeof BLDQr !== 'undefined') fill(qrHtml()); };
            sc.onerror = function () { S.qrFailed = true; sc.parentNode.removeChild(sc); fill('<p class="mut">The QR drawer did not load. Check the connection, then press Hide QR and Show QR again.</p>'); };
            document.head.appendChild(sc);
          }
          qr = '<div id="adm-qr-box"><p class="mut">Drawing\u2026</p></div>';
        }
      } else if (S.qr && link) qr = qrHtml();
      return '<p>Sets up the staff page at <b>' + v.esc(qrHost) + '</b>.</p>'
        + (u ? '<p><button type="button" class="btn" data-adm-qr="1">' + icon('qr') + (S.qr ? ' Hide QR' : ' Show QR') + '</button></p>' + qr
          : '<p class="mut">No save address in this browser. <button type="button" class="cb" data-go="round">Set it up</button></p>')
        + steps(['They scan the QR', 'They type their own code', 'Done: their device remembers it'])
        + '<p class="mut">No typing for them: <a href="' + v.esc(staffBase() + 'print/') + '">Private set-up QR</a> (you paste their code; shown 2 min).</p>';
    }
    if (id === 'saving') {
      var hub = v.sinkOn(), staff = !!ls('bld.scriptUrl') && !!ls('bld.device.code');
      return '<ul class="adm-list"><li>' + mark(hub) + ' Hub saving: <b>' + (hub ? 'on' : 'off') + '</b></li>'
        + '<li>' + mark(staff) + ' Staff page on this device: <b>' + (staff ? 'on' : 'off') + '</b></li>'
        + '<li>' + icon('save') + ' Address: <b>' + v.esc(host) + '</b></li></ul>'
        + (hub ? '' : '<p><button type="button" class="btn" data-go="round">Fix it</button></p>')
        + (staff ? '' : '<p><a class="btn" href="' + v.esc(staffBase()) + '">Set up staff page here</a></p>');
    }
    if (id === 'staff') {
      var roles = rows(T, 'BLD-role.csv').filter(function (r) { return r.code; });
      // the owner 16 Nov 2026: a real button to the owner page, where codes are made; the name tag (sc-...) is not the code.
      return '<p class="adm-make">' + ownerPage(v, 'Make a code', 'codes') + '</p>'
        + steps(['Type their name, pick the role, press <b>Make their code</b>', 'Copy the 10-letter code from the green box. The name tag (sc-\u2026) is not the code', 'Give it to them, then <button type="button" class="cb" data-adm-open="phone">Set up a device</button>'])
        + (roles.length ? '<p class="mut">Roles: ' + roles.map(function (r) { return '<b>' + v.esc(r.code) + '</b> ' + v.esc(r.name || ''); }).join(' · ') + '</p>' : '')
        + '<p>Who has a code, and remove someone: ' + ownerPage(v, '', 'codes') + '</p>';
    }
    if (id === 'visitor') {
      var m = access(T, v.today), g = m.tables.filter(function (t) { var c = m.cell[t + '|aud-guest']; return c && c.yes.length; });
      return steps(['Apps Script editor → <b>Admin.gs</b> → <b>adminAddGuestCode</b>', 'Type a LABEL and how many DAYS', 'Press <b>Run</b>. Copy the code (only you see it)', 'It ends by itself'])
        + '<p class="mut">A visitor sees: ' + (g.length ? g.map(function (t) { return v.esc(tblName(t)); }).join(', ') : 'nothing yet') + ' · <button type="button" class="cb" data-adm-aud="aud-guest">Detail</button></p>'
        + '<p>Stop one early: ' + ownerPage(v, '', 'codes') + '</p>';
    }
    if (id === 'inspect') {
      var L = rows(T, 'BLD-inspect_link.csv').filter(function (r) { return r.id; }).sort(function (a, b) { return a.ends < b.ends ? 1 : -1; });
      var openN = L.filter(function (r) { return String(r.ends || '').slice(0, 10) >= v.today; });
      return (v.hasTable('BLD-inspect_link.csv') ? (L.length ? '<ul class="adm-list">' + L.slice(0, Math.max(8, openN.length)).map(function (r) {

        var e = String(r.ends || '').slice(0, 10), live = e >= v.today;
        return '<li>' + mark(live) + ' <b>' + v.esc(r.label || r.id) + '</b> ends <span class="dpill' + (live ? '' : ' late') + '">' + v.esc(v.dmy(e)) + '</span>' + (live ? '' : ' <span class="mut">ended</span>') + '</li>';
      }).join('') + '</ul>' : '<p class="mut">No links yet.</p>') : '<p class="mut">Links not set up yet.</p>')
        + steps(['Owner page → <b>Inspector links</b>', 'Tick the ' + sp().many + ' and what they see', 'Send the link. It ends by itself'])
        + '<p>' + ownerPage(v, 'Make or end a link', 'inspect') + '</p>' + (openN.length ? '<p class="mut">' + openN.length + ' open now.</p>' : '');
    }
    /* 8 Dec 2026 (the owner: "yes build the switch page"): parts of the save system on or off, on the owner page (her Google
       account, never a code). Each change is logged there; nothing about the switches is read or shown here. */
    if (id === 'features') {
      return steps(['Owner page → <b>Features on/off</b>', 'Select a feature to turn it on or off', 'Changes apply from the next save. Reload any open screen to see them'])
        + '<p>' + ownerPage(v, 'Open features on/off', 'switches') + '</p>';
    }
    if (id === 'lost') {
      return steps(['Owner page → <b>Revoke</b> their code', 'That device is wiped on its next use', 'New code: <button type="button" class="cb" data-adm-open="staff">Add staff</button>', 'New device: <button type="button" class="cb" data-adm-open="phone">Set up a device</button>'])
        + '<p>' + ownerPage(v, 'Revoke a code', 'codes') + '</p>';
    }
    if (id === 'print') {
      return '<p><a class="btn" href="' + v.esc(staffBase() + 'print/') + '">' + icon('print') + ' Open Print</a></p>'
        + '<p class="mut help">Room cards · dog cards · litter cards · set-up QRs. Needs an owner code on this device.</p>'
        + '<p class="mut help">QRs open <b>' + v.esc(qrHost) + '</b>.</p>';
    }
    if (id === 'rules') {
      var R = rows(T, 'BLD-breeding_rule.csv').filter(function (r) { return r.rule_key; }), by = {};
      R.forEach(function (r) { (by[r.rule_key] = by[r.rule_key] || []).push(r); });
      var keys = Object.keys(by).sort();
      return (keys.length ? '<ul class="adm-list">' + keys.map(function (k) {
        var list = by[k].slice().sort(function (a, b) { return (a.effective_from || '') < (b.effective_from || '') ? -1 : 1; });
        var now = list.filter(function (r) { return (r.effective_from || '') <= v.today && (!r.to_date || r.to_date >= v.today); }).slice(-1)[0];
        return '<li><b>' + v.esc(k) + '</b> ' + (now ? '= <b>' + v.esc(now.value) + '</b> from <span class="dpill">' + v.esc(v.dmy(now.effective_from)) + '</span>' + (now.source ? ' <span class="mut">' + v.esc(BLDDisplay.hideSource(now.source)) + '</span>' : '') : '<span class="mut">not in force today</span>')
          + (list.length > 1 ? ' <span class="mut">(' + list.length + ' versions)</span>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="mut">No rule rows.</p>')
        + '<p class="mut help">A change is a new row from a date; history stays.</p><p><button type="button" class="btn" data-go="compliance">Add a change</button></p>';
    }
    if (id === 'display') {
      var on1 = v.photoDates ? v.photoDates() : true;
      return '<p><b>Photo dates</b> under each photo in a ' + sp().one + '\u2019s gallery: <b>' + (on1 ? 'shown' : 'hidden') + '</b></p>'
        + '<p><button type="button" class="btn" data-photo-dates="' + (on1 ? '0' : '1') + '" aria-pressed="' + (on1 ? 'true' : 'false') + '">' + (on1 ? 'Hide dates' : 'Show dates') + '</button> <span class="mut" data-photo-dates-msg role="status"></span></p>'
        + '<p class="mut help">Your own choice, from today. Order never changes. One change a day.</p>';
    }
    if (id === 'checks') return checksBody(v);
    if (id === 'records') {
      var K = rows(T, 'BLD-retention_setting.csv');
      return (v.hasTable('BLD-retention_setting.csv') && K.length ? '<ul class="adm-list">' + K.map(function (r) {
        var f = r.from_date || r.effective_from || '';
        return '<li><b>' + v.esc(r.section || r.table_name || r.id) + '</b> ' + v.esc(r.years ? r.years + ' years' : (r.value || '')) + (f ? ' from <span class="dpill">' + v.esc(v.dmy(String(f).slice(0, 10))) + '</span>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="mut">No rows yet. With none, the legal period applies, else the save script default.</p>')
        + '<p class="mut">Setting them here: coming.</p>';
    }
    if (id === 'health') {
      var want = v.want || [], miss = want.filter(function (f) { return !v.hasTable(f); });
      var last = rows(T, 'BLD-area_reading.csv').map(function (r) { return String(r.taken_at || r.period_start || ''); }).filter(Boolean).sort().slice(-1)[0];
      return '<ul class="adm-list"><li>' + mark(v.load.state === 'ok') + ' Tables read: <b>' + (want.length - miss.length) + '</b> of ' + want.length + (v.load.storedAt ? ' at ' + v.esc(new Date(v.load.storedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' })) : '') + '</li>'
        + (last ? '<li>' + icon('save') + ' Last temperature saved <span class="dpill">' + v.esc(v.dmy(last.slice(0, 10))) + '</span> ' + v.esc(last.slice(11, 16)) + '</li>' : '')
        + '<li>' + mark(v.sinkOn()) + ' Saving here: <b>' + (v.sinkOn() ? 'on' : 'off') + '</b></li></ul>'
        + (miss.length ? '<details><summary class="mut">Not set up yet (' + miss.length + ')</summary><p class="mut">' + miss.map(v.esc).join(', ') + '</p></details>' : '')
        + '<p class="mut help">Script version, last backup, errors: coming.</p>';
    }
    return '';
  }
  function mark(ok) { return ok ? '<span class="adm-ok" aria-label="on">✓</span>' : '<span class="adm-no" aria-label="off">–</span>'; }
  function sub(v, id) {
    var u = !!scriptUrl();
    if (id === 'codes') { var cr = rows(v.T, 'BLD-code_register.csv').filter(function (r) { return r.code_id && (!r.to_date || r.to_date >= v.today); }); return v.hasTable('BLD-code_register.csv') ? cr.length + ' live' : 'Who has one'; }
    if (id === 'phone') return u ? 'Show QR · ' + v.esc(hostOf(qrBase(v.T, v.today))) : 'Needs a save address';
    if (id === 'saving') return v.sinkOn() ? 'Saving on ✓' : 'Saving off';
    if (id === 'staff') { var n = rows(v.T, 'BLD-role.csv').filter(function (r) { return r.code; }).length; return n ? n + ' roles' : 'Steps'; }
    if (id === 'visits') return typeof VisitView !== 'undefined' ? VisitView.sub(v) : (v.hasTable('BLD-inspect_link.csv') ? 'Who is here' : 'Not set up');
    if (id === 'visitor') return 'Ends by itself';
    if (id === 'inspect') { var o = rows(v.T, 'BLD-inspect_link.csv').filter(function (r) { return String(r.ends || '').slice(0, 10) >= v.today; }).length; return o ? o + ' open' : 'None open'; }
    if (id === 'lost') return 'Stop a code';
    if (id === 'features') return 'Turn parts on or off';
    if (id === 'print') return 'Rooms · dogs · litters';
    if (id === 'rules') { var k = {}; rows(v.T, 'BLD-breeding_rule.csv').forEach(function (r) { if (r.rule_key) k[r.rule_key] = 1; }); return Object.keys(k).length + ' rules'; }
    if (id === 'records') return rows(v.T, 'BLD-retention_setting.csv').length ? 'Per section' : 'Coming';
    if (id === 'checks') { var n = 0; rows(v.T, 'BLD-check_type.csv').forEach(function (r) { if (r.type_key && String(r.active).toLowerCase() !== 'false') n++; }); return n ? n + ' checks' : 'No checks'; }
    if (id === 'health') return v.load.state === 'ok' ? 'Read ✓' : 'Problem';
    if (id === 'display') return 'Photo dates ' + (v.photoDates && !v.photoDates() ? 'hidden' : 'shown');
    return '';
  }

  function futureHtml(v) {
    if (!S.future && !S.futureErr) {
      S.future = 'loading';
      fetch('admin-future.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
        .then(function (j) { S.future = j && j.jobs || []; v.rerender(); })
        .catch(function () { S.future = null; S.futureErr = 'The list did not load.'; v.rerender(); });
    }
    var J = Array.isArray(S.future) ? S.future : [], shown = S.futureAll ? J : J.slice(0, 8);
    var tag = function (e) { return e === 'yes' ? '<span class="adm-ok">✓ here</span>' : (e === 'part' ? '<span class="pill">part</span>' : '<span class="mut">coming</span>'); };
    return '<section class="card adm-line l0" id="admFuture"><details class="compfold" data-adm-fold="future"' + (S.futureShut ? '' : ' open') + '><summary><h3>' + icon('future', 'c0') + 'Next 3 years' + (J.length ? ' <span class="cnt wide">' + J.length + '</span>' : '') + '</h3></summary>'
      + (S.futureErr ? '<p class="mut">' + v.esc(S.futureErr) + '</p>' : (!J.length ? '<p class="mut">Loading…</p>'
        : '<div class="scroll adm-future" tabindex="0" role="group" aria-label="Next 3 years"><table class="house-table"><thead><tr><th data-w="20">Job</th><th data-w="9">How often</th><th data-w="7">Here</th></tr></thead><tbody>' + shown.map(function (j) {
          return '<tr><td>' + v.esc(j.job) + '</td><td class="mut">' + v.esc(j.often) + '</td><td>' + tag(j.exists) + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (J.length > 8 ? '<p><button type="button" class="cb" data-adm-future="1">' + (S.futureAll ? 'Show fewer' : 'Show all ' + J.length) + '</button></p>' : '')))
      + '<p class="mut">Most often first. Laws to check are on each job’s card when it is built.</p></details></section>';
  }

  function page(v) {
    if (!on(v.T)) return '<h2>Settings</h2><div class="card"><p class="mut">Only the owner sees Settings.</p></div>';
    var groups = [], seen = {};
    CARDS.forEach(function (c) { if (!seen[c[4]]) { seen[c[4]] = 1; groups.push(c[4]); } });
    var html = '<h2 class="adm-h">' + icon('shield') + ' Settings <span class="adm-lock">Only you</span></h2>'
      + '<p class="adm-script">' + ownerPage(v, 'Script page') + '</p>' + ownerUrlForm(v);   // the owner 15 Nov 2026: always one tap to the owner page
    groups.forEach(function (g) {
      html += '<h3 class="adm-g">' + g + '</h3><div class="adm-grid">' + CARDS.filter(function (c) { return c[4] === g; }).map(function (c) {
        var open = S.open === c[0];
        return '<button type="button" class="adm-card adm-line l' + c[3] + (open ? ' sel' : '') + (c[0] === 'phone' || c[0] === 'codes' ? ' adm-hero' : '') + '" data-adm-open="' + c[0] + '" aria-expanded="' + open + '">'
          + icon(c[2], 'c' + c[3]) + '<span>' + v.esc(c[1]) + '</span><small>' + sub(v, c[0]) + '</small></button>';
      }).join('') + '</div>';
      var o = CARDS.filter(function (c) { return c[4] === g && c[0] === S.open; })[0];
      if (o) html += '<section class="card adm-line l' + o[3] + ' adm-body" id="adm-' + o[0] + '"><h3>' + icon(o[2], 'c' + o[3]) + v.esc(o[1]) + '</h3>' + body(v, o[0]) + '</section>';
      if (g === 'People') html += mapHtml(v);
    });
    return html + futureHtml(v);
  }


  /* STAFF (More -> Staff): every staff page, so the owner can see them all. A list of pages, not rules. Owner-only links show
     only to the owner (the same check as Admin). The staff pages open as THIS device: they need a staff or owner code here. */
  function staffPage(v) {
    var b = staffBase(), owner = on(v.T), g = function (title, items) {
      return '<h3 class="adm-g">' + title + '</h3><div class="adm-grid">' + items.map(function (x) {
        return '<a class="adm-card adm-line l' + x[3] + '" href="' + v.esc(x[2]) + '"' + (x[5] ? ' data-go="admin" data-adm-pre="' + x[5] + '"' : '') + '>' + icon(x[1], 'c' + x[3]) + '<span>' + v.esc(x[0]) + '</span><small>' + v.esc(x[4]) + '</small></a>';
      }).join('') + '</div>';
    };
    return '<h2 class="adm-h">' + icon('staff') + ' Staff</h2>'
      + g('Staff device', [['Board', 'board', b, 5, 'Home'], ['Jobs', 'check', b + '#m/jobs', 5, 'Due today'], ['Scan', 'qr', b + '#scan', 4, 'Room, ' + sp().one + ', ' + (typeof spW === 'function' ? spW('group_of_young_word', 'birth group') : 'birth group')],
        ['Temps', 'temp', b + '#m/temperature', 2, 'Room readings'], ['Where', 'where', b + '#m/where', 6, sp().Many + ' by room'], ['This device', 'save', b + '#device', 0, 'Code, saving']])
      + g('Other pages', [['Guest', 'visitor', b + 'guest/', 6, 'Visitor temps'], ['Inspector', 'inspect', b + 'inspect/', 7, 'Link only']])
      + (owner ? g('Only you', [['Print', 'print', b + 'print/', 4, 'QR cards'], ['Device set-up', 'qr', '#/admin', 5, 'Show QR', 'phone'], ['Codes', 'key', '#/admin', 2, 'Who has one', 'codes']]) : '')
      + '<p class="mut help">Staff pages open as this device: they need a code here.</p>';
  }

  /* a link elsewhere (the Staff page) that opens Admin on one card: registered now, so it runs before the hub's data-go handler */
  if (typeof document !== 'undefined') document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-adm-pre]'); if (t) { S.open = t.dataset.admPre; S.qr = false; }
  });
  function field(box, sel) { var n = box.querySelector(sel); return n ? String(n.value || '').trim() : ''; }
  function bandFields(v, from, to, meals) {
    return '<div class="ck-band" data-ck-band>'
      + '<label>From age, days<input type="number" min="0" step="1" data-ck-age-from value="' + v.esc(from == null ? '' : from) + '"></label>'
      + '<label>To age, days<input type="number" min="0" step="1" data-ck-age-to value="' + v.esc(to == null ? '' : to) + '" placeholder="open"></label>'
      + '<label>Meals a day<input type="number" min="1" step="1" data-ck-meals value="' + v.esc(meals == null ? '' : meals) + '"></label>'
      + '</div>';
  }
  function readBandRows(box) {
    return [].map.call(box.querySelectorAll('[data-ck-band]'), function (row) {
      return { from: field(row, '[data-ck-age-from]'), to: field(row, '[data-ck-age-to]'), n: field(row, '[data-ck-meals]') };
    });
  }
  /* Save is off while a save runs (a double press sent
     twice), each line is the hub's save line (a refusal in the warning colour), a save waiting for approval says so and
     is not added to the lists in force, and when one part of a Check settings save is refused the line says which
     parts were saved. */
  function saveCheck(btn, v) {
    var box = btn.closest('.adm-set'), ck = box.getAttribute('data-ck'), R = window.BLDCheckRules;
    if (CK.busy[ck]) return;
    /* the line and the button are looked up again each time: a redraw while saving replaces them */
    var show = function (t, busy) {
      var h = typeof saveHtml === 'function' ? saveHtml(t) : String(t).replace(/</g, '&lt;'), b = document.querySelector('.adm-set[data-ck="' + ck.replace(/["\\]/g, '') + '"]');
      CK.said[ck] = h; CK.busy[ck] = !!busy;
      if (b) { var m = b.querySelector('[data-ck-msg]'), k = b.querySelector('[data-ck-save],[data-ck-keep]'); if (m) m.innerHTML = h; if (k) k.disabled = !!busy; }
    };
    var say = function (t) { show(t, false); };
    if (!v || typeof v.save !== 'function') { say('Saving is not available on this page.'); return; }
    /* saved, sent and waiting for approval, or kept here to send later (not refused) */
    var how = function (r) { return r && r.ok && r.result && r.result.status === 'saved' ? 'saved' : r && r.ok && r.result && r.result.status === 'queued' ? 'wait' : r && r.kept ? 'kept' : ''; };
    var why = function (r) { var f = r && r.fields && Object.keys(r.fields)[0]; return (f && r.fields[f]) || (r && r.message) || 'not saved'; };
    if (btn.hasAttribute('data-ck-keep')) {
      var years = parseInt(field(box, '[data-ck-years]'), 10);
      if (!(years >= 6)) { say('Not saved: check records are kept at least 6 years.'); return; }
      show('Saving…', true);
      v.save('retention_setting', { section: 'checks', keep_years: String(years), basis: field(box, '[data-ck-source]') || 'owner', from_date: field(box, '[data-ck-from]') || v.today }).then(function (r) {
        var h = how(r);
        if (!h) return say('Not saved: ' + ((r && r.fields && r.fields.keep_years) || why(r)));
        if (h !== 'saved') return say(h === 'wait' ? 'Sent, waiting for approval.' : v.msg(r));
        (v.T['BLD-retention_setting.csv'] = v.T['BLD-retention_setting.csv'] || []).push({ section: 'checks', keep_years: String(years), from_date: field(box, '[data-ck-from]') || v.today, basis: field(box, '[data-ck-source]') || 'owner' });
        say('Saved.');
      });
      return;
    }
    var key = btn.getAttribute('data-ck-save'), type = R.typeInForce(rows(v.T, 'BLD-check_type.csv'), key, v.today);
    var choice = { record_as: field(box, '[data-ck-as]'), every_days: field(box, '[data-ck-days]'), frequency: field(box, '[data-ck-freq]'), session_row: field(box, '[data-ck-session]') || 'false' };
    var bad = R.refuse(type, choice), first = Object.keys(bad)[0];
    if (first) { say('Not saved: ' + bad[first]); return; }
    var daily = window.BLDDue && window.BLDDue.everyDays(choice.every_days) === 1;
    var built = window.BLDDue ? window.BLDDue.timesRules(key, daily ? field(box, '[data-ck-times]') : '', key === 'feeding' ? readBandRows(box) : []) : { error: '', rules: [] };
    if (built.error) { say('Not saved: ' + built.error); return; }
    var fields = { type_key: key, record_as: choice.record_as, every_days: choice.every_days, frequency: choice.frequency, session_row: choice.session_row, from_date: field(box, '[data-ck-from]') || v.today, source: field(box, '[data-ck-source]') || 'owner' };
    var to = field(box, '[data-ck-to]'); if (to) fields.to_date = to;
    var scope = box.querySelector('[data-ck-scope]'); if (scope && scope.value) fields.site_scope = scope.value;
    show('Saving…', true);
    /* each part goes in one list by its answer, so the line never calls a waiting or kept part saved */
    var L = { saved: [], wait: [], kept: [] }, keptMsg = '';
    var note = function (what, r) { var h = how(r); if (h) L[h].push(what); if (h === 'kept') keptMsg = v.msg(r); return h; };
    var seg = function (k, t) { return L[k].length ? ' ' + t + ': ' + L[k].join(', ') + '.' : ''; };
    var rest = function () { return seg('saved', 'Saved') + seg('wait', 'Sent, waiting for approval') + seg('kept', 'Not sent yet, kept here'); };
    var end = function () {
      var n = (L.saved.length ? 1 : 0) + (L.wait.length ? 1 : 0) + (L.kept.length ? 1 : 0);
      if (n === 1) return say(L.saved.length ? 'Saved.' : L.wait.length ? 'Sent, waiting for approval.' : keptMsg);
      say((seg('kept', 'Not sent yet, kept here') + seg('wait', 'Sent, waiting for approval') + seg('saved', 'Saved')).slice(1));
    };
    /* a part kept here to send later stops the save: the parts after it are not sent until it has gone */
    var adultsWanted = function () { var sel = box.querySelector('[data-ck-adults]'); return !!(sel && type && (sel.value === 'true') !== flagOn(type.adults_only) && String(type.effective_from || '') !== fields.from_date); };
    var stop = function (more) { if (!more) return end(); say('Not saved: the other parts. They go only after the kept part is sent; select Save again then.' + rest()); };
    var part = function (what, rr) { say('Not saved: ' + what + ': ' + why(rr).replace(/\.$/, '') + '.' + rest()); };
    v.save('check_setting', fields).then(function (r) {
      var h = note('the setting', r);
      if (!h) return say('Not saved: ' + why(r));
      if (h === 'kept') return stop(built.rules.length > 0 || adultsWanted());
      if (h === 'saved') (v.T['BLD-check_setting.csv'] = v.T['BLD-check_setting.csv'] || []).push(fields);
      var from = fields.from_date, source = fields.source;
      function next(i) {
        if (!built.rules.length || i >= built.rules.length) { adultsStep(); return; }
        var row = { rule_key: built.rules[i].rule_key, value: built.rules[i].value, effective_from: from, source: source };
        var what = /\.by_age$/.test(row.rule_key) ? 'the meals by age' : 'the times of day';
        v.save('breeding_rule', row).then(function (rr) {
          var hh = note(what, rr);
          if (!hh) return part(what, rr);
          if (hh === 'kept') return stop(i + 1 < built.rules.length || adultsWanted());
          if (hh === 'saved') (v.T['BLD-breeding_rule.csv'] = v.T['BLD-breeding_rule.csv'] || []).push(row);
          next(i + 1);
        });
      }
      /* last: a new version of the job when Young dogs changed (copies the row in force, from the From day) */
      function adultsStep() {
        var sel = box.querySelector('[data-ck-adults]');
        if (!sel || !type || (sel.value === 'true') === flagOn(type.adults_only)) { end(); return; }
        if (String(type.effective_from || '') === from) { part('Young ' + sp().many, { message: 'this job already has a version from ' + from + '; pick a later From day' }); return; }
        var row = {}; TYPE_COPY.forEach(function (k) { var x = type[k]; if (x != null && String(x).trim() !== '') row[k] = x; });
        row.adults_only = sel.value === 'true' ? 'true' : 'false'; row.effective_from = from; row.source = source || 'owner';
        v.save('check_type', row).then(function (rt) {
          var ht = note('Young ' + sp().many, rt);
          if (!ht) return part('Young ' + sp().many, rt);
          if (ht === 'saved') (v.T['BLD-check_type.csv'] = v.T['BLD-check_type.csv'] || []).push(Object.assign({ id: rt.result.id || '' }, row));
          end();
        });
      }
      next(0);
    });
  }
  function flagOn(x) { var s = String(x == null ? '' : x).trim().toLowerCase(); return s === 'true' || s === 'yes' || s === 'on' || s === '1'; }
  /* the check_type columns a new version copies from the row in force (the same list as items-view.js; set_at, set_by, the
     id, effective_from and source are the new row's own) */
  var TYPE_COPY = ['type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency',
    'active', 'note', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
  var bound = false;
  function bind(v) {
    AdminView._v = v;
    if (bound) return; bound = true;
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-adm-open],[data-adm-aud],[data-adm-cell],[data-adm-qr],[data-adm-future],[data-ck-save],[data-ck-keep],[data-ck-add],[data-owner-url-save]');
      if (!t || !AdminView._v) return;
      var d = t.dataset;
      if (t.hasAttribute('data-owner-url-save')) { if (saveOwnerUrl(t)) AdminView._v.rerender(); return; }
      if (d.ckAdd) {
        var host = t.closest('.adm-set');
        host = host && host.querySelector('[data-ck-bands]');
        if (host) host.insertAdjacentHTML('beforeend', bandFields(AdminView._v, '', '', ''));
        return;
      }
      if (d.ckSave || d.ckKeep) { saveCheck(t, AdminView._v); return; }
      if (d.admOpen) { S.open = S.open === d.admOpen ? '' : d.admOpen; if (S.open !== 'phone') S.qr = false; }
      else if (d.admAud) { S.aud = S.aud === d.admAud ? '' : d.admAud; S.mapShut = false; }
      else if (d.admCell) S.cell = S.cell === d.admCell ? '' : d.admCell;
      else if (d.admQr) { S.qr = !S.qr; S.qrFailed = false; }
      else if (d.admFuture) S.futureAll = !S.futureAll;
      var keep = d.admOpen ? 'adm-' + S.open : (d.admAud || d.admCell ? 'admMap' : '');
      AdminView._v.rerender();
      var el = keep && document.getElementById(keep); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    });
    document.addEventListener('toggle', function (e) {
      var d = e.target && e.target.dataset; if (!d || !d.admFold) return;
      if (d.admFold === 'map') S.mapShut = !e.target.open; else S.futureShut = !e.target.open;
    }, true);
  }
  return { FILES: FILES, on: on, page: page, staffPage: staffPage, bind: bind, access: access, query: query, _state: S };
}());
