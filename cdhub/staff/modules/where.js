/* "Where is everyone?": the daily check, using the existing screen. */
StaffPage.register({ id: 'where', title: 'Where', icon: StaffPage.ctx.icons.dogs, order: 30, open: function (host, c) {
  host.textContent = 'Loading...';
  Promise.all([c.data(), c.readOptional('area_capacity')]).then(function (x) {
    var d = x[0], cap = x[1];
    host.textContent = '';
    if (!d.ok) { host.appendChild(c.h('p', { class: 'msg bad', text: d.message })); return; }
    BLDScreens.locationConfirm(host, { save: c.save, dogs: d.dogs, areas: sleepingRooms(d.areas, cap, c.today()), skipped: d.skipped, offSite: true,
      onMoved: function (id, to) { if (c.noteMove) c.noteMove(to ? { id: 'local-' + Date.now() + '-' + id, subject_id: id, area_id: to, moved_in: c.today() } : { id: 'local-' + Date.now() + '-' + id, subject_id: id, off_site_kind: 'temporary', moved_in: c.today() }); } });
    findDog(host, c);
    findArea(host, c, d);
  });
} });

/* Find a dog (the owner 22 Nov 2026: "otherwise can't find them easily"). Typing shows only the dogs whose name holds the text,
   any case, anywhere in the name, each with its room as before. Clear shows them all again. Only hides cards on this
   phone: nothing is saved or read. While a search is on, "All the rest unmoved" is hidden, because it confirms every dog,
   including the ones the search hides; it comes back when the search is cleared. */
function findDog(host, c) {
  var cards = host.querySelector('.bs-cards');
  if (!cards || !cards.querySelector('[data-dog]')) return;   // no dogs: nothing to find
  var input = c.h('input', { class: 'inp', type: 'search', id: 'where-find', 'aria-label': 'Find a dog', placeholder: 'Find a dog',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', style: 'font-size:16px;min-height:48px;width:100%' });
  var clearBtn = c.h('button', { class: 'btn quiet', type: 'button', 'data-where-clear': '1', text: 'Clear', hidden: true, style: 'display:none' });
  var none = c.h('p', { class: 'sub', id: 'where-none', role: 'status', 'aria-live': 'polite', hidden: true });
  cards.parentNode.insertBefore(c.h('div', { class: 'where-find' }, [input, clearBtn, none]), cards);
  function run() {
    var raw = input.value, q = raw.trim().toLowerCase(), shown = 0;
    Array.prototype.forEach.call(cards.querySelectorAll('[data-dog]'), function (card) {
      var n = card.querySelector('.bs-dog-name'), on = !q || (n ? n.textContent : '').toLowerCase().indexOf(q) >= 0;
      card.hidden = !on; if (on) shown++;
    });
    var awayH = cards.querySelector('.bs-away-h');
    if (awayH) awayH.hidden = !!q && !cards.querySelector('.bs-away[data-dog]:not([hidden])');
    none.hidden = !q || shown > 0;
    none.textContent = q && !shown ? "No dog called '" + raw.trim() + "'" : '';
    clearBtn.hidden = !q; clearBtn.style.display = q ? '' : 'none';   // .btn sets display, so hidden alone would not hide it
    var rest = host.querySelector('.bs-sticky'); if (rest) rest.hidden = !!q;
  }
  input.addEventListener('input', run);
  clearBtn.addEventListener('click', function () { input.value = ''; run(); input.focus(); });
}

/* Only sleeping rooms are offered (the owner 12 Nov 2026: "only the rooms on the new cabin list ... not play areas or fields or
   corridors"): a room is offered when it has room-limit rows (BLD-area_capacity) in force today. Read from rows, no list here.
   If the limits cannot be read, every room that takes dogs is offered, rather than none. */
function sleepingRooms(areas, cap, today) {
  if (!cap || !cap.ok || !cap.rows || !cap.rows.length || typeof BLDCapacity === 'undefined') return areas;
  var has = {};
  BLDCapacity.inForce(cap.rows, today, 'from_date').forEach(function (r) { has[r.area_id] = true; });
  return areas.filter(function (a) { return has[a.id]; });
}

/* Find an area (the owner 29 Nov 2026: "Where" both ways). Pick a room: it lists the dogs in it today, each with chip and
   size, and checks the room's floor area against the owner's space rules by the one shared helper (staff/lib/capacity.js
   spaceNeed, also on the print "Areas and dogs"): OK, Over, or Not known with the reason. Nothing is guessed or saved.
   The lists it needs (chips, weights, owner rules, flap settings, litters) are read only when a room is picked. */
function findArea(host, c, d) {
  var areas = (d.areas || []).filter(function (a) { return a.dogs !== false && !/^ZZ_/.test(a.label || ''); });
  if (!areas.length || typeof BLDCapacity === 'undefined' || !BLDCapacity.spaceNeed) return;
  var pick = c.h('select', { class: 'inp', id: 'where-area', 'aria-label': 'Find an area', style: 'font-size:16px;min-height:48px;width:100%' },
    [c.h('option', { value: '', text: 'Find an area' })].concat(areas.map(function (a) { return c.h('option', { value: a.id, text: a.label }); })));
  var out = c.h('div', { 'data-where-area-out': '', role: 'status', 'aria-live': 'polite' });
  var box = c.h('div', { class: 'where-area' }, [pick, out]), find = host.querySelector('.where-find'), cards = host.querySelector('.bs-cards');
  if (find && find.parentNode) find.parentNode.insertBefore(box, find.nextSibling);
  else if (cards && cards.parentNode) cards.parentNode.insertBefore(box, cards);
  else host.appendChild(box);
  var extra = null;
  function lists() {
    extra = extra || Promise.all(['microchip', 'weight', 'breeding_rule', 'area_access', 'litter'].map(function (k) { return c.readOptional(k); }))
      .then(function (v) { return { chip: v[0].rows || [], weight: v[1].rows || [], rules: v[2].rows || [], access: v[3].rows || [], litter: v[4].rows || [] }; });
    return extra;
  }
  pick.addEventListener('change', function () {
    var id = pick.value; out.textContent = '';
    if (!id) return;
    out.appendChild(c.h('p', { class: 'sub', text: 'Loading...' }));
    lists().then(function (x) {
      if (pick.value !== id) return;
      out.textContent = '';
      out.appendChild(areaCard(c, d, id, x));
    });
  });
}
function areaCard(c, d, id, x) {
  var day = c.today(), raw = d.raw || {}, row = (raw.area || []).filter(function (a) { return a.id === id; })[0] || {};
  var area = (d.areas || []).filter(function (a) { return a.id === id; })[0] || { label: row.code || id };
  var subj = {}; (raw.subject || []).forEach(function (s) { subj[s.id] = s; });
  var damOf = {}; x.litter.forEach(function (l) { damOf[l.id] = l.dam_subject_id; });
  var labels = BLDCapacity.sizeLabels(x.rules, day);
  var dogs = (d.dogs || []).filter(function (g) { return g.areaId === id && !g.away && !g.out; });
  var rows = dogs.map(function (g) {
    var s = subj[g.id] || {}, w = null, chip = '';
    x.weight.forEach(function (r) { if (r.subject_id === g.id && !isNaN(parseFloat(r.weight_kg)) && (!w || String(r.performed_on || '') >= String(w.performed_on || ''))) w = r; });
    x.chip.forEach(function (r) { if (r.subject_id === g.id && r.chip_number) chip = String(r.chip_number).replace(/\s+/g, '').replace(/(\d{3})(?=\d)/g, '$1 '); });
    var size = BLDCapacity.sizeForDog({ id: g.id, kg: w ? w.weight_kg : null, sizeText: s.size_band, rules: x.rules, today: day }).size;
    return { id: g.id, name: s.name || g.label, chip: chip, size: size, damId: damOf[s.birth_litter_id] || '' };
  });
  var acc = BLDCapacity.accessOn(x.access, id, day);
  var r = BLDCapacity.spaceNeed({ m2: row.area_value, unit: row.area_unit_id, space: BLDCapacity.spaceRules(x.rules, day), access: acc, dogs: rows });
  var m2 = function (v) { return v == null ? '' : String(Math.round(v * 100) / 100) + ' m²'; };
  var verdict = r.status === 'ok' ? 'OK' : r.status === 'over' ? 'Over' : /^no space rule for /.test(r.why || '') ? 'No space rule set for this mix.' : 'Not known: ' + r.why;
  return c.h('div', { class: 'card', 'data-where-area': id, 'data-status': r.status }, [
    c.h('div', { class: 'nm', text: area.label }),
    c.h('p', { class: 'sub', 'data-k': 'space', text: 'Floor ' + (m2(r.floor_m2) || 'not set') + ' · Needed ' + (r.need_m2 != null ? m2(r.need_m2) : 'not known') + ' · ' + verdict }),
    rows.length ? c.h('ul', { class: 'where-area-dogs' }, rows.map(function (g) {
      return c.h('li', { 'data-where-dog': g.id }, [c.h('b', { text: g.name }), ' · Chip ' + (g.chip || 'not recorded') + ' · ' + (g.size ? labels[g.size] || g.size : 'size not set')]);
    })) : c.h('p', { class: 'sub', text: 'No dogs here today.' })]);
}
