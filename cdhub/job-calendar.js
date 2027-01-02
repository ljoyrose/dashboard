/*!
 * BLDJobCal - one month calendar per daily job (the owner 17 Nov 2026: "make a calendar view which will help the user, simple
 * to use and log all done so staff or user say done then it shows as green"). The same look as the Temperatures page:
 * green with a tick = done that day, orange frame = missed, part done = orange frame with how many. Which jobs have a
 * calendar, and in what order, is the owner's: rows compliance.calendar.<type_key> (value = place 1, 2, 3...; 0 or off =
 * hidden), dated by effective_from. No rows = the starter list. Nothing here names a job beyond that starter list.
 * Needs BLDDue. Reads and draws only; the page saves.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'));
  else root.BLDJobCal = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  /* species words from the hub page (spW, spMany in index.html); neutral words without them */
  function sp() { var o = (typeof spW === 'function' ? spW('common_name', 'animal') : 'animal').toLowerCase(), m = typeof spMany === 'function' ? spMany() : 'Animals';
    return { one: o, a: (/^[aeiou]/.test(o) ? 'an ' : 'a ') + o, many: m.toLowerCase(), Many: m }; }
  var Show = (typeof module === 'object' && module.exports) ? require('./staff/lib/show-note.js') : ((typeof self !== 'undefined' && self.BLDShowNote) || { human: function (s) { return String(s || ''); } });
  var Groups = (typeof module === 'object' && module.exports) ? require('./due-groups.js') : ((typeof self !== 'undefined' && self.BLDDueGroups) || null);
  var Occ = (typeof module === 'object' && module.exports) ? require('./staff/lib/occupancy.js') : ((typeof self !== 'undefined' && self.BLDOccupancy) || null);
  var Plain = (typeof module === 'object' && module.exports) ? require('./staff/lib/plain.js') : ((typeof BLDPlain !== 'undefined') ? BLDPlain : { plain: function (s) { return String(s == null ? '' : s); } });

  /* the stop-gap until the owner has calendar rows (17 Nov 2026: health checks, bowls washed, site cleaned).
     Bedding and Toys stay on the list even when the owner has chosen the other cards, unless a row turns them off. */
  var STARTER = ['health_check_all', 'food_bowls', 'water_bowls', 'whole_site_clean', 'bedding', 'toys'];
  var ALWAYS = ['bedding', 'toys'];
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SKIP = { not_done: 1, note: 1, part_done: 1 };

  function inForce(r, day) { return r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day); }

  /** The type_keys to draw, in the owner's order. */
  function chosen(v) {
    var best = {};
    (v.rules || []).forEach(function (r) {
      var m = /^compliance\.calendar\.(.+)$/.exec(String(r.rule_key || ''));
      if (m && inForce(r, v.today) && (!best[m[1]] || r.effective_from > best[m[1]].effective_from)) best[m[1]] = r;
    });
    var keys = Object.keys(best);
    var on = !keys.length ? STARTER.filter(function (k) { return !!typeOf(v, k); })
      : keys.map(function (k) { return { k: k, n: parseInt(best[k].value, 10) }; })
        .filter(function (x) { return x.n > 0 && typeOf(v, x.k); })
        .sort(function (a, b) { return a.n - b.n; }).map(function (x) { return x.k; });
    ALWAYS.forEach(function (k) {
      if (on.indexOf(k) >= 0) return;
      if (best[k] && !(parseInt(best[k].value, 10) > 0)) return;   // the owner turned this card off
      if (typeOf(v, k)) on.push(k);
    });
    return on;
  }

  /** Every check_type row of this job, including a later copy with another type_key or a -2 id. */
  function familyFor(v, key) {
    var hit = null;
    (Due.families ? Due.families(v.types || []) : []).forEach(function (g) {
      if (g.some(function (r) { return r.type_key === key || Due.canonKey(r.type_key) === Due.canonKey(key); })) hit = g;
    });
    return hit || [];
  }

  /** The row a new save uses: the original of the family, not a later copy. One type_key still uses its newest row. */
  function typeOf(v, key) {
    var main = Due.mainOf ? Due.mainOf(familyFor(v, key), v.today) : null;
    if (main) return String(main.active).toLowerCase() !== 'false' ? main : null;
    var best = null;
    (v.types || []).forEach(function (r) { if (r.type_key === key && r.effective_from && r.effective_from <= v.today && (!best || r.effective_from > best.effective_from)) best = r; });
    return best && String(best.active).toLowerCase() !== 'false' ? best : null;
  }
  /* the newest row of a key in force today: its every_days is the job's interval now */
  function newestOf(v, key) {
    var best = null;
    (v.types || []).forEach(function (r) { if (r.type_key === key && r.effective_from && r.effective_from <= v.today && (!best || r.effective_from >= best.effective_from)) best = r; });
    return best || typeOf(v, key);
  }
  /** A job counted every day: every_days 1, a job of The round, or its own job.times_per_day.<key> rule above 1.
      Any other job (weekly, monthly, as needed) is never in All done and never missed on a day with no record. */
  function isDaily(v, key) {
    var t = newestOf(v, key); if (!t) return false;
    if (Due.everyDays(t.every_days) === 1 || Due.isRound(t.type_key)) return true;
    var s = settingOf(v, key);
    if (s && Due.everyDays(s.every_days) === 1) return true;   // a check setting row made it daily (more often is allowed)
    return parseInt(Due.ruleValue(v.rules || [], 'job.times_per_day.' + key, v.today), 10) > 1;
  }
  /** The check_setting row in force today for a job (the latest from_date started, to_date not passed), or null. */
  function settingOf(v, key) {
    var best = null;
    (v.settings || []).forEach(function (r) {
      if (String(r.type_key || '') !== key || !r.from_date || r.from_date > v.today || (r.to_date && r.to_date < v.today)) return;
      if (!best || String(r.from_date) >= String(best.from_date)) best = r;
    });
    return best;
  }
  /** Every daily job in force today, the compliance.calendar order first, then the rest by label. Jobs of The round,
      item jobs and jobs that only happen when something happens are never here. */
  function dailyKeys(v) {
    var first = chosen(v).filter(function (k) { return isDaily(v, k); }), seen = {}, rest = [];
    first.forEach(function (k) { seen[k] = 1; });
    (Due.jobsInForce ? Due.jobsInForce(v.types || [], v.today) : []).forEach(function (t) {
      var k = String(t.type_key || '');
      if (!k || seen[k] || k.indexOf('round.') === 0 || t.target === 'item' || t.target === 'optional') return;
      seen[k] = 1;
      if (isDaily(v, k)) rest.push(t);
    });
    rest.sort(function (a, b) { return String(a.label || a.type_key).localeCompare(String(b.label || b.type_key)); });
    return first.concat(rest.map(function (t) { return t.type_key; }));
  }
  /** job.all_done.<type_key> (dated): off leaves the job out of All done today; no row = on. */
  function allDoneOn(v, key) {
    return String(Due.ruleValue(v.rules || [], 'job.all_done.' + key, v.today) || '').trim().toLowerCase() !== 'off';
  }
  var MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* day and short month, with the year when it is not this year */
  function shortDay(iso, today) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return '';
    return (+m[3]) + ' ' + MON3[+m[2] - 1] + (m[1] !== String(today || '').slice(0, 4) ? ' ' + m[1] : '');
  }
  /** A job that is not daily: {asNeeded, status (late, today, never, ok, as_needed), last, next, text}. */
  function apart(v, key) {
    var t = newestOf(v, key); if (!t) return null;
    var every = Due.everyDays(t.every_days), d = days(v, key), last = '';
    Object.keys(d).forEach(function (iso) { if (iso <= v.today && iso > last) last = iso; });
    if (!every) return { asNeeded: true, status: 'as_needed', last: last, next: '', text: 'as needed · ' + (last ? 'last ' + shortDay(last, v.today) : 'none recorded') };
    var next = last ? addDays(last, every) : '';
    var status = !last ? 'never' : next < v.today ? 'late' : next === v.today ? 'today' : 'ok';
    var late = status === 'late' ? Math.round((Date.parse(v.today + 'T12:00:00Z') - Date.parse(next + 'T12:00:00Z')) / 86400000) : 0;
    var text = status === 'never' ? 'Never recorded' : status === 'today' ? 'Due today'
      : status === 'late' ? Due.lateText({ status: 'late', days_late: late, next_due: next, last_done: last }, v.today) : 'next ' + shortDay(next, v.today);
    return { asNeeded: false, status: status, last: last, next: next, text: text, every: every, daysLate: late };
  }

  /** London day -> {dogs:{id:1}, n, lines:[{by, at}]} for every done record of this job (all its versions and copies).
      A round row counts each dog in covered_ids. A dog marked not here, not done or missed on that row does not count. */
  /* Doses count for the jobs kept in BLD-dispense (3 Dec 2026: a wormer given on the dog card ticks the parasites job): each live
     dose (Due.ownRows: not replaced, removed, not given or a copy of a job record) is one record of that job for its dog, on the
     day given. v.records.dispense (or v.dispense) holds the rows; none = the job records only, as before. Cached per rows. */
  var OWN = { src: null, n: -1, types: null, logs: null, ln: -1, links: null, kn: -1, out: null };
  function withDoses(v) {
    var logs = v.logs || [], disp = (v.records && v.records.dispense) || v.dispense || [], links = (v.records && v.records.links) || v.links || [];
    if (!disp.length || !Due.ownRows) return logs;
    if (OWN.src === disp && OWN.n === disp.length && OWN.types === v.types && OWN.logs === logs && OWN.ln === logs.length && OWN.links === links && OWN.kn === links.length) return OWN.out;
    var extra = [], seen = {};
    (v.types || []).forEach(function (t) {
      var table = t && Due.ownKey(t); if ((table !== 'dispense' && table !== 'parasites') || seen[t.type_key]) return; seen[t.type_key] = 1;
      Due.ownRows({ dispense: disp, links: links }, table).forEach(function (r) {
        var d = String(r.given_on || '').slice(0, 10); if (!r.subject_id || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
        extra.push({ id: 'dose:' + (r.id || ''), check_type_id: t.id, subject_id: r.subject_id, outcome: 'ok', happened_at: d + 'T12:00:00Z',
          taken_by: r.given_by || '', note: [r.product, r.dose_volume].filter(Boolean).join(' '), how_recorded: 'dose' });
      });
    });
    OWN = { src: disp, n: disp.length, types: v.types, logs: logs, ln: logs.length, links: links, kn: links.length, out: extra.length ? logs.concat(extra) : logs };
    return OWN.out;
  }
  function days(v, key) {
    var ids = {}, replaced = {}, out = {}, logs = withDoses(v);
    var group = familyFor(v, key);
    (group.length ? group : (v.types || []).filter(function (r) { return r.type_key === key; })).forEach(function (r) { ids[r.id] = 1; });
    logs.forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = 1; });
    logs.forEach(function (l) {
      if (!ids[l.check_type_id] || replaced[l.id] || SKIP[l.outcome] || String(l.how_recorded || '') === 'owner_note') return;
      var d = Due.londonDate(l.happened_at || l.taken_at); if (!d) return;
      var x = out[d] = out[d] || { dogs: {}, dogN: {}, n: 0, lines: [], parts: {}, dogParts: {} };
      var skip = {}, part = partOf(l);
      function hit(id) { id = String(id || '').trim(); if (!id || skip[id]) return; x.dogs[id] = 1; x.dogN[id] = (x.dogN[id] || 0) + 1; if (part) (x.dogParts[id] = x.dogParts[id] || {})[part] = 1; }
      String(l.exceptions || '').split('|').forEach(function (p) { var id = String(p.split(':')[0] || '').trim(); if (id) skip[id] = 1; });
      String(l.covered_ids || '').split('|').forEach(hit);
      if (l.subject_id) hit(l.subject_id);
      if (part) x.parts[part] = 1;
      x.n++; x.lines.push({ id: l.id || '', by: Plain.plain(l.taken_by || ''), at: l.happened_at || l.taken_at || '', note: Show.human(l.note) });
    });
    return out;
  }

  /** The part of the day a row is for (time_given part:<code>), or ''. */
  function partOf(l) { var m = /^part:([a-z0-9_]{1,40})$/i.exec(String((l && l.time_given) || '').trim()); return m ? m[1].toLowerCase() : ''; }
  /** The n part codes of a job done n times a day: the parts of the day (job.day_part.<code>.at, in .sort order) when
      there are n or more, else 1..n. */
  function partCodes(v, key, iso, n) {
    var codes = {}, rules = v.rules || [];
    rules.forEach(function (r) { var m = /^job\.day_part\.([a-z0-9_]{1,40})\.at$/i.exec(String(r.rule_key || '')); if (m) codes[m[1].toLowerCase()] = 1; });
    var val = function (k) { return String(Due.ruleValue(rules, k + '.' + key, iso) || Due.ruleValue(rules, k, iso) || '').trim(); };
    var named = Object.keys(codes).filter(function (c) { return /^\d{1,2}:\d{2}$/.test(val('job.day_part.' + c + '.at')); }).map(function (c) {
      return { c: c, sort: parseFloat(val('job.day_part.' + c + '.sort')) };
    }).sort(function (a, b) { return ((isNaN(a.sort) ? 1e9 : a.sort) - (isNaN(b.sort) ? 1e9 : b.sort)) || a.c.localeCompare(b.c); }).map(function (x) { return x.c; });
    if (named.length >= n) return named.slice(0, n);
    var out = []; for (var i = 1; i <= n; i++) out.push(String(i));
    return out;
  }
  /** The parts still to do: n minus the rows already there, skipping the parts already given. */
  function partsLeft(codes, have, done) {
    var left = codes.length - done; if (left <= 0) return [];
    return codes.filter(function (c) { return !have[c]; }).slice(0, left);
  }

  /** The day the daily run starts. A gap of more than 60 days means the earlier entries did not start it
      (a paper sheet typed in months later). Days before that stay "not tracked", even if one old day has a row. */
  function trackedFrom(days) {
    var list = Object.keys(days || {}).sort();
    if (!list.length) return '';
    function num(iso) { return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000; }
    var start = list[0], prev = num(list[0]);
    for (var i = 1; i < list.length; i++) {
      var n = num(list[i]);
      if (n - prev > 60) start = list[i];
      prev = n;
    }
    return start;
  }
  function isHealth(t) {
    var k = String((t && t.type_key) || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    return k === 'healthcheckall' || k === 'healthcheck';
  }
  function ageMonths(dob, today) {
    dob = String(dob || '').slice(0, 10); today = String(today || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
    var m = (Number(today.slice(0, 4)) - Number(dob.slice(0, 4))) * 12 + (Number(today.slice(5, 7)) - Number(dob.slice(5, 7)));
    if (Number(today.slice(8, 10)) < Number(dob.slice(8, 10))) m--;
    return m < 0 ? null : m;
  }
  /** Same puppy rule as the year print: a litter pup, a Pup, or a generated "Dam x Sire 2026 - male" name. */
  function litterPup(dog, today) {
    if (!dog) return false;
    if (dog.puppy === true) return true;
    if (/^pup/i.test(String(dog.kind || ''))) return true;
    var name = String(dog.name || '');
    if (/\bx\b/i.test(name) && /\b(male|female)\b/i.test(name) && /\b20\d{2}\b/.test(name)) return true;
    if (dog.birth_litter_id || dog.birthLitter) {
      var age = ageMonths(dog.dob, today);
      if (age == null || age < 6) return true;
    }
    return false;
  }
  function wantsPups(t) {
    return /pup/i.test(String((t && t.type_key) || '') + ' ' + String((t && t.label) || '') + ' ' + String((t && t.only_groups) || ''));
  }
  /** job.count_pups.<type_key> (owner rule, value on): litter puppies count on that card while on site (the owner 1 Dec 2026:
      "puppies we check daily"). Dated by effective_from like every rule. */
  function countsPups(v, t, iso) {
    var k = String((t && t.type_key) || '');
    return ['on', 'true', 'yes', '1'].indexOf(String(Due.ruleValue(v.rules || [], 'job.count_pups.' + k, iso)).trim().toLowerCase()) >= 0;
  }
  /** Dogs a per-dog card counts on one day: on site that day, born, without litter puppies unless the check is for puppies
      or the owner's job.count_pups rule says they count. */
  function dogsOn(v, t, iso) {
    iso = iso || v.today;
    var opt = { occupancy: v.occupancy, statuses: v.statuses, rules: v.rules, settings: v.settings };
    var list = v.occupancy
      ? Due.subjectsFor(t, v.subjects || v.dogs || [], iso, opt)
      : Due.dogsFor(t, { dogs: v.dogs || [] }).filter(function (x) { return !x.dob || String(x.dob).slice(0, 10) <= iso; });
    if (!wantsPups(t) && !countsPups(v, t, iso)) list = list.filter(function (d) { return !litterPup(d, iso); });
    return list;
  }

  /** The rooms a job is limited to: its only_in_areas, else the isolation rooms for an iso_ / isolation_ job (as Due inRooms). */
  function roomsOf(v, t) {
    var only = String(t.only_in_areas || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!only.length && /^iso(lation)?_/.test(String(t.type_key || ''))) only = (v.areas || []).filter(function (a) { return /^\s*isolation\b/i.test(String(a.use || '')); }).map(function (a) { return a.id; });
    return only;
  }
  /** True when every one of those rooms is marked empty on that day (room.empty, BLDOccupancy.emptyOn; a subject there wins). */
  function allEmpty(v, rooms, iso) {
    if (!rooms.length || !Occ || !Occ.emptyOn || !v.req) return false;
    return rooms.every(function (id) { return Occ.emptyOn(id, iso, v.req, v.occupancy || null, v.rules || []); });
  }
  /** One month for one job: {key, label, ym, first, need, cells:[{iso, day, state, got, need}]}. State: done, part,
      missed, due (today, not yet), future, before (before this job's daily run: not tracked here), blank (padding). */
  function month(v, key, ym) {
    var t = typeOf(v, key); if (!t) return null;
    var daily = isDaily(v, key);
    var perDog = Due.perDogSite(t), need = perDog ? dogsOn(v, t, v.today).length : 1;
    var d = days(v, key), first = trackedFrom(d);
    var rooms = roomsOf(v, t);
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10);
    var len = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push({ state: 'blank' });
    for (var dd = 1; dd <= len; dd++) {
      var iso = ym + '-' + (dd < 10 ? '0' : '') + dd, x = d[iso], times = Due.timesPerDay(v.rules || [], key, iso, dayScope(v, t, iso));
      var mine = perDog ? dogsOn(v, t, iso) : [], want = perDog ? mine.length : times, got = 0, allow = {};
      mine.forEach(function (s) { allow[s.id] = 1; });
      if (x) {
        if (!perDog) got = x.n;
        else Object.keys(x.dogs).forEach(function (id) { if (allow[id] && x.dogN[id] >= times) got++; });
      }
      var full = want > 0 && got >= want;   // a job done n times a day is done at n rows (per dog: n rows each)
      var noneHere = perDog && v.occupancy && want === 0;
      var state = iso > v.today ? 'future' : noneHere ? ((!first || iso < first) ? 'before' : 'done') : full ? 'done' : (got || (perDog && times > 1 && x && x.n)) ? 'part' : iso === v.today ? 'due' : (!first || iso < first) ? 'before' : 'missed';
      if (!daily && (state === 'due' || state === 'missed')) state = 'off';   // not daily: a day with no record is not a miss
      if ((state === 'due' || state === 'missed') && allEmpty(v, rooms, iso)) state = 'off';   // its only rooms were marked empty that day
      cells.push({ iso: iso, day: dd, state: state, got: got, need: perDog ? want : (times > 1 ? times : 0), lines: x ? x.lines : [] });
    }
    return { key: key, label: t.label || key, ym: ym, first: first, perDog: perDog, daily: daily, vetCal: showsVet(t), need: need, typeId: t.id, cells: cells };
  }

  /** Dogs and litters in scope on one day, so a past day uses the band in force then. */
  function dayScope(v, t, iso) {
    var roster = v.subjects || v.dogs || [];
    var opt = { occupancy: v.occupancy, statuses: v.statuses, rules: v.rules, settings: v.settings };
    var dogs = t && Due.subjectsFor ? Due.subjectsFor(t, roster, iso, opt) : roster;
    var litters = (v.litters || []).filter(function (l) {
      var b = String(l.dob || l.born_on || l.born || '').slice(0, 10);
      return !b || b <= iso;
    });
    return { subjects: dogs, litters: litters, types: v.types || [] };
  }

  /** Photos and files linked to each record (link rows check_log -> files, any role, link not ended), keyed by record id.
      Same rule as the record history (its filesByLog). */
  function filesByLog(v) {
    var files = {}, out = {};
    (v.files || []).forEach(function (f) { files[f.id] = f; });
    (v.links || []).forEach(function (k) {
      if (k.from_table !== 'check_log' || k.to_table !== 'files' || (k.to_date && k.to_date <= v.today)) return;
      var f = files[k.to_id]; if (!f) return;
      var id = String(f.drive_file_id || '').trim(), u = String(f.url || '').trim(), ok = /^[A-Za-z0-9_-]{20,}$/.test(id);
      var url = /^https:\/\//i.test(u) ? u : ok ? 'https://drive.google.com/file/d/' + id + '/view' : '';
      if (url) (out[k.from_id] = out[k.from_id] || []).push({ role: String(k.role || 'file').replace(/_/g, ' '), name: f.name || '', url: url,
        photoId: ok && /^image\//.test(String(f.mime || 'image/')) ? id : '' });
    });
    return out;
  }

  /** What was recorded on one day for one job: who and when, notes, and the photos (diary pages, evidence) to open.
      A picture has no src here: the page fills it from Drive with the signed-in read (data-cal-photo-id), as for dog photos. */
  function dayHtml(v, key, iso, docs, vets) {
    var e = v.esc, c = month(v, key, iso.slice(0, 7)); if (!c) return '';
    var x = c.cells.filter(function (y) { return y.iso === iso; })[0]; if (!x) return '';
    docs = docs || filesByLog(v);
    var hm = function (at) { var d = new Date(at); return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' }); };
    var by = {}, order = [], notes = [], pics = [];
    x.lines.forEach(function (l) {
      var k = l.by || 'Not named'; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(hm(l.at));
      if (l.note) notes.push(l.note);
      (docs[l.id] || []).forEach(function (f) { if (!pics.some(function (p) { return p.url === f.url; })) pics.push(f); });
    });
    var part = x.state === 'part' && x.need ? ' (' + x.got + ' of ' + x.need + ')' : '';
    var vet = c.vetCal ? ((vets || vetByDay(v))[iso] || []) : [];
    return '<div class="jcal-day" data-jcal-detail="' + e(iso) + '"><b>' + e(v.dmy ? v.dmy(iso) : iso) + '</b> <span class="mut">' + e(WORD[x.state] || '') + part + '</span>'
      + (order.length ? '<ul>' + order.map(function (k) { var t = by[k].filter(Boolean).sort();
          return '<li>' + e(k) + (t.length ? ' · ' + e(t[0] + (t.length > 1 && t[t.length - 1] !== t[0] ? '–' + t[t.length - 1] : '')) : '') + (by[k].length > 1 ? ' · ' + by[k].length + ' records' : '') + '</li>'; }).join('') + '</ul>'
        : '<p class="mut">Nothing recorded.</p>')
      + (vet.length ? '<p data-jcal-vet><b>Vet</b></p><ul>' + vet.map(function (r) { return '<li>' + (r.id ? '<a href="#/dogs/' + e(r.id) + '" data-jcal-dog="' + e(r.id) + '">' + e(r.dog) + '</a>' : e(r.dog)) + (r.time ? ' · ' + e(r.time) : '') + (r.kind && r.kind !== 'appointment' ? ' · ' + e(r.kind) : '') + (Show.human(r.reason) ? ' · ' + e(Show.human(r.reason)) : '') + '</li>'; }).join('') + '</ul>' : '')
      + (notes.length ? '<p class="mut">' + notes.filter(function (n, i, a) { return a.indexOf(n) === i; }).map(e).join('<br>') + '</p>' : '')
      + (pics.length ? '<div class="jcal-pics">' + pics.map(function (f) {
          return '<a href="' + e(f.url) + '" target="_blank" rel="noopener noreferrer" data-jcal-photo title="' + e((typeof BLDFileName !== 'undefined' ? BLDFileName.shown(f.name) : f.name)) + '">'
            + (f.photoId ? '<img data-cal-photo-id="' + e(f.photoId) + '" alt="' + e(f.role + ': ' + f.name) + '">' : '') + '<span>' + e(f.role) + '</span></a>'; }).join('') + '</div>' : '')
      + '</div>';
  }

  /** A health-check calendar may show vet visits beside the checks. Exercise and every other card do not. */
  function showsVet(t) {
    if (!t || !Due.perDogSite(t)) return false;
    return (String(t.type_key || '') + ' ' + String(t.label || '')).toLowerCase().indexOf('health') >= 0;
  }

  /** Vet visits by day (BLD-visit rows, status done; booked ones are not shown as visits). Shown on health-check
      calendars only, so a visit never counts as a check and never appears on Exercise or any other card. */
  function vetByDay(v) {
    var out = {};
    (v.vetVisits || []).forEach(function (r) {
      var d = String(r.performed_on || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || String(r.status || '').toLowerCase() === 'booked' || String(r.status || '').toLowerCase() === 'cancelled') return;
      (out[d] = out[d] || []).push({ id: (v.dogNames || {})[r.subject_id] ? r.subject_id : '', dog: (v.dogNames || {})[r.subject_id] || r.subject_id || 'No ' + sp().one + ' on the record', time: r.start_time || '', kind: r.kind || '', reason: r.reason || '' });
    });
    return out;
  }

  var VET = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var WORD = { done: 'done', part: 'part done', missed: 'missed', due: 'due today', future: '', before: 'not tracked yet', off: '' };
  var TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>';

  /** The calendars for one month, with a "Done today" button on each job not yet done today (when the page can save). */
  function html(v, ym, canSave) {
    var e = v.esc, keys = chosen(v), docs = filesByLog(v), open = v.calOpen || {}, vets = vetByDay(v);
    var mm = parseInt(ym.slice(5, 7), 10), title = MON[mm - 1] + ' ' + ym.slice(0, 4);
    var prev = shift(ym, -1), next = shift(ym, 1), atNow = ym >= v.today.slice(0, 7);
    var h = '<section class="card jcal-wrap" id="jobCals"><div class="jcal-head"><h3>Daily records</h3><div class="jcal-nav">'
      + '<button class="btn quiet" type="button" data-jcal-month="' + prev + '" aria-label="Previous month">‹</button><b data-jcal-title>' + e(title) + '</b>'
      + '<button class="btn quiet" type="button" data-jcal-month="' + next + '" aria-label="Next month"' + (atNow ? ' disabled' : '') + '>›</button>'
      + (canSave ? '<button class="btn quiet" type="button" data-jcal-import aria-expanded="false">Import</button>' : '') + '</div>'
      + '<button type="button" class="btn" data-yp="cal">Print / PDF</button></div>'
      + (canSave ? '<div class="jcal-imp" data-jcal-imp hidden></div>' : '')
      + '<p class="mut jcal-key"><span class="jd done" data-jcal-legend="done">' + TICK + '</span> done <span class="jd part" data-jcal-legend="part"></span> part done <span class="jd missed" data-jcal-legend="missed"></span> missed'
      + (keys.some(function (k) { return showsVet(typeOf(v, k)); }) && (v.vetVisits || []).length ? ' <b class="jvet jkey">' + VET + '</b> vet visit' : '') + '</p>';
    if (!keys.length) return h + '<p class="mut">No calendars chosen. <a href="#/admin">Choose them in Settings</a>.</p></section>';
    var all = canSave ? allDoneToday(v) : null;
    if (all && (all.jobs.length || all.skipped.length)) h += '<div class="jcal-all" data-jcal-all-box>' + (all.jobs.length ? '<button class="btn" type="button" data-jcal-all>' + TICK + '<span>All done today (' + all.jobs.length + ')</span></button>' : '')
      + (all.skipped.length ? '<p class="mut" data-jcal-needs-input>' + e('Needs input: ' + all.skipped.join(', ') + '.') + '</p>' : '')
      + '<p class="mut" data-jcal-all-msg role="status" aria-live="polite"></p></div>';
    h += '<div class="jcal-grid">' + keys.map(function (k) {
      var c = month(v, k, ym); if (!c) return '';
      var today = c.cells.filter(function (x) { return x.iso === v.today; })[0];
      var doneToday = today && today.state === 'done';
      return '<div class="jcal" data-jcal="' + e(k) + '"><div class="jcal-t"><b>' + e(c.label) + '</b>'
        + (today ? (doneToday ? '<span class="jcal-ok">' + TICK + ' Done today</span>'
          : canSave ? '<button class="btn" type="button" data-jcal-done="' + e(k) + '">' + (c.perDog ? eachWord(v, k, today && today.state === 'part') : doneWord(c, today)) + '</button>' : '') : '')
        + '</div>' + (c.daily ? '' : (function (a) { return a ? '<p class="mut jcal-due" data-jcal-due="' + e(k) + '">' + e(a.text) + '</p>' : ''; }(apart(v, k))))
        + (today && !doneToday && canSave && v.evPick ? v.evPick(k) : '') + '<div class="jdays">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (w) { return '<span class="jdh">' + w + '</span>'; }).join('')
        + c.cells.map(function (x) {
          if (x.state === 'blank') return '<span class="jd blank"></span>';
          var ph = x.lines.some(function (l) { return (docs[l.id] || []).length; }), vn = c.vetCal && vets[x.iso] ? vets[x.iso].length : 0;
          var who = x.lines.length ? ' · ' + x.lines.map(function (l) { return l.by; }).filter(Boolean).filter(function (b, i, a) { return a.indexOf(b) === i; }).join(', ') : '';
          var part = x.state === 'part' && x.need ? ' (' + x.got + ' of ' + x.need + ')' : '';
          var label = (v.dmy ? v.dmy(x.iso) : x.iso) + (WORD[x.state] ? ': ' + WORD[x.state] : '') + part + who;
          if (vn) label += ' · vet: ' + vets[x.iso].map(function (r) { return r.dog; }).join(', ');
          var cls = 'jd ' + x.state + (x.iso === v.today ? ' today' : '') + (ph ? ' ph' : '') + (vn ? ' vet' : '') + (open.key === k && open.iso === x.iso ? ' open' : '');
          var face = (x.state === 'done' ? TICK : '<i>' + x.day + '</i>') + (ph ? '<b class="jcam">' + CAM + '</b>' : '') + (vn ? '<b class="jvet">' + VET + '</b>' : '');
          if (x.lines.length || vn) return '<button type="button" class="' + cls + '" data-day="' + x.iso + '" data-jcal-day="' + x.iso + '" data-jcal-key="' + e(k) + '" title="' + e(label) + '" aria-label="' + e(label + (ph ? ' · photo' : '') + '. Open') + '"'
            + (open.key === k && open.iso === x.iso ? ' aria-expanded="true"' : '') + '>' + face + '</button>';   // a day with records opens who, when, notes and photos
          return '<span class="' + cls + '" data-day="' + x.iso + '" title="' + e(label) + '" aria-label="' + e(label) + '" role="img">' + face + '</span>';   // the date in every square but a done one (its tick); part done says how many in its label
        }).join('') + '</div>' + (open.key === k && open.iso && open.iso.slice(0, 7) === ym ? dayHtml(v, k, open.iso, docs, vets) : '') + '</div>';
    }).join('') + '</div>';
    return h + '</section>';
  }
  /** The word on a job's Done button for today: a one-line job done n times a day (n > 1) names the part it records,
      "Done (1 of 2)", "Done (2 of 2)"; a per-dog job part done says Mark all done; otherwise Done today. */
  function doneWord(c, today) {
    if (today && !c.perDog && today.need > 1 && today.state !== 'done') return 'Done (' + Math.min((today.got || 0) + 1, today.need) + ' of ' + today.need + ')';
    return today && today.state === 'part' ? 'Mark all done' : 'Done today';
  }
  /** The Round's "Jobs today" card: today's chosen jobs not yet done, each with its Done today; one All done today with the
      same box, buttons and message as Daily records, so the page's one save path handles both. A job that needs a note, an
      amount or a photo links to Daily records instead. No calendars chosen: nothing. */
  function todayHtml(v, canSave) {
    var e = v.esc, daily = dailyKeys(v), keys = chosen(v).concat(daily.filter(function (k) { return chosen(v).indexOf(k) < 0; })); if (!keys.length) return '';
    var jobs = [], info = {}, any = false;
    keys.forEach(function (k) {
      var c = month(v, k, v.today.slice(0, 7)); if (!c) return;
      var today = c.cells.filter(function (x) { return x.iso === v.today; })[0]; if (!today) return;
      var t0 = typeOf(v, k), each = !!t0 && t0.target !== 'none' && c.daily;   // a room or litter job: one row each, still to do while any is left
      var left = each && !needsInput(t0, v) ? jobItems(v, k, daily).length : 0;
      if (each && !needsInput(t0, v) && !left && !(today.state === 'due' || today.state === 'part') && !todayRows(v, k).length) return;   // no room or litter for it today
      any = true;
      var a = c.daily ? null : apart(v, k);
      if (!c.daily && !a) return;
      var status = c.daily ? (each && !needsInput(t0, v) ? (left ? 'today' : 'ok') : (today.state === 'due' || today.state === 'part' ? 'today' : 'ok')) : a.status;
      info[k] = { c: c, today: today, part: each ? left > 0 && todayRows(v, k).length > 0 : today.state === 'part', text: a ? a.text : '', each: each };
      jobs.push({ type_key: k, label: c.label, every_days: c.daily ? 1 : a.asNeeded ? null : a.every, status: status,
        next_due: a ? a.next : '', last_done: a ? a.last : '', days_late: a ? a.daysLate || 0 : 0, never: status === 'never' });
    });
    if (!any) return '';
    var g = Groups ? Groups.group(jobs, { today: v.today, rules: v.rules, occupancy: v.occupancy, daily: function (j) { return info[j.type_key].c.daily; } })
      : { today: jobs.filter(function (j) { return j.status !== 'ok' && j.status !== 'as_needed'; }).map(function (j) { return { key: j.type_key, daily: info[j.type_key].c.daily, text: info[j.type_key].text }; }), week: [], needed: [], whenNeeded: [] };
    function row(x) {
      var k = x.key, c = info[k].c, t = typeOf(v, k), daily = c.daily, text = daily ? '' : (x.text || info[k].text);
      return '<li class="jt-row" data-jcal-row="' + e(k) + '"' + (daily ? '' : ' data-jcal-apart') + '><span>' + e(c.label)
        + (text ? ' <span class="mut" data-jcal-due="' + e(k) + '">' + e(text) + '</span>' : '') + '</span>'
        + (t && needsInput(t, v) ? '<a class="cb" href="#/compliance/jobCals">Tick each one</a>'
          : canSave && info[k].each ? '<span data-jcal-all-box data-jcal-only="' + e(k) + '"><button class="btn" type="button" data-jcal-all>' + eachWord(v, k, info[k].part) + '</button><span class="mut" data-jcal-all-msg role="status" aria-live="polite"></span></span>'
          : canSave ? '<button class="btn" type="button" data-jcal-done="' + e(k) + '">' + (c.perDog ? eachWord(v, k, info[k].part) : doneWord(c, info[k].today)) + '</button>' : '') + '</li>';
    }
    var rows = g.today.filter(function (x) { return x.daily; }).map(row), other = g.today.filter(function (x) { return !x.daily; }).map(row);
    var more = g.week.length || g.needed.length || g.whenNeeded.length;
    var rest = (other.length ? '<ul class="jt-list" data-jcal-others>' + other.join('') + '</ul>' : '')
      + (g.week.length ? '<h4 data-jcal-head="week">This week</h4><ul class="jt-list" data-jcal-week>' + g.week.map(row).join('') + '</ul>' : '')
      + (g.needed.length ? '<h4 data-jcal-head="needed">Needed now</h4><ul class="jt-list" data-jcal-needed>' + g.needed.map(row).join('') + '</ul>' : '')
      + (g.whenNeeded.length ? '<details class="jt-when" data-jcal-when><summary>When needed (' + g.whenNeeded.length + ')</summary><ul class="jt-list">' + g.whenNeeded.map(row).join('') + '</ul></details>' : '');
    var all = canSave ? allDoneToday(v) : null;
    var n = rows.length + other.length, h = '<section class="card" id="roundJobs" data-jobs-today><h3>Jobs today' + (n ? ' \u00b7 <span data-jobs-n>' + n + ' to do</span>' : '') + '</h3>';
    var head = more && (rows.length || other.length) ? '<h4 data-jcal-head="today">Today</h4>' : '';
    if (!rows.length) return h + '<p class="jcal-ok" data-jobs-all-done>' + TICK + ' All jobs done today</p>'
      + (canSave ? '<div data-jcal-all-box><p class="mut" data-jcal-all-msg role="status" aria-live="polite"></p></div>' : '') + (other.length ? head : '') + rest + '</section>';
    if (canSave) h += '<div class="jcal-all" data-jcal-all-box>' + (all && all.jobs.length ? '<button class="btn" type="button" data-jcal-all>' + TICK + '<span>All done today (' + all.jobs.length + ')</span></button>' : '')
      + (all && all.skipped.length ? '<p class="mut" data-jcal-needs-input>' + e('Needs input: ' + all.skipped.join(', ') + '.') + '</p>' : '')
      + '<p class="mut" data-jcal-all-msg role="status" aria-live="polite"></p></div>';
    return h + head + '<ul class="jt-list">' + rows.join('') + '</ul>' + rest + '</section>';
  }
  function roomLeft(v) {
    var daily = dailyKeys(v), mine = chosen(v), keys = mine.concat(daily.filter(function (k) { return mine.indexOf(k) < 0; })), out = {};
    keys.forEach(function (k) {
      var t = typeOf(v, k); if (!t || (t.target !== 'area' && t.target !== 'either') || needsInput(t, v)) return;
      var c = month(v, k, v.today.slice(0, 7)); if (!c || !c.daily) return;
      jobItems(v, k, daily).forEach(function (x) { var a = x.fields && x.fields.area_id; if (a) out[a] = (out[a] || 0) + 1; });
    });
    return out;
  }
  function shift(ym, n) { var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + (m < 9 ? '0' : '') + (m + 1); }

  /** What the page sends for "Done today": one whole-site save; a per-dog job lists every dog it covers. */
  function doneFields(v, key) {
    var t = typeOf(v, key); if (!t) return null;
    // happened_at is the real time (8 Dec 2026, live: these rows were saved with a blank happened_at)
    var f = { check_type_id: t.id, outcome: String(t.asks_outcome).toLowerCase() === 'false' ? 'recorded' : 'ok', how_recorded: 'site_tap', happened_at: v.nowIso || new Date().toISOString() };
    var times = Due.timesPerDay(v.rules || [], key, v.today, dayScope(v, t, v.today)), x = days(v, key)[v.today] || { n: 0, parts: {}, dogN: {}, dogParts: {} };
    if (Due.perDogSite(t)) {
      var dogs = dogsOn(v, t, v.today);
      if (times > 1) {   // the next part some dog still needs, for the dogs that need it
        var codes = partCodes(v, key, v.today, times), next = '';
        codes.some(function (c) { next = dogs.some(function (d) { return (x.dogN[d.id] || 0) < times && !((x.dogParts[d.id] || {})[c]); }) ? c : ''; return !!next; });
        if (next) { f.time_given = 'part:' + next; dogs = dogs.filter(function (d) { return (x.dogN[d.id] || 0) < times && !((x.dogParts[d.id] || {})[next]); }); }
      }
      f.dog_ids = dogs.map(function (d) { return d.id; }).join('|');
    } else if (times > 1) {
      var left = partsLeft(partCodes(v, key, v.today, times), x.parts, x.n);
      if (left.length) f.time_given = 'part:' + left[0];
    }
    return f;
  }

  function needsInput(t, v) {
    var yes = function (x) { return /^(true|yes|1)$/i.test(String(x == null ? '' : x).trim()); };
    if (yes(t.note_required) || yes(t.asks_item) || yes(t.asks_amount) || /^required$/i.test(String(t.evidence == null ? '' : t.evidence).trim())) return true;   // a photo needed: its own Done
    if (/(^|_)(temp|temps|temperature|reading|readings)(_|$)/i.test(String(t.type_key || ''))) return true;   // a temperature or reading is typed in
    return ((v && v.fields) || []).some(function (f) {   // a required question of its own (check_field)
      return String(f.type_key || '') === String(t.type_key || '') && yes(f.required) && !/^(false|no|0)$/i.test(String(f.active == null ? '' : f.active).trim())
        && (!f.effective_from || f.effective_from <= v.today);
    });
  }
  function listOf(x) { return String(x || '').split('|').map(function (y) { return y.trim(); }).filter(Boolean); }
  function notRoom(x) { return /^(fields?|corridors?)$/.test(String(x || '').toLowerCase().replace(/[\s_-]+/g, '')); }
  /** The rooms a room job is done in today: in use (not retired), taking dogs, not marked empty (room.empty), in its own rooms. */
  function roomsToday(v, t) {
    var only = roomsOf(v, t), never = listOf(t.not_in_areas), iso = /^iso(lation)?_/.test(String(t.type_key || ''));
    return (v.areas || []).filter(function (a) {
      if (!a || !a.id || a.retired || a.noDogs || a.empty) return false;
      if ((only.length || iso) && only.indexOf(a.id) < 0) return false;
      if (!only.length && [a.kind, a.use, a.grouping].some(notRoom)) return false;   // a field or corridor only when the job lists it
      return never.indexOf(a.id) < 0;
    });
  }
  /** Today's rows of one job (its family), corrected rows and notes left out. */
  function todayRows(v, key) {
    var ids = {}, replaced = {}, group = familyFor(v, key);
    (group.length ? group : (v.types || []).filter(function (r) { return r.type_key === key; })).forEach(function (r) { ids[r.id] = 1; });
    (v.logs || []).forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = 1; });
    return (v.logs || []).filter(function (l) {
      return ids[l.check_type_id] && !replaced[l.id] && !SKIP[l.outcome] && String(l.how_recorded || '') !== 'owner_note' && Due.londonDate(l.happened_at || l.taken_at) === v.today;
    });
  }
  /** The parts left for one target (rows matching every key of `match`). */
  function leftFor(rows, match, codes, times) {
    var mine = rows.filter(function (l) { return Object.keys(match).every(function (k) { return String(l[k] || '') === String(match[k] || ''); }); }), have = {};
    mine.forEach(function (l) { var p = partOf(l); if (p) have[p] = 1; });
    return times > 1 ? partsLeft(codes, have, mine.length) : (mine.length ? [] : ['']);
  }
  /** A per-dog room job that a whole-site job in today's list covers (its includes): that job records it. */
  function coveredBy(v, key, keys) {
    return keys.some(function (k) { var t = typeOf(v, k); return k !== key && t && t.target === 'none' && listOf(t.includes).indexOf(key) >= 0; });
  }
  /** The save items one daily job still needs today: a whole-site job one add_site (per part); a per-dog job one add per dog;
      a room job one add per room in use; a per-dog room job one add per dog in each room; a litter job one add per litter. */
  function jobItems(v, k, keys) {
    var t = typeOf(v, k), f = t && doneFields(v, k); if (!f) return [];
    var times = Due.timesPerDay(v.rules || [], k, v.today, dayScope(v, t, v.today)), codes = times > 1 ? partCodes(v, k, v.today, times) : [''];
    var x = days(v, k)[v.today] || { n: 0, dogs: {}, dogN: {}, parts: {}, dogParts: {} }, out = [];
    var base = function (part, extra) { var o = { check_type_id: f.check_type_id, outcome: f.outcome, how_recorded: f.how_recorded, happened_at: f.happened_at }; if (part) o.time_given = 'part:' + part; return Object.assign(o, extra); };
    if (t.target === 'none') {
      if (Due.perDogSite(t)) {
        dogsOn(v, t, v.today).forEach(function (d) {
          var left = times > 1 ? partsLeft(codes, x.dogParts[d.id] || {}, x.dogN[d.id] || 0) : (x.dogs[d.id] ? [] : ['']);
          left.forEach(function (p) { out.push({ key: k, action: 'add', fields: base(p, { subject_id: d.id }) }); });
        });
      } else {
        (times > 1 ? partsLeft(codes, x.parts, x.n) : (x.n ? [] : [''])).forEach(function (p) {
          var o = JSON.parse(JSON.stringify(f)); delete o.time_given; if (p) o.time_given = 'part:' + p; out.push({ key: k, action: 'add_site', fields: o });
        });
      }
      return out;
    }
    var rows = todayRows(v, k);
    if (t.target === 'area' || t.target === 'either') {
      var perDog = Due.perDogRoom && Due.perDogRoom(t);
      if (perDog && coveredBy(v, k, keys || [])) return [];
      roomsToday(v, t).forEach(function (a) {
        if (!perDog) { leftFor(rows, { area_id: a.id }, codes, times).forEach(function (p) { out.push({ key: k, action: 'add', fields: base(p, { area_id: a.id }) }); }); return; }
        dogsOn(v, t, v.today).filter(function (d) { return String(d.area_id || '') === a.id; }).forEach(function (d) {
          leftFor(rows, { area_id: a.id, subject_id: d.id }, codes, times).forEach(function (p) { out.push({ key: k, action: 'add', fields: base(p, { area_id: a.id, subject_id: d.id }) }); });
        });
      });
      return out;
    }
    if (t.target === 'litter') {
      (v.litters || []).forEach(function (l) {
        if (!l || !l.id) return;
        leftFor(rows, { litter_id: l.id }, codes, times).forEach(function (p) { out.push({ key: k, action: 'add', fields: base(p, { litter_id: l.id }) }); });
      });
    }
    return out;
  }
  function dueNow(v, k, items) {
    var parts = items.map(function (x) { return partOf(x.fields); });
    if (!parts.some(Boolean)) return items;
    var at = function (c) { return String(Due.ruleValue(v.rules || [], 'job.day_part.' + c + '.at.' + k, v.today) || Due.ruleValue(v.rules || [], 'job.day_part.' + c + '.at', v.today) || '').trim(); };
    var codes = partCodes(v, k, v.today, Due.timesPerDay(v.rules || [], k, v.today, dayScope(v, typeOf(v, k), v.today))), timed = codes.every(at);
    var clock = new Date(v.nowIso || Date.now()).toLocaleTimeString('en-GB', { timeZone: (typeof self !== 'undefined' && self.BLD_TZ) || 'Europe/London', hour: '2-digit', minute: '2-digit' });
    var now = timed ? codes.filter(function (c, i) { return !i || ('0' + at(c)).slice(-5) <= clock; }) : codes.filter(function (c) { return parts.indexOf(c) >= 0; }).slice(0, 1);
    return items.filter(function (x, i) { return now.indexOf(parts[i]) >= 0; });
  }
  function allDoneToday(v, only) {
    var out = { jobs: [], items: [], skipped: [], later: [], parts: [] }, keys = dailyKeys(v);
    keys.forEach(function (k) {
      if (only && k !== only) return;
      var t = typeOf(v, k); if (!t) return;
      if (needsInput(t, v)) { out.skipped.push(t.label || k); return; }
      if (!only && !allDoneOn(v, k)) return;   // the job's own All done setting is off: its own Done only
      var all = jobItems(v, k, keys), items = dueNow(v, k, all);
      if (!items.length) { if (all.length) out.later.push(t.label || k); return; }
      Array.prototype.push.apply(out.items, items);
      out.jobs.push(k);
      var left = {};
      all.forEach(function (x) { if (items.indexOf(x) < 0) { var f = x.fields, id = [f.subject_id, f.area_id, f.litter_id].join('|'); left[id] = (left[id] || 0) + 1; } });
      var most = Object.keys(left).reduce(function (m, id) { return Math.max(m, left[id]); }, 0), need = most ? Due.timesPerDay(v.rules || [], k, v.today, dayScope(v, t, v.today)) : 0;
      if (most) out.parts.push({ key: k, label: t.label || k, got: need - most, need: need });
    });
    return out;
  }
  function planWords(plan) {
    var n = plan.jobs.length - plan.parts.length, jobs = n + ' job' + (n === 1 ? '' : 's') + ' done';
    var parts = plan.parts.map(function (p) { return p.label + ' ' + p.got + ' of ' + p.need; }).join(', ');
    if (!parts) return { ask: 'Mark ' + jobs + ' for today?', yes: 'Yes, mark ' + jobs, saved: jobs + ' for today.' };
    if (!n) return { ask: 'Mark ' + parts + '?', yes: plan.parts.length === 1 ? 'Yes, mark ' + plan.parts[0].got + ' of ' + plan.parts[0].need : 'Yes, mark these', saved: parts + ' done.' };
    return { ask: 'Mark ' + jobs + ' for today, and ' + parts + '?', yes: 'Yes, mark these', saved: jobs + ' for today; ' + parts + ' done.' };
  }
  function eachWord(v, k, part) {
    var p = allDoneToday(v, k).parts[0];
    return p ? 'Done (' + p.got + ' of ' + p.need + ')' : part ? 'Mark all done' : 'Done today';
  }

  var CSS = '.jt-list{list-style:none;margin:0;padding:0}#roundJobs>h3{margin-top:0}.jt-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;flex-wrap:wrap;padding:6px 0}.jt-row+.jt-row{border-top:1px solid var(--line)}'
    + '.jcal-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}.jcal-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;max-width:100%}'
    + '.jcal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}.jcal{border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--card)}'
    + '@media screen{.jcal-all{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}.jcal-all .btn svg{width:18px;height:18px}.jcal-all p{margin:0;flex:1 1 16em}}'
    + '.jcal-t{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;margin-bottom:6px}.jcal-ok{display:inline-flex;align-items:center;gap:4px;color:var(--ink);font-weight:700}'
    + '.jcal-ok svg,.jd svg{width:16px;height:16px}.jdays{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;font-size:10px}.jdh{font-size:10px;color:var(--muted);text-align:center}'
    + '.jd{aspect-ratio:1;border-radius:8px;display:flex;align-items:center;justify-content:center;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);font-size:10px;color:var(--ink)}'
    + '.jd.blank{background:transparent;box-shadow:none}.jd.future,.jd.before{opacity:.4}.jd.done,#jobCals button.jd.done{background:var(--ljr-5-solid);box-shadow:none;color:var(--ljr-5-on)}'
    + '.jd.part,#jobCals button.jd.part{box-shadow:inset 0 0 0 2px var(--ljr-3);background:var(--ljr-3-tint);color:var(--ink)}.jd.missed,#jobCals button.jd.missed{background:transparent;box-shadow:inset 0 0 0 2px var(--ljr-2);position:relative;color:var(--ink)}.jd.missed::after{content:"\\2715";position:absolute;top:1px;right:2px;font-size:8px;line-height:1;font-weight:700;color:var(--ljr-2-text)}.jd.due{box-shadow:inset 0 0 0 2px var(--line)}.jd.away{background:transparent;box-shadow:none;outline:2px dashed var(--muted);outline-offset:-2px}.jd.concern{position:relative}.jd.concern::after{content:"!";position:absolute;top:1px;right:3px;line-height:1;font-weight:700;color:var(--ljr-3)}.jd.today{outline:2px solid var(--ink);outline-offset:-2px}'
    + 'button.jd{border:0;padding:0;margin:0;font-family:inherit;font-size:inherit;line-height:inherit;-webkit-appearance:none;appearance:none;cursor:pointer;position:relative;min-width:0}.jd.open{outline:3px solid var(--ink);outline-offset:-3px}'
    + '.jcam{position:absolute;right:1px;bottom:1px;width:12px;height:12px;border-radius:50%;background:var(--card);color:var(--ink);display:flex;align-items:center;justify-content:center}.jcam svg{width:9px;height:9px}'
    + '.jvet{position:absolute;left:1px;top:1px;width:12px;height:12px;border-radius:50%;background:var(--card);box-shadow:inset 0 0 0 1px var(--ljr-6);color:var(--ljr-6-text);display:flex;align-items:center;justify-content:center}.jvet svg{width:8px;height:8px}.jvet.jkey{position:static;display:inline-flex;width:16px;height:16px}'
    + '.jcal-day{margin-top:8px;border-top:1px solid var(--line);padding-top:8px}.jcal-day ul{margin:6px 0;padding-left:18px}'
    + '.jcal-pics{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.jcal-pics a{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:44px;min-height:44px;color:var(--ink)}.jcal-pics img{width:96px;height:96px;aspect-ratio:1/1;object-fit:cover;object-position:center;border-radius:8px;border:1px solid var(--line)}'
    + '.jd i{font-style:normal;color:var(--muted)}.jd.part i,.jd.missed i,.jd.due i{color:var(--ink);font-weight:700}.jcal-key{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.jcal-key .jd{width:18px;height:18px;aspect-ratio:auto}'
    + '.jcal-imp{border:1px solid var(--line);border-radius:12px;padding:10px;margin:8px 0;display:grid;gap:8px}.jcal-imp[hidden]{display:none}.jcal-imp-row{display:flex;gap:8px;flex-wrap:wrap}.jcal-imp-t td,.jcal-imp-t th{padding:4px 6px;text-align:left}.jcal-imp-t .warn{color:var(--ljr-3-text)}';

  /* Import (the owner 22 Nov 2026, "A"): past daily records from a spreadsheet, one row per job and day. Columns: date, job,
     outcome (optional: done / concern / not done; blank = done), note (optional). The job is its key or its name as on
     the calendar. Every row is checked first and shown; only the person's press saves, one row at a time, each marked
     "imported" (how_recorded import), so the record always says it was entered afterwards from another source. */
  function siteTypes(v) {
    var by = {};
    (Due.families ? Due.families(v.types || []) : []).forEach(function (g) {
      var site = g.filter(function (r) { return r.target === 'none'; });
      var main = Due.mainOf(site.length ? site : g, v.today);
      if (!main || main.target !== 'none' || String(main.active).toLowerCase() === 'false' || (main.effective_from && main.effective_from > v.today)) return;
      g.forEach(function (r) { if (r.type_key) by[r.type_key] = main; });
    });
    return by;
  }
  function csvRows(text) {
    var rows = [], row = [], cell = '', q = false, t = String(text || '').replace(/^﻿/, '');
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
      if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
  }
  function pad(y, mo, d) {
    var iso = y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2), t = new Date(iso + 'T12:00:00Z');
    return isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso ? '' : iso;
  }
  function isoOf(d) {
    d = String(d || '').trim(); var m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d))) return pad(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(d))) return pad(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
    return '';
  }
  var PREVIEW_ROWS = 50, PROBLEM_ROWS = 200;
  var IMP_OUTCOME = { '': 'ok', done: 'ok', ok: 'ok', yes: 'ok', concern: 'concern', 'not done': 'not_done', no: 'not_done' };

  /** Checks every row: [{line, iso, key, label, outcome, note, ok, why}]. Nothing is saved here. */
  function parseImport(v, text) {
    var types = siteTypes(v), byName = {}, doneMemo = {}, dayMemo = {};
    // a day already fully done (every dog, or the one line) is skipped; a part-done day can still be imported.
    // One month calendar per job and month, not one per row (29 Nov 2026: a file of several months rebuilt it every row)
    var fullyDone = function (key, iso) {
      var k = key + '|' + iso.slice(0, 7);
      if (!doneMemo[k]) { var c = month(v, key, iso.slice(0, 7)), set = {}; ((c && c.cells) || []).forEach(function (x) { if (x.state === 'done') set[x.iso] = 1; }); doneMemo[k] = set; }
      return !!doneMemo[k][iso];
    };
    Object.keys(types).forEach(function (k) { byName[k.toLowerCase()] = k; byName[String(types[k].label || '').toLowerCase()] = k; });
    var rows = csvRows(text), out = [], seen = {};
    var timesOn = function (key, iso) { var t = types[key]; return t && !Due.perDogSite(t) ? Due.timesPerDay(v.rules || [], key, iso, dayScope(v, t, iso)) : 1; };
    // The heading row (date, job, ...) may sit under a title line: Numbers puts the table name above it ("daily-records",
    // "Csv"; the owner 22 Nov 2026). Everything above the heading row is left out; no heading row = every row is data.
    for (var h = 0; h < Math.min(rows.length, 5); h++) {
      var cells = rows[h].map(function (c) { return String(c).trim().toLowerCase(); });
      if (cells.indexOf('date') >= 0 && cells.indexOf('job') >= 0) { rows = rows.slice(h + 1); break; }
    }
    rows.forEach(function (r, i) {
      var iso = isoOf(r[0]), key = byName[String(r[1] || '').trim().toLowerCase()] || '', oc = IMP_OUTCOME[String(r[2] || '').trim().toLowerCase()];
      var x = { line: i + 1, date: String(r[0] || ''), job: String(r[1] || ''), iso: iso, key: key, label: key ? types[key].label || key : '', outcome: oc || '', note: String(r[3] || '').trim(), ok: false, why: '' };
      if (!iso) x.why = 'date not understood (use 2026-11-17 or 17/11/2026)';
      else if (iso > v.today) x.why = 'a future date';
      else if (!key) x.why = 'job not found: use its name as on the calendar';
      else if (!oc) x.why = 'outcome not understood (done, concern or not done)';
      else if (timesOn(key, iso) > 1) {
        /* a whole-site job done n times a day: up to n rows a day, each the next part still to do (time_given part:<code>) */
        var n = timesOn(key, iso), d = (dayMemo[key] = dayMemo[key] || days(v, key))[iso] || { n: 0, parts: {} }, used = seen[key + '|' + iso] || [], have = {};
        Object.keys(d.parts || {}).concat(used).forEach(function (p) { have[p] = 1; });
        var codes = partCodes(v, key, iso, n), left = partsLeft(codes, have, (d.n || 0) + used.length);
        if (!left.length) x.why = used.length ? 'repeated in this file' : 'already recorded';
        else { x.ok = true; x.part = left[0]; x.partAt = codes.length - 1 - codes.indexOf(left[0]); seen[key + '|' + iso] = used.concat([left[0]]); }
      }
      else if (seen[key + '|' + iso]) x.why = 'repeated in this file';
      else if (oc === 'ok' && fullyDone(key, iso)) x.why = 'already recorded';
      else { x.ok = true; seen[key + '|' + iso] = 1; }
      // Older than 7 days: the save script asks "Save anyway?" for a typed record. Here the owner has seen every date in
      // this list before pressing Import, so Import is that "save anyway" (the owner 22 Nov 2026: 15 of 16 rows were refused).
      x.old = !!(x.ok && (Date.parse(v.today + 'T00:00:00Z') - Date.parse(iso + 'T00:00:00Z')) / 864e5 >= 7);
      out.push(x);
    });
    return out;
  }
  /** An imported day's time: noon, or now while today's noon is still to come (19 Dec 2026, live: refused as future). */
  function noonOrNow(v, iso) {
    var noon = iso + 'T12:00:00Z', now = v.nowIso || new Date().toISOString();
    return iso === v.today && Date.parse(noon) > Date.parse(now) ? now : noon;
  }
  /** What one imported row sends: a whole-site record for that day, marked import; a per-dog job lists its dogs. */
  function importFields(v, x) {
    var t = siteTypes(v)[x.key]; if (!t) return null;
    var at = noonOrNow(v, x.iso);
    if (x.part && x.partAt) at = new Date(Date.parse(at) - x.partAt * 60000).toISOString().replace('.000Z', 'Z');   // each part its own time, the last at noon (or now), never later
    var f = { check_type_id: t.id, outcome: x.outcome, how_recorded: 'import', happened_at: at };
    if (x.part) f.time_given = 'part:' + x.part;
    if (x.note) f.note = x.note;
    if (x.old) f.confirm_unusual = 'yes';
    if (Due.perDogSite(t)) f.dog_ids = dogsOn(v, t, x.iso).map(function (d) { return d.id; }).join('|');
    return f;
  }
  /** How many rows one imported row writes to the daily records: one, or one per dog for a per-dog job that is not saved
      as one line for the round (check-rules.js session_row). The owner 29 Nov 2026: a large import made the list too big
      for the hub to open, so the preview says how many rows it adds before anything is saved. */
  function rowsAdded(v, x) {
    var t = siteTypes(v)[x.key]; if (!t || !Due.perDogSite(t)) return 1;
    var R = typeof self !== 'undefined' ? self.BLDCheckRules : null;
    if (R && R.effective && R.settingFor && R.effective(t, R.settingFor(v.settings || [], t.type_key, x.iso)).session_row) return 1;
    return Math.max(1, dogsOn(v, t, x.iso).length);
  }
  /** A starter file: the heading row and one example row per calendar job (yesterday), to fill in and import. */
  function template(v) {
    var y = new Date(Date.parse(v.today + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), types = siteTypes(v);
    return 'date,job,outcome,note\r\n' + chosen(v).map(function (k) { return y + ',"' + String((types[k] || {}).label || k).replace(/"/g, '""') + '",done,'; }).join('\r\n') + '\r\n';
  }
  function importPanel(v) {
    return '<p>One row per job and day: <b>date</b>, <b>job</b>, <b>outcome</b>, <b>note</b>.</p>'
      + '<div class="jcal-imp-row"><a class="btn quiet" download="daily-records.csv" href="data:text/csv;charset=utf-8,' + encodeURIComponent(template(v)) + '" data-jcal-template>Download a starter file</a>'
      + '<label class="btn">Choose file<input type="file" accept=".csv,text/csv" data-jcal-file hidden></label></div>'
      + '<div data-jcal-preview></div>';
  }
  function previewHtml(v, rows) {
    var e = v.esc, ready = rows.filter(function (x) { return x.ok; }), good = ready.length;
    if (!rows.length) return '<p class="msg warn">No rows found in that file.</p>';
    var word = { ok: 'done', concern: 'concern', not_done: 'not done' };
    // a bounded preview (29 Nov 2026): the first rows, then the rows with a problem; every row is still checked
    var shown = rows.slice(0, PREVIEW_ROWS).concat(rows.filter(function (x) { return !x.ok && x.line > PREVIEW_ROWS; }).slice(0, PROBLEM_ROWS));
    var adds = ready.reduce(function (n, x) { return n + rowsAdded(v, x); }, 0);
    return '<p data-jcal-imp-count><b>' + good + '</b> of ' + rows.length + ' rows ready to import' + (good < rows.length ? '; the others are listed with the reason and will not be saved' : '') + '.</p>'
      + (good ? '<p data-jcal-imp-size' + (adds > good ? ' class="warn"' : '') + '>Importing adds <b>' + adds + '</b> row' + (adds === 1 ? '' : 's') + ' to the daily records' + (adds > good ? ' (a job recorded per ' + sp().one + ' adds one row for each)' : '') + '.</p>' : '')
      + '<div class="scroll"><table class="jcal-imp-t"><thead><tr><th>Row</th><th>Date</th><th>Job</th><th>Outcome</th><th></th></tr></thead><tbody>'
      + shown.map(function (x) {
        return '<tr data-ok="' + (x.ok ? 1 : 0) + '"><td>' + x.line + '</td><td>' + e(x.iso ? (v.dmy ? v.dmy(x.iso) : x.iso) : x.date) + '</td><td>' + e(x.label || x.job) + '</td><td>'
          + e(word[x.outcome] || '') + '</td><td>' + (x.ok ? (x.old ? 'ready (older than 7 days)' : 'ready') : '<span class="warn">' + e(x.why) + '</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      + (shown.length < rows.length ? '<p data-jcal-imp-more>' + (rows.length - shown.length) + ' more rows checked and not shown.</p>' : '')
      + '<p>' + (good ? '<button class="btn" type="button" data-jcal-import-go>Import ' + good + ' row' + (good === 1 ? '' : 's') + '</button> ' : '')
      + '<button class="btn quiet" type="button" data-jcal-import-cancel>Cancel</button> <span class="msg" data-jcal-imp-msg role="status"></span></p>';
  }

  /* ---- one dog's daily records (the dog card)
     The owner 1 Dec 2026: "If a dog is 6 years old there will be 365 x 6 Present lines ... need a better idea." The card shows
     one line per daily job for the dog, and that dog's month calendar on tap. Counted from the rows already loaded, in
     one pass kept until the rows change, so a card with six years of rows costs no extra read and no re-count. */
  var DIDX = { logs: null, n: -1, types: null, out: null };
  var NOTE_WORD = { not_here: 'away', concern: 'concern', not_done: 'not done', part_done: 'part done', missed: 'missed' };
  /* A dated note saved from a dog or litter card (dog_note / litter_note, outcome recorded) is a note, not a daily job: it
     has no every_days, so it showed as a daily line "Dog note today not yet" (2 Dec 2026). Kept out of the daily lines. */
  var NOTE_TYPES = { dognote: 1, litternote: 1 };
  function dogIndex(v) {
    var logs = withDoses(v);
    if (DIDX.logs === logs && DIDX.n === logs.length && DIDX.types === v.types) return DIDX.out;
    var keyOf = {}, label = {}, every = {}, round = {}, group = {}, since = {}, replaced = {}, dogs = {}, any = {}, site = {}, siteNot = {}, rowOf = {}, tgt = {}, incl = {};
    (v.types || []).forEach(function (t) {
      if (!t || !t.id) return;
      var k = Due.canonKey(t.type_key || t.id); if (NOTE_TYPES[k]) return;
      keyOf[t.id] = k; rowOf[t.id] = t; if (Due.isRound(t.type_key)) round[k] = 1;
      if (!since[k] || String(t.effective_from || '') >= since[k]) { since[k] = String(t.effective_from || ''); label[k] = t.label || t.type_key || 'Check'; every[k] = Due.everyDays(t.every_days); group[k] = String(t.group || '').trim();
        tgt[k] = String(t.target || ''); incl[k] = String(t.includes || '').split('|').map(function (x) { return Due.canonKey(x.trim()); }).filter(Boolean); }
    });
    logs.forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = 1; });
    logs.forEach(function (l) {
      var k = keyOf[l.check_type_id];
      if (!k || replaced[l.id] || l.outcome === 'note' || String(l.how_recorded || '') === 'owner_note') return;
      var d = Due.londonDate(l.happened_at || l.taken_at); if (!d) return;
      (any[k] = any[k] || {})[d] = 1;
      /* 3 Dec 2026 (the owner: one site tap covers the jobs it includes): the keys this row also covers that day */
      var inc = Due.includesOn ? Due.includesOn(v.types, rowOf[l.check_type_id], d).map(Due.canonKey).filter(function (x) { return x && x !== k && !NOTE_TYPES[x]; }) : [];
      if (inc.length && SKIP[l.outcome]) inc = [];
      inc.forEach(function (x) { (any[x] = any[x] || {})[d] = 1; });
      if (inc.length && Due.siteWide(l) && String((rowOf[l.check_type_id] || {}).target || '') === 'none') {
        /* the rooms the covering job leaves out (not_in_areas): one list per site row that day */
        var never = String((rowOf[l.check_type_id] || {}).not_in_areas || '').split('|').map(function (a) { return a.trim(); }).filter(Boolean);
        inc.forEach(function (x) { (site[x] = site[x] || {})[d] = k; var n = (siteNot[x] = siteNot[x] || {}); (n[d] = n[d] || []).push(never); });
        return; }
      var ex = {}, line = { by: Plain.plain(l.taken_by || ''), at: l.happened_at || l.taken_at || '', note: Show.human(l.note) };
      String(l.exceptions || '').split('|').forEach(function (p) {
        var b = String(p).split(':'), id = String(b[0] || '').trim();
        if (id) ex[id] = { word: String(b[1] || '').trim(), text: Show.human(b.slice(2).join(':')) };
      });
      function slot(id, key) { key = key || k; var a = dogs[id] = dogs[id] || {}; return a[key] = a[key] || { days: {}, away: {}, flag: {}, lines: {}, notes: [], first: '', last: '' }; }
      /* the same day on each included job: done or not here, with the line, never its own note */
      function cover(id, word, e) {
        inc.forEach(function (x) {
          var c = slot(id, x);
          if (word === 'not_here') c.away[d] = 1; else if (!e || word === 'concern') { c.days[d] = 1; (c.via = c.via || {})[d] = k; }
          (c.lines[d] = c.lines[d] || []).push({ by: line.by, at: line.at, note: '', word: word ? (NOTE_WORD[word] || word.replace(/_/g, ' ')) : '' });
          if (!c.first || d < c.first) c.first = d;
          if (d > c.last) c.last = d;
        });
      }
      /* 2 Dec 2026: a concern is a check that was done (it found something), so the day is done and the concern is a note;
         "not here" (the dog was off site) is not a miss and not counted; only being left out, not done or part done is. */
      function mark(id, own) {
        id = String(id || '').trim(); if (!id) return;
        var s = slot(id), e = ex[id], word = e ? e.word : (own && SKIP[l.outcome] ? l.outcome : own && l.outcome === 'concern' ? 'concern' : '');
        if (word === 'concern') { s.days[d] = 1; s.flag[d] = 1; (s.own = s.own || {})[d] = 1; }
        else if (word === 'not_here') s.away[d] = 1;
        else if (!e && !(own && SKIP[l.outcome])) { s.days[d] = 1; (s.own = s.own || {})[d] = 1; }
        if (word) s.notes.push({ key: k, iso: d, at: line.at, word: NOTE_WORD[word] || word.replace(/_/g, ' '), text: e ? e.text : line.note, by: line.by });
        (s.lines[d] = s.lines[d] || []).push({ by: line.by, at: line.at, note: e ? e.text : line.note, word: word ? (NOTE_WORD[word] || word.replace(/_/g, ' ')) : '' });
        if (!s.first || d < s.first) s.first = d;
        if (d > s.last) s.last = d;
        if (inc.length && !(own && SKIP[l.outcome])) cover(id, word, e);
      }
      var seen = {};
      String(l.covered_ids || '').split('|').forEach(function (id) { id = String(id || '').trim(); if (id && !seen[id]) { seen[id] = 1; mark(id, false); } });
      Object.keys(ex).forEach(function (id) { if (!seen[id]) { seen[id] = 1; mark(id, false); } });
      if (l.subject_id && !seen[l.subject_id]) mark(l.subject_id, true);
    });
    DIDX = { logs: logs, n: logs.length, types: v.types, out: { dogs: dogs, any: any, site: site, siteNot: siteNot, label: label, every: every, round: round, group: group, tgt: tgt, incl: incl } };
    return DIDX.out;
  }
  function addDays(iso, n) { var t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  /**
   * One dog's record of every job, with the days a whole-site row covered it (3 Dec 2026). A site row (no dog, room or
   * list of dogs) of a job that includes K counts as done for K on every dog that day, except a day the dog was marked
   * not here on any job, or a day before v.since[dogId] (the day the dog came). Keys covered only by a site row get a slot.
   */
  function dogSlots(ix, v, dogId) {
    var mine = ix.dogs[dogId] || {}, out = {}, away = {}, from = realDay((v.since || {})[dogId]);
    var stays = (v.occupancy || []).filter(function (r) { return r.subject_id === dogId; }), self = (v.subjects || v.dogs || []).filter(function (x) { return x.id === dogId; })[0];
    /* covered by a site row that day unless every such row leaves out the room the dog was in */
    function covered(k, d) {
      var lists = ((ix.siteNot || {})[k] || {})[d] || [];
      if (!lists.some(function (n) { return n.length; })) return true;
      var room = stays.length ? roomOn(stays, d) : String((self && self.area_id) || '');
      return lists.some(function (n) { return !room || n.indexOf(room) < 0; });
    }
    Object.keys(mine).forEach(function (k) { out[k] = mine[k]; Object.keys(mine[k].away).forEach(function (d) { away[d] = 1; }); });
    Object.keys(ix.site || {}).forEach(function (k) {
      var s0 = mine[k], s = { days: Object.assign({}, s0 && s0.days), via: Object.assign({}, s0 && s0.via), own: s0 ? s0.own || {} : {}, away: s0 ? s0.away : {}, flag: s0 ? s0.flag : {}, lines: s0 ? s0.lines : {}, notes: s0 ? s0.notes : [], first: s0 ? s0.first : '', last: s0 ? s0.last : '' }, n = 0;
      Object.keys(ix.site[k]).forEach(function (d) {
        if (away[d] || (from && d < from) || d > v.today || !covered(k, d)) return;
        s.days[d] = 1; if (!s.own[d]) s.via[d] = ix.site[k][d]; n++;
        if (!s.first || d < s.first) s.first = d;
        if (d > s.last) s.last = d;
      });
      if (n || s0) out[k] = s;
    });
    return out;
  }
  /** The room of one dog's stays (its occupancy rows) on a day: the latest row moved in by then; '' when it had left. */
  function roomOn(stays, day) {
    var best = null, key = '', at = -1;
    stays.forEach(function (r, i) { var mi = String(r.moved_in || '').slice(0, 10); if (mi && mi > day) return; if (best === null || mi > key || (mi === key && i >= at)) { best = r; key = mi; at = i; } });
    if (!best) return '';
    var mo = String(best.moved_out || '').slice(0, 10);
    return mo && mo < day ? '' : String(best.area_id || '');
  }
  function realDay(x) { x = String(x || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) && x > '1970-01-01' ? x : ''; }
  /** A day for one dog and one job: done (this dog was recorded, a concern included), away (marked not here: not a miss),
      missed (the job was recorded that day and this dog was left out, or marked not done / part done), none (no record of
      the job at all that day: the site's miss, shown on Compliance). */
  function dogDay(ix, s, k, iso, today) {
    if (iso > today) return 'future';
    if (!s.first || iso < s.first) return 'before';
    if (s.days[iso]) return 'done';
    if (s.away[iso]) return 'away';
    if (iso === today) return 'due';
    return ix.any[k] && ix.any[k][iso] ? 'missed' : 'none';
  }
  /** One line per daily job this dog has records for: {key, label, today, done, of, lastMissed, last}; and the last 5 notes.
      A job done every 2 days or more (grooming, nails, weight, microchip) is not daily: it is not counted out of 30 here
      (it showed as "missed" on every day between); the card lists it under Jobs due instead (1 Dec 2026).
      Daily means every_days 1, or a job of The round (Present: its row has no every_days, BLDDue.isRound). A blank
      every_days is as needed (flea and worm treatment, full shave, medicine; 2 Dec 2026). It is listed apart instead, one quiet line each with its last date (asNeeded: {key, label, last}), never
      counted out of 30. Its concern or not done still goes under Recent notes. */
  function dogSummary(v, dogId) {
    var ix = dogIndex(v), mine = dogSlots(ix, v, dogId), today = v.today, out = [], asNeeded = [];
    Object.keys(mine).forEach(function (k) {
      if (ix.every[k] > 1) return;
      /* 4 Dec 2026 (the owner): an all-dogs job that covers this dog's own daily line is not a second line; the line says it
         was done via the all-dogs job. With no per-dog line to cover (a health check), the all-dogs line stays. */
      if ((ix.tgt || {})[k] === 'none' && ((ix.incl || {})[k] || []).some(function (x) { return x !== k && mine[x]; })) return;
      if (ix.every[k] !== 1 && !ix.round[k]) { if (mine[k].last) asNeeded.push({ key: k, label: ix.label[k] || k, group: ix.group[k] || '', last: mine[k].last }); return; }
      var s = mine[k], from = s.first > addDays(today, -29) ? s.first : addDays(today, -29), done = 0, of = 0, away = 0, lastMissed = '', missedDays = [];
      for (var iso = from; iso <= today; iso = addDays(iso, 1)) {
        var st = dogDay(ix, s, k, iso, today);
        if (st === 'done') { done++; of++; } else if (st === 'missed') { of++; missedDays.push(iso); } else if (st === 'away') away++;
      }
      var stop = s.first > addDays(today, -366) ? s.first : addDays(today, -366);
      for (var b = addDays(today, -1); b >= stop; b = addDays(b, -1)) if (dogDay(ix, s, k, b, today) === 'missed') { lastMissed = b; break; }
      /* the card's 14-day strip (the owner approved 2 Dec 2026): oldest first, today last; a concern day is done with a mark */
      var strip = [];
      for (var q = addDays(today, -13); q <= today; q = addDays(q, 1)) strip.push({ iso: q, st: dogDay(ix, s, k, q, today), concern: !!s.flag[q] });
      /* the latest concern in the last 30 days, and how many concern days this calendar year */
      var concern = null, yearN = 0, y0 = today.slice(0, 4) + '-01-01', c30 = addDays(today, -29);
      Object.keys(s.flag).forEach(function (iso) { if (iso >= y0 && iso <= today) yearN++; });
      s.notes.forEach(function (n) { if (n.word === 'concern' && n.iso >= c30 && n.iso <= today && (!concern || n.iso > concern.iso || (n.iso === concern.iso && String(n.at) > String(concern.at)))) concern = { iso: n.iso, text: n.text || '', at: n.at }; });
      if (concern) delete concern.at;
      var viaK = s.via && s.via[today] && !(s.own && s.own[today]) ? s.via[today] : '';
      out.push({ key: k, label: ix.label[k] || k, group: ix.group[k] || '', today: !!s.days[today], via: viaK ? (ix.label[viaK] || viaK) : '', done: done, of: of, away: away, lastMissed: lastMissed, missedDays: missedDays, last: s.last,
        strip: strip, concern: concern, concernsYear: yearN });
    });
    var byLabel = function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; };
    out.sort(byLabel); asNeeded.sort(byLabel);
    var notes = [];
    Object.keys(mine).forEach(function (k) { mine[k].notes.forEach(function (n) { notes.push(n); }); });
    notes.sort(function (a, b) { return a.iso < b.iso ? 1 : a.iso > b.iso ? -1 : (a.at < b.at ? 1 : -1); });
    return { lines: out, asNeeded: asNeeded, notes: notes.slice(0, 5), moreNotes: notes.length > 5, labels: ix.label };
  }
  /** That dog's year for one job: twelve rows of small day squares (done, concern, not here, missed, no record), with a
      year choice. The dog card's Year view (the owner approved 2 Dec 2026); a month name opens that month. */
  function dogYearHtml(v, dogId, key, year) {
    var e = v.esc, ix = dogIndex(v), s = dogSlots(ix, v, dogId)[key]; if (!s) return '';
    var y = parseInt(year, 10), first = parseInt(s.first.slice(0, 4), 10), now = parseInt(v.today.slice(0, 4), 10), years = [];
    if (!(y >= first && y <= now)) y = now;
    for (var yy = first; yy <= now; yy++) years.push(yy);
    var rows = '', SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (var m = 1; m <= 12; m++) {
      var ym = y + '-' + (m < 10 ? '0' : '') + m; if (ym > v.today.slice(0, 7)) break;
      var len = new Date(Date.UTC(y, m, 0)).getUTCDate(), cells = '', n = { done: 0, missed: 0, away: 0 };
      for (var d = 1; d <= len; d++) {
        var iso = ym + '-' + (d < 10 ? '0' : '') + d, st = dogDay(ix, s, key, iso, v.today);
        if (n[st] != null) n[st]++;
        var word = st === 'done' ? (s.flag[iso] ? 'done, concern' : 'done') : st === 'away' ? 'away' : st === 'missed' ? 'missed' : st === 'due' ? 'due today' : st === 'future' ? '' : 'no record';
        cells += '<i class="jy ' + (st === 'none' ? 'before' : st) + (st === 'done' && s.flag[iso] ? ' concern' : '') + '" title="' + e((v.dmy ? v.dmy(iso) : iso) + (word ? ': ' + word : '')) + '"></i>';
      }
      var sum = n.done + ' done' + (n.away ? ', ' + n.away + ' away' : '') + (n.missed ? ', ' + n.missed + ' missed' : '');
      rows += '<div class="jyr" data-dday-yr="' + ym + '"><button type="button" class="btn quiet jym" data-dday-month="' + ym + '" aria-label="' + e(MON[m - 1] + ' ' + y + ': ' + sum + '. Open the month') + '">' + SHORT[m - 1] + '</button>'
        + '<span class="jyd" role="img" aria-label="' + e(MON[m - 1] + ' ' + y + ': ' + sum) + '">' + cells + '</span></div>';
    }
    return '<div class="jcal dday-cal dday-year" data-dday-cal="' + e(dogId) + '" data-dday-key="' + e(key) + '" data-dday-year-view="' + y + '">'
      + '<div class="jcal-t"><b>' + e(ix.label[key] || key) + '</b><span class="jcal-nav">'
      + '<select data-dday-year aria-label="Year">' + years.map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'
      + '<button class="btn quiet" type="button" data-dday-close aria-label="Close the year">✕</button></span></div>'
      + rows + '</div>';
  }
  /** That dog's month for one job, the same squares as the Compliance calendars, with < > months and a year jump. */
  function dogCalHtml(v, dogId, key, ym, openIso) {
    var e = v.esc, ix = dogIndex(v), s = dogSlots(ix, v, dogId)[key]; if (!s) return '';
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10);
    var len = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    var nowYm = v.today.slice(0, 7), firstYm = s.first.slice(0, 7), years = [];
    for (var yy = parseInt(firstYm.slice(0, 4), 10); yy <= parseInt(nowYm.slice(0, 4), 10); yy++) years.push(yy);
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="jd blank"></span>';
    for (var d = 1; d <= len; d++) {
      var iso = ym + '-' + (d < 10 ? '0' : '') + d, st = dogDay(ix, s, key, iso, v.today), lines = s.lines[iso] || [];
      var word = st === 'done' ? (s.flag[iso] ? 'done, concern' : 'done') : st === 'away' ? 'away' : st === 'missed' ? 'missed' : st === 'due' ? 'due today' : st === 'none' ? 'no record that day' : '';
      var label = (v.dmy ? v.dmy(iso) : iso) + (word ? ': ' + word : '');
      var cls = 'jd ' + (st === 'none' ? 'before' : st) + (st === 'done' && s.flag[iso] ? ' concern' : '') + (iso === v.today ? ' today' : '') + (openIso === iso ? ' open' : '');
      var face = st === 'done' ? TICK : '<i>' + d + '</i>';
      cells += lines.length
        ? '<button type="button" class="' + cls + '" data-dday-day="' + iso + '" title="' + e(label) + '" aria-label="' + e(label + '. Open') + '">' + face + '</button>'
        : '<span class="' + cls + '" title="' + e(label) + '" aria-label="' + e(label) + '" role="img">' + face + '</span>';
    }
    var hm = function (at) { var t = new Date(at); return isNaN(t) ? '' : t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' }); };
    var day = openIso && openIso.slice(0, 7) === ym ? (s.lines[openIso] || []) : [];
    return '<div class="jcal dday-cal" data-dday-cal="' + e(dogId) + '" data-dday-key="' + e(key) + '" data-dday-ym="' + e(ym) + '">'
      + '<div class="jcal-t"><b>' + e(ix.label[key] || key) + '</b><span class="jcal-nav">'
      + '<button class="btn quiet" type="button" data-dday-month="' + shift(ym, -1) + '" aria-label="Previous month"' + (ym <= firstYm ? ' disabled' : '') + '>‹</button>'
      + '<b>' + e(MON[m - 1]) + '</b><select data-dday-year aria-label="Year">' + years.map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'
      + '<button class="btn quiet" type="button" data-dday-month="' + shift(ym, 1) + '" aria-label="Next month"' + (ym >= nowYm ? ' disabled' : '') + '>›</button>'
      + '<button class="btn quiet" type="button" data-dday-close aria-label="Close the calendar">✕</button></span></div>'
      + '<div class="jdays">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (w) { return '<span class="jdh">' + w + '</span>'; }).join('') + cells + '</div>'
      + (openIso && openIso.slice(0, 7) === ym ? '<div class="jcal-day" data-dday-detail="' + e(openIso) + '"><b>' + e(v.dmy ? v.dmy(openIso) : openIso) + '</b>'
        + (day.length ? '<ul>' + day.map(function (x) { return '<li>' + e(x.by || 'Not named') + (hm(x.at) ? ' · ' + e(hm(x.at)) : '') + (x.word ? ' · ' + e(x.word) : '') + (Show.human(x.note) ? ' · ' + e(Show.human(x.note)) : '') + '</li>'; }).join('') + '</ul>' : '<p class="mut">Nothing recorded.</p>') + '</div>' : '')
      + '</div>';
  }

  return { STARTER: STARTER, chosen: chosen, month: month, html: html, allDoneToday: allDoneToday, planWords: planWords, dailyKeys: dailyKeys, jobItems: jobItems, needsInput: needsInput, todayHtml: todayHtml, roomLeft: roomLeft, dogIndex: dogIndex, dogSummary: dogSummary, dogCalHtml: dogCalHtml, dogYearHtml: dogYearHtml, dayHtml: dayHtml, filesByLog: filesByLog, doneFields: doneFields, shift: shift, CSS: CSS, parseImport: parseImport, importFields: importFields, noonOrNow: noonOrNow, rowsAdded: rowsAdded, template: template, importPanel: importPanel, previewHtml: previewHtml, csvRows: csvRows, isoOf: isoOf };
}));
