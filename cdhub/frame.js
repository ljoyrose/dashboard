(function (root) {
  'use strict';
  function pg(label, v, href, card) { return { label: label, v: v || '', href: href || '', card: card || '' }; }
  function cd(label, card) { return pg(label, 'admin', '', card); }
  function tab(label, pages) { return { label: label, pages: pages }; }
  function each(views) { return views.map(function (v) { return { label: '', view: v, pages: [pg('', v)] }; }); }
  var HEADINGS = [
    { id: 'main', label: 'Main', c: 'var(--ink)', icon: 'main', tabs: [
      tab('Home', [pg('', 'map'), pg('Today', 'today'), pg('On shift'), pg('My cards')]),
      tab('Decide', [pg('To decide', 'decide')]),
      tab('Alerts', [pg('My alerts'), pg('Missed checks')])] },
    { id: 'goals', label: 'Goals', c: 'var(--ljr-0-icon)', icon: 'goals', tabs: [
      tab('Ideas', [pg('Ideas', 'ideas'), pg('In progress'), pg('Library')]),
      tab('Actions', [pg('Next steps')]),
      tab('Plans', [pg('Plans')])] },
    { id: 'rules', label: 'Rules', c: 'var(--ljr-2-icon)', icon: 'rules', tabs: [
      tab('Licence', [pg('Licences')]),
      tab('Limits', [pg('Rules'), cd('Limits', 'rules'), pg('Over limit steps')]),
      tab('Issues', [pg('Not met', 'compliance')])] },
    { id: 'sops', label: 'SOPs', c: 'var(--ljr-3-icon)', icon: 'sops', tabs: [
      tab('Steps', [pg('SOPs', 'sops'), pg('Drafts'), pg('Templates')]),
      tab('Signed', [pg('Read and signed'), pg('Competent')]),
      tab('Schedule', [pg('Tasks'), pg('Groups'), pg('Forms'), cd('Check points', 'checks')])] },
    { id: 'tasks', label: 'Tasks', c: 'var(--ljr-4-icon)', icon: 'tasks', tabs: [
      tab('Due', [pg('', 'work'), pg('Late'), pg('Today'), pg('This week'), pg('Concerns')]),
      tab('Lists', [pg('', 'round'), pg('Socialisation', 'soc'), pg('All tasks')]),
      tab('Calendar', [pg('Month'), pg('Year'), pg('History')]),
      tab('Gaps', [pg('Missed'), pg('To confirm')]),
      tab('Rota', [pg('Week', 'rota'), pg('My shifts'), pg('Time off'), pg('Requests'), pg('Cover')])] },
    { id: 'records', label: 'Records', c: 'var(--ljr-5-icon)', icon: 'records', tabs: [
      tab('@animals', [pg('@animals', 'dogs'), pg('@group', 'litters'), pg('Weights'), pg('Vaccinations'), pg('Test results'), pg('Birth log'), pg('Family tree'), pg('Visits'), pg('Stock'), pg('Prescriptions')]),
      tab('Site', [pg('Areas', 'areas'), pg('Temperatures', 'temps'), pg('Archive', '', './history-archive.html'), pg('Incidents')]),
      tab('People', [pg('Staff', 'staff'), pg('Visitors'), pg('Sign-in')]),
      tab('Money', [pg('Money', 'money'), pg('Tax dates'), pg('VAT'), pg('Enquiries', 'enquiries'), pg('Buyers', 'buyers'), pg('Sales'), pg('Listings'), pg('Labels')]),
      tab('Scores', [pg('Scores', 'breed'), pg('History'), pg('Versions'), pg('Age groups')])] },
    { id: 'evidence', label: 'Evidence', c: 'var(--ljr-6-icon)', icon: 'evidence', tabs: [
      tab('Photos', [pg('Photos'), pg('To check')]),
      tab('Files', [pg('Files'), pg('Upload links'), pg('Documents')]),
      tab('Certificates', [pg('Dated items', 'items'), pg('Inspections'), pg('Findings')]),
      tab('Inspector', [cd('Links', 'inspect'), cd('Access', 'visits'), pg('Rehearsal'), pg('On a date')]),
      tab('Proof', [pg('Proof page'), pg('Strength')])] },
    { id: 'reports', label: 'Reports', c: 'var(--ljr-7-icon)', icon: 'reports', tabs: [
      tab('Tasks', [pg('Due list'), pg('Year grid'), pg('Yearly', 'yearly')]),
      tab('Sheets', [pg('By area')]),
      tab('Exports', [pg('Room year'), pg('Registers'), pg('Medicines')]),
      tab('Saved', [pg('Saved'), pg('New report')])] },
    { id: 'settings', label: 'Settings', c: 'var(--ink)', icon: 'settings', tabs: [
      tab('People', [pg('', 'admin'), cd('Staff', 'staff'), cd('Visitors', 'visitor'), cd('Who sees what', 'map'), pg('Access')]),
      tab('Devices', [cd('Codes', 'codes'), pg('Vault'), cd('Set up device', 'phone'), cd('This device', 'saving'), cd('Lost device', 'lost')]),
      tab('Setup', [cd('Display', 'display'), cd('Features', 'features'), cd('Menu', 'menu'), pg('Packs'), pg('First set-up')]),
      tab('Data', [pg('Import and export', 'imports'), cd('Records kept', 'records'), cd('Health', 'health'), pg('Tables', 'shape'), pg('Sensor files')]),
      tab('Cards', [pg('Print cards', 'qrprint'), pg('Sizes'), cd('Other cards', 'print'), pg('Code kinds'), pg('Reprint')])] }
  ];
  HEADINGS.forEach(function (h) { h.views = []; h.tabs.forEach(function (t) { t.pages.forEach(function (p) { if (p.v && !p.card && h.views.indexOf(p.v) < 0) h.views.push(p.v); }); }); });
  var EXTRA = { money: { label: 'Money' }, ideas: { label: 'Ideas' }, shape: { label: 'Table map' }, buyers: { label: 'Buyers' } };
  function view(v) { return root.HubNav.VIEWS[v] || EXTRA[v]; }
  var SIDE = ['goals', 'rules', 'sops', 'tasks', 'records', 'evidence', 'reports'];
  var BAR_START = ['tasks', 'records', 'evidence', 'reports'];
  var BAR_MAX = 4;
  var P = {
    main: '<path class="fr-s" d="M4 11l8-7 8 7v9H4z"/><path class="fr-d" d="M10 20v-5h4v5"/>',
    goals: '<circle class="fr-s" cx="12" cy="12" r="9"/><circle class="fr-d" cx="12" cy="12" r="5"/><circle class="fr-d" cx="12" cy="12" r="1"/>',
    rules: '<path class="fr-s" d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
    sops: '<path class="fr-s" d="M7 3h7l4 4v14H7z"/><path class="fr-d" d="M10 12h5M10 16h5"/>',
    tasks: '<rect class="fr-s" x="4" y="4" width="16" height="16" rx="3"/><path class="fr-d" d="M8.5 12.5l2.5 2.5 4.5-5.5"/>',
    records: '<path class="fr-s" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    evidence: '<path class="fr-s" d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle class="fr-d" cx="12" cy="13" r="3.5"/>',
    reports: '<rect class="fr-s" x="4" y="11" width="4" height="9" rx="1"/><rect class="fr-s" x="10" y="4" width="4" height="16" rx="1"/><rect class="fr-s" x="16" y="14" width="4" height="6" rx="1"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle class="fr-s" cx="16" cy="7" r="2"/><circle class="fr-s" cx="8" cy="17" r="2"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    warn: '<path d="M12 4 3 20h18z"/><path d="M12 10v4M12 17h.01"/>',
    out: '<path d="M14 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h9"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };
  function svg(k) { return '<svg class="fr-i" viewBox="0 0 24 24" aria-hidden="true">' + P[k] + '</svg>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function heading(id) { for (var i = 0; i < HEADINGS.length; i++) if (HEADINGS[i].id === id) return HEADINGS[i]; return null; }
  function headingOf(view) { var c = view === 'admin' ? ((root.FrameView && root.FrameView._card) || '') : '', i; if (c) for (i = 0; i < HEADINGS.length; i++) if (HEADINGS[i].tabs.some(function (t) { return t.pages.some(function (p) { return p.card === c; }); })) return HEADINGS[i]; for (i = 0; i < HEADINGS.length; i++) if (HEADINGS[i].views.indexOf(view) >= 0) return HEADINGS[i]; return null; }
  function live(h, has) { return h.views.filter(function (v) { return view(v) && has(v); }); }
  function label(v) { return (view(v) || {}).label || v; }
  function word(t, o) { var w = (o && o.words) || {}; return t === '@animals' ? (w.animals || 'Animals') : t === '@group' ? (w.litters || 'Groups') : t; }
  function pageOn(p, has) { return p.href ? true : !!(p.v && view(p.v) && has(p.v)); }
  function tabOn(t, has) { return t.pages.some(function (p) { return pageOn(p, has); }); }
  function openCard() { return (root.AdminView && root.AdminView._state && root.AdminView._state.open) || (root.FrameView && root.FrameView._card) || ''; }
  function isCur(p, cur) { return p.v === cur && (!p.card || p.card === openCard()); }
  function tabOf(h, cur) { var c = openCard(), i; if (cur === 'admin' && c) for (i = 0; i < h.tabs.length; i++) if (h.tabs[i].pages.some(function (p) { return p.card === c; })) return h.tabs[i]; for (i = 0; i < h.tabs.length; i++) if (h.tabs[i].pages.some(function (p) { return p.v === cur && !p.card; })) return h.tabs[i]; for (i = 0; i < h.tabs.length; i++) if (h.tabs[i].pages.some(function (p) { return p.v === cur; })) return h.tabs[i]; return null; }
  function href(p) { if (p.href) return p.href; var v = view(p.v) || {}; return typeof v.href === 'function' ? v.href() : (v.href || ''); }
  function count(n, late) { return n ? '<span class="fr-ct' + (late ? ' late' : '') + '">' + esc(n) + '</span>' : ''; }
  function sum(h, o) { var c = o.heads && o.heads[h.id]; return c ? [+c.n || 0, !!c.late] : [0, false]; }
  function on(o) {
    var rows = (o && o.rows) || [], iso = String((o && o.iso) || '').slice(0, 10), best = null;
    rows.forEach(function (r) {
      if (String(r && r.rule_key || '') !== 'nav.frame') return;
      var f = String(r.effective_from || '').slice(0, 10), t = String(r.to_date || '').slice(0, 10);
      if (!f || (iso && (f > iso || (t && iso > t)))) return;
      if (!best || best.f <= f) best = { f: f, v: String(r.value || '') };
    });
    return !!best && best.v === '1';
  }
  var OLD = { compliance: 'rules', money: 'records', ops: 'records', people: 'records', sales: 'records', ideas: 'goals' };
  function rowsAt(o, pre) {
    var iso = String((o && o.iso) || '').slice(0, 10), got = {};
    ((o && o.rows) || []).forEach(function (r) {
      var k = String(r && r.rule_key || '');
      if (k.indexOf(pre) !== 0) return;
      var f = String(r.effective_from || '').slice(0, 10), t = String(r.to_date || '').slice(0, 10), id = k.slice(pre.length);
      if (!f || (iso && (f > iso || (t && iso > t))) || !/^\d+$/.test(String(r.value || ''))) return;
      if (!got[id] || got[id].f <= f) got[id] = { f: f, v: parseInt(r.value, 10) };
    });
    return Object.keys(got).filter(function (id) { return got[id].v >= 1; }).sort(function (a, b) { return got[a].v - got[b].v; });
  }
  function bar(o) {
    var role = (o && o.role) || 'OWNER', person = o && o.person, ids = [];
    var keep = function (list) { var out = []; list.forEach(function (id) { if (SIDE.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id); }); return out; };
    if (person) ids = keep(rowsAt(o, 'nav.bar.person.' + person + '.'));
    if (!ids.length && person) ids = keep(rowsAt(o, 'nav.tab.person.' + person + '.').map(function (id) { return OLD[id]; }));
    if (!ids.length) ids = keep(rowsAt(o, 'nav.bar.' + role + '.'));
    return (ids.length ? ids : BAR_START).slice(0, BAR_MAX);
  }
  function go(h, has, first) { var l = live(h, has); if (first && first[h.id] && l.indexOf(first[h.id]) >= 0) return first[h.id]; for (var i = 0; i < h.tabs.length; i++) for (var k = 0; k < h.tabs[i].pages.length; k++) { var p = h.tabs[i].pages[k]; if (p.v && !p.card && pageOn(p, has)) return p.v; } return l[0] || ''; }
  function side(o) {
    var has = o.has || function () { return true; };
    return SIDE.map(heading).filter(function (h) { return live(h, has).length; }).map(function (h) {
      var s = sum(h, o);
      return '<button type="button" class="fr-nav" data-go="' + esc(go(h, has, o.first)) + '" data-heading="' + h.id + '" style="--fc:' + h.c + '">' + svg(h.icon) + '<span class="fr-w">' + esc(h.label) + count(s[0], s[1]) + '</span></button>';
    }).join('');
  }
  function bottom(o) {
    var has = o.has || function () { return true; };
    var ids = ['main'].concat(bar(o)).map(heading).filter(function (h) { return live(h, has).length; });
    return '<div class="fr-menu">' + ids.map(function (h) {
      var s = sum(h, o);
      return '<button type="button" class="fr-tab" data-go="' + esc(go(h, has, o.first)) + '" data-heading="' + h.id + '" style="--fc:' + h.c + '">' + svg(h.icon) + '<span class="fr-w">' + esc(h.label) + count(s[0], s[1]) + '</span><u class="bar" aria-hidden="true"></u></button>';
    }).join('') + '</div>';
  }
  function link(cls, lab, p, cur, cnt) {
    var a = ' class="' + cls + '"' + (cur ? ' aria-current="page"' : ''), inner = '<span class="fr-w">' + esc(lab) + cnt + '</span>', u = href(p);
    return u ? '<a' + a + ' href="' + esc(u) + '">' + inner + '</a>' : '<button type="button"' + a + ' data-go="' + esc(p.v) + '"' + (p.card ? (p.card === 'map' || p.card === 'menu' ? '' : ' data-adm-pre="' + esc(p.card) + '"') + ' data-frame-card="' + esc(p.card) + '"' : '') + '>' + inner + '</button>';
  }
  function chips(o) {
    var has = o.has || function () { return true; }, h = o.current ? headingOf(o.current) : null;
    if (!h) return '';
    var tabs = h.tabs.filter(function (t) { return tabOn(t, has); }), cur = tabOf(h, o.current);
    var row = tabs.length < 2 ? '' : '<div class="fr-subs">' + tabs.map(function (t) {
      var first = t.pages.filter(function (p) { return pageOn(p, has); })[0], n = 0, late = false;
      t.pages.forEach(function (p) { var c = +(o.counts && o.counts[p.v]) || 0; n += c; if (c && o.late && o.late[p.v]) late = true; });
      return link('fr-sub', t.label ? word(t.label, o) : label(t.view), first, t === cur, count(n, late));
    }).join('') + '</div>';
    var pages = cur ? cur.pages.filter(function (p) { return p.label && pageOn(p, has); }) : [];
    var all = cur ? cur.pages.filter(function (p) { return pageOn(p, has); }).length : 0;
    var prow = all < 2 || !pages.length ? '' : '<div class="fr-pages">' + pages.map(function (p) {
      return link('fr-page', word(p.label, o), p, isCur(p, o.current), count(o.counts && o.counts[p.v], o.late && o.late[p.v]));
    }).join('') + '</div>';
    return row + prow;
  }
  function table(o) {
    var has = (o && o.has) || function () { return true; }, out = [];
    HEADINGS.forEach(function (h) { h.tabs.forEach(function (t) { t.pages.forEach(function (p) {
      out.push([h.label, t.label ? word(t.label, o) : label(t.view), p.label ? word(p.label, o) : '(opens)', p.href ? p.href : p.card ? 'card ' + p.card + ' on Settings' : p.v ? (pageOn(p, has) ? p.v : p.v + ' (off here)') : 'no page yet']);
    }); }); });
    return out;
  }
  function top() {
    return '<button type="button" class="btn house-ib fr-burger" data-frame-menu aria-label="Menu" aria-expanded="false" aria-controls="framePanel">' + svg('menu') + '</button>'
      + '<span class="fr-tile" aria-hidden="true"><i></i></span>';
  }
  function tools(o) {
    var n = o.needs || 0;
    return '<span class="fr-sv" role="status" data-frame-saved>' + esc(o.saved || '') + '</span>'
      + '<button type="button" class="btn house-ib fr-needs" data-go="map" aria-label="' + esc('Needs you' + (n ? ', ' + n : '')) + '">' + svg('warn') + count(n, o.needsLate) + '</button>'
      + '<button type="button" class="btn house-ib fr-set" data-go="admin" data-heading="settings" aria-label="Settings">' + svg('gear') + '</button>'
      + '<button type="button" class="btn house-ib fr-out" data-signout="1" aria-label="Log out">' + svg('out') + '</button>';
  }
  function mark(view) {
    var h = headingOf(view), doc = root.document;
    Array.prototype.forEach.call(doc.querySelectorAll('[data-heading]'), function (b) {
      if (h && b.getAttribute('data-heading') === h.id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  function panel(open) {
    var doc = root.document, p = doc.getElementById('framePanel'), b = doc.querySelector('[data-frame-menu]');
    if (!p) return;
    p.hidden = !open;
    if (b) b.setAttribute('aria-expanded', String(!!open));
    if (open) { var f = p.querySelector('[aria-current]') || p.querySelector('button'); if (f) f.focus(); } else if (b) b.focus();
  }
  if (root.document) {
    root.document.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('[data-frame-menu]')) { var p = root.document.getElementById('framePanel'); panel(p && p.hidden); return; }
      if (t.closest && t.closest('[data-frame-shut]')) { panel(false); return; }
      if (t.closest && t.closest('#framePanel [data-go]')) panel(false);
      var fc = t.closest && t.closest('[data-frame-card]');
      if (!fc && t.closest && t.closest('[data-go]') && root.FrameView) root.FrameView._card = '';
      if (fc) { var k = fc.getAttribute('data-frame-card'); root.FrameView._card = k; if (k !== 'map' && k !== 'menu' && root.AdminView && root.AdminView._state) { root.AdminView._state.open = k; root.AdminView._state.qr = false; } var n = 0, tick = function () { var el = root.document.getElementById(k === 'map' ? 'admMap' : k === 'menu' ? 'navMenu' : 'adm-' + k); if (el) { if (el.tagName === 'DETAILS' || el.querySelector('details')) { var d = el.tagName === 'DETAILS' ? el : el.querySelector('details'); d.open = true; } el.scrollIntoView({ block: 'start' }); } else if (n++ < 40) setTimeout(tick, 50); }; setTimeout(tick, 0); }
    });
    root.document.addEventListener('keydown', function (e) {
      var p = root.document.getElementById('framePanel');
      if (!p || p.hidden) return;
      if (e.key === 'Escape') { panel(false); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(p.querySelectorAll('button, a[href]'), function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      var a = root.document.activeElement, first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (a === first || !p.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !p.contains(a))) { e.preventDefault(); first.focus(); }
    });
  }
  root.FrameView = { HEADINGS: HEADINGS, table: table, on: on, bar: bar, side: side, bottom: bottom, chips: chips, top: top, tools: tools, mark: mark, panel: panel, headingOf: headingOf };
})(typeof window !== 'undefined' ? window : this);
