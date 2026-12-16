/*!
 * BLDSocPlan - socialisation and enrichment on top of the existing job records.
 *
 * Nothing here changes a row already saved. A daily tick still saves with an empty note when
 * the optional box is left shut. Goal chips and "what we did" are written only into the note
 * the person typed or ticked. The week plan below is the editable schedule, not a log.
 *
 * Activity rows are new check_log lines. Their item starts with "[activity] " so the due
 * count leaves the daily and weekly ticks alone. Photos are new evidence links, never edits
 * of a file. The plan schedule, once saved, is a new dated settings row.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDSocPlan = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MARK = '[activity] ';
  var REACTIONS = ['confident', 'neutral', 'cautious', 'worried'];
  var REACT_SET = {};
  REACTIONS.forEach(function (r) { REACT_SET[r] = 1; });
  var PUP = ['SG1', 'SG2', 'SG3', 'SG4', 'SG5', 'SG6', 'SG7', 'SG8'];
  var ADULT = ['EG1', 'EG2', 'EG3', 'EG4', 'EG5', 'EG6', 'EG7', 'EG8'];
  var FOR_TYPE = { socialisation: 'puppy', enrichment: 'adult' };

  var GOALS = {
    SG1: { code: 'SG1', kind: 'puppy', title: 'Relaxed with people and other dogs',
      text: 'Staff experienced in whelping and gentle handling. Toys rotated. Pups handled by vets, vet nurses and staff. Gentle grooming (brushing, nails, and hair around eyes, ears, paws and bum). Exposure to people of different ages and both genders. Litter-mate play balanced with the risk of infectious disease.' },
    SG2: { code: 'SG2', kind: 'puppy', title: 'Understanding others',
      text: 'Bite inhibition from mum and siblings. A single-born pup introduced to similar-aged pups from another litter, in a controlled way. Exposure to common human gestures and voices. Watching mum with staff.' },
    SG3: { code: 'SG3', kind: 'puppy', title: 'Familiar encounters',
      text: 'Normal house noises (children, voices, doors, hoovers, bustle). Pen and crate training. House, car and plane crates on the premises. Photos of pups so they are used to this before adoption. Grooming started. Short periods away from the dam, with siblings or staff.' },
    SG4: { code: 'SG4', kind: 'puppy', title: 'Investigate different situations',
      text: 'Vet examination room. Toys of different colour, taste, texture and smell. Car journey to the vet. Grooming equipment. Different rooms as pups grow. Natural light in the puppy rooms.' },
    SG5: { code: 'SG5', kind: 'puppy', title: 'Confident with new things',
      text: 'Toy rotation (balls, kong, wobblers, squeakers), different colours and textures. Grooming. On walks, larger toys such as tunnels and interactive feeders, to encourage investigation.' },
    SG6: { code: 'SG6', kind: 'puppy', title: 'Physical skills',
      text: 'Kong wobbler feeders. Different bowls at weaning, shallow bowls when younger. Toys for litter-mate play, play rules and bite inhibition.' },
    SG7: { code: 'SG7', kind: 'puppy', title: 'Parent skills',
      text: 'As pups grow and teeth bud, mum has time out. Sibling relationships and positive play. Staff watch for maternal stress and encourage breaks.' },
    SG8: { code: 'SG8', kind: 'puppy', title: 'A wide range of stimuli',
      text: 'Non-slip textures. Staff encourage maternal licking, not excessive licking. A variety of toys. Staff interaction. A warm birthing environment, heating and disposable bedding. Natural daylight. Cleanliness to support later toilet training.' },
    EG1: { code: 'EG1', kind: 'adult', title: 'Natural behaviour',
      text: 'A variety of toys, including chewing, treat dispensers, meal wobblers and bones. Green areas for digging, rolling, running and playing when safe (restricted while raising pups, for sterility). Toys chosen for sight, smell and texture. Communal areas for companionship.' },
    EG2: { code: 'EG2', kind: 'adult', title: 'Exercise',
      text: 'Many cabins have daily access to an exercise area, many of them communal. Field areas on site. Lead training from 3 months, once vaccinations are complete. Dogs with limited access are exercised by staff. At least 30 minutes a day for dogs and puppies over 6 weeks.' },
    EG3: { code: 'EG3', kind: 'adult', title: 'Variety',
      text: 'Sleeping cabins are changed for a different kennel experience and different companions. Varied outdoor areas (steps, raised platforms, grass, patio, views). Toys are rotated, with treat dispensers for renewed interest.' },
    EG4: { code: 'EG4', kind: 'adult', title: 'Play with other dogs',
      text: 'Communal runs and a large fenced field. Some dogs are housed alone at times (entire males, or for season, temperament or health). Where appropriate, dogs share a cabin overnight. Dogs in the house have play time if access is limited or they are under vet care.' },
    EG5: { code: 'EG5', kind: 'adult', title: 'Learn and develop',
      text: 'Pen and crate training. Car training. Socialisation with other dogs by changing groups and area. Educational and anti-boredom toys. Contact with staff and visitors.' },
    EG6: { code: 'EG6', kind: 'adult', title: 'Reducing stress',
      text: 'Anti-boredom and chewing toys, companionship, wobbler feeders, a complete diet, grooming, and flea and worm treatment. Bitches in season are kept away from males.' },
    EG7: { code: 'EG7', kind: 'adult', title: 'Choices and control',
      text: 'Levels and steps, varied surfaces, toys for playing alone or in a group, choice of where to be, choice of when to interact, and choice of companions.' },
    EG8: { code: 'EG8', kind: 'adult', title: 'Preventing abnormal behaviour',
      text: 'Cabins sized for the dogs in them. Variety of area and toys, with toys rotated. Positive reinforcement. Exercise access, vet and dental checks, parasite control and a complete food.' }
  };

  /* Suggested weeks. Welsh guidance sets the day-14 noise, day-21 people and 6-week exercise lines.
     The programme itself does not name weeks, so every line stays editable and nothing is written
     until someone saves a week. */
  var DEFAULT_WEEKS = [
    week(0, 0, 6, [
      item(['SG8'], 'Warm birth pen, bedding, daylight and cleanliness', 'plan'),
      item(['SG7'], 'Watch mum and offer a break if she is stressed', 'plan'),
      item(['SG2'], 'Litter-mates stay together', 'plan')
    ]),
    week(1, 7, 13, [
      item(['SG1'], 'Gentle handling by staff', 'plan'),
      item(['SG8'], 'Staff nearby, clean bedding and daylight', 'plan')
    ]),
    week(2, 14, 20, [
      item(['SG3'], 'Low-level household noise from day 14', 'welsh'),
      item(['SG1'], 'Gentle handling', 'plan'),
      item(['SG2'], 'Time with mum, litter-mates and everyday voices', 'plan')
    ]),
    week(3, 21, 27, [
      item(['SG1'], 'A variety of people every day from day 21', 'welsh'),
      item(['SG2'], 'Everyday gestures and voices', 'plan'),
      item(['SG3'], 'A short time away from mum, with litter-mates or staff', 'plan'),
      item(['SG5'], 'A few toys of different colour and feel, once old enough', 'plan')
    ]),
    week(4, 28, 34, [
      item(['SG3'], 'Short pen and crate time, and start gentle grooming', 'plan'),
      item(['SG4'], 'Toys of different colour, texture and smell', 'plan'),
      item(['SG1'], 'People every day, and household sounds', 'plan')
    ]),
    week(5, 35, 41, [
      item(['SG6'], 'Shallow bowls, then a wobbler or slow feeder', 'plan'),
      item(['SG4'], 'A short visit to another room', 'plan'),
      item(['SG5'], 'Rotate the toys', 'plan')
    ]),
    week(6, 42, 48, [
      item(['EG2'], 'At least 30 minutes of exercise a day from 6 weeks', 'welsh'),
      item(['SG4'], 'Vet room and car journey when a vet visit happens', 'plan'),
      item(['SG1'], 'Handling by the vet or a vet nurse', 'plan'),
      item(['SG3'], 'Photos, so pups are used to a camera', 'plan')
    ]),
    week(7, 49, 55, [
      item(['SG5'], 'Larger toys, tunnels or feeders, when a walk is appropriate', 'plan'),
      item(['SG1'], 'People every day', 'welsh'),
      item(['SG6'], 'Play between litter-mates, with a break if it gets sharp', 'plan')
    ]),
    week(8, 56, 69, [
      item(['SG1'], 'People every day until collection', 'plan'),
      item(['SG3'], 'Keep sounds, short separations and the crate familiar', 'plan'),
      item(['SG5'], 'Keep a rotation of toys', 'plan')
    ])
  ];

  var DEFAULT_ADULT = [
    item(['EG1'], 'Chews, treat toys and different textures', 'plan'),
    item(['EG2'], 'Exercise and play, at least 30 minutes', 'welsh'),
    item(['EG3'], 'Change cabin or companions, and rotate toys', 'plan'),
    item(['EG4'], 'Play with other dogs where it is appropriate', 'plan'),
    item(['EG5'], 'Crate, car, or a change of group', 'plan'),
    item(['EG6'], 'A chew, a companion, grooming, or a wobbler feeder', 'plan'),
    item(['EG7'], 'A choice of surface, toy or companion', 'plan'),
    item(['EG8'], 'Positive reinforcement, exercise and a change of toys', 'plan')
  ];

  function week(n, from, to, items) { return { week: n, from: from, to: to, items: items }; }
  function item(goals, activity, source) { return { goals: goals, activity: activity, source: source }; }

  function str(v) { return String(v == null ? '' : v).trim(); }
  function ymd(v) { var s = str(v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return '&#' + c.charCodeAt(0) + ';';
    });
  }
  function csvSafe(s) {
    s = String(s == null ? '' : s);
    if (/^[=+\-@\t]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function addDays(iso, n) {
    var p = iso.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    var pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }
  function ageOn(born, day) {
    born = ymd(born); day = ymd(day);
    if (!born || !day || day < born) return null;
    var days = daysBetween(born, day);
    return { days: days, weeks: Math.floor(days / 7) };
  }
  function londonIso(date) {
    var p = str(date).split('-').map(Number);
    if (p.length < 3 || !(p[0] > 0)) return '';
    var guess = Date.UTC(p[0], p[1] - 1, p[2], 12, 0);
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess));
    var g = {};
    f.forEach(function (x) { g[x.type] = Number(x.value); });
    return new Date(guess - (Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - guess)).toISOString();
  }
  function oneLine(s) { return str(s).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' '); }

  function forType(key) { return FOR_TYPE[str(key)] || ''; }
  function codes(kind) { return (kind === 'adult' ? ADULT : PUP).map(function (c) { return GOALS[c]; }); }
  function goal(code) { return GOALS[str(code).toUpperCase()] || null; }
  function isActivity(log) { return str(log && log.item).indexOf(MARK) === 0; }
  function activityName(log) { return isActivity(log) ? str(log.item).slice(MARK.length) : ''; }

  function normGoals(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (c) {
      c = str(c).toUpperCase();
      if (!GOALS[c] || seen[c]) return;
      seen[c] = 1; out.push(c);
    });
    return out;
  }
  function splitGoals(s) {
    return normGoals(str(s).toUpperCase().split(/[^A-Z0-9]+/));
  }
  function encodeNote(goals, text, reaction) {
    goals = normGoals(goals);
    text = oneLine(text).replace(/ \| reaction:.*$/i, '');
    reaction = str(reaction).toLowerCase();
    if (reaction && !REACT_SET[reaction]) reaction = '';
    if (!goals.length && !text && !reaction) return '';
    var body = goals.length ? goals.join(' ') + (text ? ' | ' + text : '') : text;
    return reaction ? (body ? body + ' | reaction: ' + reaction : 'reaction: ' + reaction) : body;
  }
  function parseNote(note) {
    var raw = str(note), s = raw, reaction = '';
    var rm = / \| reaction: (confident|neutral|cautious|worried)$/i.exec(s);
    if (rm) { reaction = rm[1].toLowerCase(); s = s.slice(0, rm.index); }
    else if (/^reaction: (confident|neutral|cautious|worried)$/i.test(s)) {
      return { goals: [], text: '', reaction: s.slice(10).toLowerCase() };
    }
    var m = /^((?:SG[1-8]|EG[1-8])(?: (?:SG[1-8]|EG[1-8]))*)(?: \| (.*))?$/.exec(s);
    if (!m) return { goals: [], text: s, reaction: reaction };
    return { goals: m[1].split(' '), text: m[2] || '', reaction: reaction };
  }

  function weekValue(w) {
    if (!w || !w.items || !w.items.length) return 'none';
    return w.items.map(function (it) {
      return w.from + '-' + w.to + '|' + it.goals.join('+') + '|' + it.activity + '|' + (it.source || 'plan');
    }).join(';;');
  }
  function parseWeekValue(text, from, to) {
    text = str(text);
    if (!text || text === 'none') return [];
    var out = [];
    text.split(';;').forEach(function (part) {
      var bits = part.split('|');
      if (bits.length < 4) return;
      var range = /^(\d+)-(\d+)$/.exec(bits[0]);
      var goals = splitGoals(bits[1].replace(/\+/g, ' '));
      var activity = bits.slice(2, bits.length - 1).join('|');
      var source = bits[bits.length - 1] === 'welsh' ? 'welsh' : bits[bits.length - 1] === 'added' ? 'added' : 'plan';
      if (!range || !goals.length || !activity) return;
      out.push({ from: from != null ? from : +range[1], to: to != null ? to : +range[2], goals: goals, activity: activity, source: source });
    });
    return out;
  }
  function ruleOn(rules, key, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (str(r.rule_key) !== key) return;
      var f = ymd(r.effective_from), t = ymd(r.to_date);
      if (!f || f > day || (t && t < day)) return;
      if (!best || f >= ymd(best.effective_from)) best = r;
    });
    return best;
  }
  function planWeeks(rules, day) {
    return DEFAULT_WEEKS.map(function (w) {
      var row = ruleOn(rules, 'soc.plan.w' + w.week, day);
      var items = row ? parseWeekValue(row.value, w.from, w.to) : w.items.map(function (it) { return { from: w.from, to: w.to, goals: it.goals.slice(), activity: it.activity, source: it.source }; });
      return { week: w.week, from: w.from, to: w.to, items: items, saved: !!row, value: weekValue({ from: w.from, to: w.to, items: items }) };
    });
  }
  function adultPlan(rules, day) {
    var row = ruleOn(rules, 'soc.plan.adult', day);
    var items = row ? parseWeekValue(row.value, 0, 0) : DEFAULT_ADULT.map(function (it) { return { goals: it.goals.slice(), activity: it.activity, source: it.source }; });
    return { items: items, saved: !!row, value: items.length ? items.map(function (it) { return '0-0|' + it.goals.join('+') + '|' + it.activity + '|' + it.source; }).join(';;') : 'none' };
  }

  function typeByKey(types, key) {
    var best = null;
    (types || []).forEach(function (t) {
      if (t.type_key !== key) return;
      if (str(t.active) === 'false') return;
      if (!best || str(t.effective_from) >= str(best.effective_from)) best = t;
    });
    return best;
  }
  function typeKeyOf(types, id) {
    var hit = '';
    (types || []).some(function (t) { if (t.id === id) { hit = t.type_key; return true; } });
    return hit;
  }
  function standing(logs) {
    var gone = {};
    (logs || []).forEach(function (l) { if (l.corrects_id) gone[l.corrects_id] = 1; });
    return (logs || []).filter(function (l) { return l && !gone[l.id] && l.outcome !== 'note'; });
  }
  /* A note added after Done (outcome note) names goals too. Fold those onto the record they point at. */
  function folded(logs) {
    var extra = {};
    (logs || []).forEach(function (l) {
      if (!l || str(l.outcome) !== 'note' || !l.note_for_id) return;
      (extra[l.note_for_id] = extra[l.note_for_id] || []).push(l);
    });
    return standing(logs).map(function (l) {
      var more = extra[l.id];
      if (!more || !more.length) return l;
      var parsed = parseNote(l.note);
      more.forEach(function (n) {
        var p = parseNote(n.note);
        p.goals.forEach(function (g) { if (parsed.goals.indexOf(g) < 0) parsed.goals.push(g); });
        if (p.text) parsed.text = [parsed.text, p.text].filter(Boolean).join('. ');
        if (p.reaction && !parsed.reaction) parsed.reaction = p.reaction;
      });
      var note = encodeNote(parsed.goals, parsed.text, parsed.reaction);
      return note ? Object.assign({}, l, { note: note }) : l;
    });
  }
  function londonDay(v) {
    var s = str(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && s.length === 10) return s;
    var t = Date.parse(s);
    if (isNaN(t)) return ymd(s);
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(t));
    var g = {};
    f.forEach(function (x) { g[x.type] = x.value; });
    return g.year && g.month && g.day ? g.year + '-' + g.month + '-' + g.day : ymd(s);
  }
  function logDay(l) { return londonDay(l.happened_at) || londonDay(l.taken_at); }
  function litterBorn(litter) { return ymd(litter && (litter.dob || litter.born_on || litter.born)); }

  function covers(log, planItem) {
    var parsed = parseNote(log.note);
    var goals = {};
    parsed.goals.forEach(function (g) { goals[g] = 1; });
    if (planItem.goals.some(function (g) { return goals[g]; })) return true;
    var name = activityName(log).toLowerCase();
    return !!name && name === planItem.activity.toLowerCase();
  }
  function exerciseKeys(key) { return key === 'exercise_all' || key === 'exercise' || key === 'exercise_enrichment'; }

  function inWindow(day, born, today) {
    if (!day) return false;
    if (born && day < born) return false;
    if (today && day > today) return false;
    return true;
  }
  function litterLogs(logs, types, litterId, pupIds, born, today) {
    var pups = {};
    (pupIds || []).forEach(function (id) { if (id) pups[id] = 1; });
    return folded(logs).filter(function (l) {
      var key = typeKeyOf(types, l.check_type_id);
      if (l.litter_id === litterId) return true;
      if (l.subject_id && pups[l.subject_id]) return true;
      /* Exercise and toy rotation are usually one record for the whole site. Include them for the
         days this litter was here, so the pack can show them without copying them onto the litter. */
      if ((exerciseKeys(key) || key === 'toys') && inWindow(logDay(l), born, today)) return true;
      return false;
    }).map(function (l) { return { log: l, key: typeKeyOf(types, l.check_type_id), day: logDay(l) }; });
  }

  function gapFor(litter, pups, logs, types, rules, today) {
    var born = litterBorn(litter);
    var age = ageOn(born, today);
    var weeks = planWeeks(rules, today);
    var mine = litterLogs(logs, types, litter.id, (pups || []).map(function (p) { return p.id; }), born, today);
    var lines = [];
    weeks.forEach(function (w) {
      w.items.forEach(function (it) {
        var onTime = false, after = false;
        mine.forEach(function (row) {
          if (!row.day || !born) return;
          var a = ageOn(born, row.day);
          if (!a || a.days < it.from) return;   // a record from an earlier week does not clear a later line
          var hit = covers(row.log, it);
          if (!hit && it.goals.indexOf('EG2') >= 0 && exerciseKeys(row.key)) hit = true;
          if (!hit) return;
          if (a.days > it.to) after = true;
          else onTime = true;
        });
        var state = 'later';
        if (!age) state = 'no-age';
        else if (onTime) state = 'done';
        else if (after) state = 'late';
        else if (age.days > it.to) state = 'overdue';
        else if (age.days >= it.from) state = 'due';
        lines.push({ week: w.week, from: it.from, to: it.to, goals: it.goals, activity: it.activity, source: it.source, state: state });
      });
    });
    return { born: born, age: age, lines: lines };
  }

  function homeLines(ctx) {
    var out = [];
    (ctx.litters || []).forEach(function (litter) {
      var pups = (ctx.pups || ctx.dogs || []).filter(function (p) { return p.litter_id === litter.id; });
      var gap = gapFor(litter, pups, ctx.logs, ctx.types, ctx.rules, ctx.today);
      if (!gap.born) {
        out.push({ title: (litter.name || 'Litter') + ': birth date not recorded', sub: 'Age goals cannot be checked until the litter has a birth date.', go: 'soc', tone: '', kind: 'job' });
        return;
      }
      var late = gap.lines.filter(function (l) { return l.state === 'overdue'; });
      if (!late.length) return;
      var codes = [];
      late.forEach(function (l) { l.goals.forEach(function (g) { if (codes.indexOf(g) < 0) codes.push(g); }); });
      out.push({
        title: (litter.name || 'Litter') + ': ' + late.length + ' socialisation goal' + (late.length === 1 ? '' : 's') + ' overdue for their age',
        sub: codes.slice(0, 6).join(', ') + (codes.length > 6 ? '…' : '') + '. A plain tick is not counted as a named goal.',
        go: 'soc', tone: 'late', kind: 'job'
      });
    });
    return out;
  }

  /* ---- import and export. A second run skips a row that is already on file. Nothing is rewritten. ---- */
  var IMPORT_HEAD = ['date', 'litter', 'litter_id', 'puppy', 'puppy_id', 'activity', 'goal', 'note', 'reaction'];

  function templateCsv() {
    return IMPORT_HEAD.join(',') + '\r\n';
  }
  function parseCsv(text) {
    var rows = [], row = [], cell = '', q = false, s = String(text || '').replace(/^\uFEFF/, '');
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return str(x); }); });
  }
  function headerMap(row) {
    var map = {};
    row.forEach(function (h, i) { var k = str(h).toLowerCase(); if (k && map[k] == null) map[k] = i; });
    return map;
  }
  function cellOf(row, map, name) { var i = map[name]; return i == null ? '' : str(row[i]); }

  function findOne(list, id, name, nameOf) {
    if (id) {
      var byId = (list || []).filter(function (x) { return x.id === id; });
      return byId.length === 1 ? { hit: byId[0] } : { why: 'That id is not on file.' };
    }
    name = name.toLowerCase();
    if (!name) return { hit: null };
    var hits = (list || []).filter(function (x) { return str(nameOf(x)).toLowerCase() === name; });
    if (hits.length === 1) return { hit: hits[0] };
    if (!hits.length) return { why: 'No match for "' + name + '".' };
    return { why: '"' + name + '" matches more than one.' };
  }

  function sameActivity(log, fields) {
    if (str(log.item) !== str(fields.item)) return false;
    if (str(log.litter_id) !== str(fields.litter_id)) return false;
    if (str(log.subject_id) !== str(fields.subject_id)) return false;
    if (str(log.check_type_id) !== str(fields.check_type_id)) return false;
    if (logDay(log) !== ymd(fields.happened_at)) return false;
    var a = parseNote(log.note), b = parseNote(fields.note);
    if (a.goals.join(' ') !== b.goals.join(' ')) return false;
    if (a.reaction !== b.reaction) return false;
    if (a.text !== b.text) return false;
    return true;
  }

  function previewImport(text, ctx) {
    ctx = ctx || {};
    var table = parseCsv(text), ready = [], skip = [], bad = [], seen = {};
    if (!table.length) return { ready: ready, skip: skip, bad: [{ row: 0, why: 'The file has no header row.' }] };
    var map = headerMap(table[0]);
    if (map.date == null || map.activity == null) return { ready: ready, skip: skip, bad: [{ row: 1, why: 'The header needs date and activity columns.' }] };
    var have = standing(ctx.logs);
    table.slice(1).forEach(function (row, idx) {
      var n = idx + 2;
      var date = ymd(cellOf(row, map, 'date')), activity = oneLine(cellOf(row, map, 'activity'));
      var note = oneLine(cellOf(row, map, 'note')), reaction = cellOf(row, map, 'reaction').toLowerCase();
      var goals = splitGoals(cellOf(row, map, 'goal'));
      if (!date && !activity && !note && !cellOf(row, map, 'litter') && !cellOf(row, map, 'goal')) return;
      var why = '';
      if (!date) why = 'Date must be YYYY-MM-DD.';
      else if (ctx.today && date > ctx.today) why = 'That date is in the future.';
      else if (!activity) why = 'Activity is needed.';
      else if (activity.length > 180) why = 'Shorten the activity (180 characters).';
      else if (/[|;]/.test(activity)) why = 'Leave | and ; out of the activity.';
      else if (/^[=+\-@]/.test(activity) || /^[=+\-@]/.test(note)) why = 'Do not start a cell with = + - or @.';
      else if (reaction && !REACT_SET[reaction]) why = 'Reaction must be confident, neutral, cautious or worried, or blank.';
      var kind = goals.some(function (g) { return g[0] === 'E'; }) ? 'adult' : 'puppy';
      if (!why && goals.some(function (g) { return (g[0] === 'E') !== (kind === 'adult'); })) why = 'Use puppy goals (SG) or adult goals (EG), not both.';
      var litter = null, pup = null;
      if (!why) {
        var lf = findOne(ctx.litters, cellOf(row, map, 'litter_id'), cellOf(row, map, 'litter'), function (x) { return x.name || x.label || ''; });
        if (lf.why && (kind === 'puppy' || cellOf(row, map, 'litter') || cellOf(row, map, 'litter_id'))) why = lf.why;
        else litter = lf.hit;
        if (!why && kind === 'puppy' && !litter) why = 'Name the litter.';
      }
      if (!why && (cellOf(row, map, 'puppy') || cellOf(row, map, 'puppy_id'))) {
        var pool = (ctx.dogs || ctx.pups || []).filter(function (d) { return !litter || !d.litter_id || d.litter_id === litter.id; });
        var pf = findOne(pool, cellOf(row, map, 'puppy_id'), cellOf(row, map, 'puppy'), function (x) { return x.name || ''; });
        if (pf.why) why = pf.why;
        else pup = pf.hit;
        if (!why && !pup) why = 'Name the puppy, or leave puppy blank for the whole litter.';
      }
      var typeKey = kind === 'adult' ? 'enrichment' : 'socialisation';
      var type = typeByKey(ctx.types, typeKey);
      if (!why && !type) why = 'The ' + typeKey + ' check is not set up, so this was not saved.';
      var noteText = encodeNote(goals, note, reaction);
      if (!why && noteText.length > 500) why = 'The note is too long (500 characters).';
      if (why) { bad.push({ row: n, why: why }); return; }
      var fields = {
        check_type_id: type.id,
        item: MARK + activity,
        outcome: 'ok',
        happened_at: londonIso(date),
        note: noteText,
        how_recorded: 'import'
      };
      if (litter) fields.litter_id = litter.id;
      if (pup) fields.subject_id = pup.id;
      if (ctx.today && daysBetween(date, ctx.today) >= 7) fields.confirm_unusual = 'yes';
      var parsedKey = parseNote(noteText);
      var key = [date, fields.check_type_id, fields.litter_id || '', fields.subject_id || '', fields.item, parsedKey.goals.join(' '), parsedKey.text, reaction].join('|');
      var dup = have.some(function (l) { return sameActivity(l, fields); });
      if (dup || seen[key]) { skip.push({ row: n, why: 'Already on file.' }); return; }
      seen[key] = 1;
      ready.push({ row: n, fields: fields });
    });
    return { ready: ready, skip: skip, bad: bad };
  }

  function exportRows(ctx, filter) {
    filter = filter || {};
    var types = ctx.types || [], bornOf = {};
    (ctx.litters || []).forEach(function (l) { bornOf[l.id] = litterBorn(l); });
    var nameL = {}, nameD = {};
    (ctx.litters || []).forEach(function (l) { nameL[l.id] = l.name || l.label || ''; });
    (ctx.dogs || ctx.pups || []).forEach(function (d) { nameD[d.id] = d.name || ''; if (d.litter_id && !bornOf[d.litter_id] && d.dob) bornOf[d.litter_id] = ymd(d.dob); });
    return folded(ctx.logs).filter(function (l) {
      var key = typeKeyOf(types, l.check_type_id);
      if (key !== 'socialisation' && key !== 'enrichment' && key !== 'toys' && !exerciseKeys(key)) return false;
      if (filter.subject_id && l.subject_id !== filter.subject_id) return false;
      if (filter.litter_id) {
        var born = bornOf[filter.litter_id] || '';
        var site = (exerciseKeys(key) || key === 'toys') && inWindow(logDay(l), born, ctx.today);
        if (l.litter_id !== filter.litter_id && !(filter.pupIds && filter.pupIds[l.subject_id]) && !site) return false;
      }
      return true;
    }).map(function (l) {
      var parsed = parseNote(l.note), day = logDay(l), born = bornOf[l.litter_id] || '';
      var age = ageOn(born, day);
      return {
        date: day, litter: nameL[l.litter_id] || '', litter_id: l.litter_id || '',
        puppy: nameD[l.subject_id] || '', puppy_id: l.subject_id || '',
        activity: activityName(l) || (typeKeyOf(types, l.check_type_id) || ''),
        goal: parsed.goals.join(' '), note: isActivity(l) ? parsed.text : (parsed.goals.length ? parsed.text : str(l.note)),
        reaction: parsed.reaction, age_days: age ? String(age.days) : '', age_weeks: age ? String(age.weeks) : '',
        who: str(l.taken_by), how: str(l.how_recorded)
      };
    }).sort(function (a, b) { return (a.date + a.activity).localeCompare(b.date + b.activity); });
  }
  function exportCsv(ctx, filter) {
    var head = IMPORT_HEAD.concat(['age_days', 'age_weeks', 'who', 'how']);
    var lines = exportRows(ctx, filter).map(function (r) { return head.map(function (k) { return csvSafe(r[k]); }).join(','); });
    return head.join(',') + '\r\n' + lines.map(function (l) { return l + '\r\n'; }).join('');
  }

  function activityFields(o) {
    var type = typeByKey(o.types, o.kind === 'adult' ? 'enrichment' : 'socialisation');
    if (!type) return { error: 'That check is not set up, so nothing was saved.' };
    var activity = oneLine(o.activity);
    if (!activity) return { error: 'Type what you did. Nothing was saved.' };
    if (activity.length > 180 || /[|;]/.test(activity)) return { error: 'Shorten the activity and leave out | and ;. Nothing was saved.' };
    var note = encodeNote(o.goals, o.note, o.reaction);
    if (note.length > 500) return { error: 'The note is too long. Nothing was saved.' };
    var day = ymd(o.date) || ymd(o.today);
    if (!day) return { error: 'Pick a date. Nothing was saved.' };
    if (o.today && day > o.today) return { error: 'Pick today or an earlier day. Nothing was saved.' };
    if (o.kind !== 'adult' && !o.litter_id) return { error: 'Choose the litter. Nothing was saved.' };
    if (o.subject_id && o.dogs) {
      var dog = null;
      (o.dogs || []).some(function (d) { if (d.id === o.subject_id) { dog = d; return true; } });
      if (dog && dog.litter_id && o.litter_id && dog.litter_id !== o.litter_id) return { error: 'That puppy is not in this litter. Nothing was saved.' };
    }
    var fields = { check_type_id: type.id, item: MARK + activity, outcome: 'ok', happened_at: day === o.today && o.now ? o.now : londonIso(day), note: note, how_recorded: 'typed' };
    if (o.litter_id) fields.litter_id = o.litter_id;
    if (o.subject_id) fields.subject_id = o.subject_id;
    if (o.today && daysBetween(day, o.today) >= 7) fields.confirm_unusual = 'yes';
    if (!fields.note) delete fields.note;
    return { fields: fields };
  }

  /* ---- drawing. Optional, and empty until someone types or taps a chip. ---- */
  var STYLE = '.soc-box{margin:8px 0}.soc-box summary{min-height:44px;display:flex;align-items:center;cursor:pointer}' +
    '.soc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.soc-chips .btn[aria-pressed="true"]{border-color:var(--ink)}' +
    '.soc-page .frow,.soc-page .soc-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
    '.soc-page label{display:block;margin:8px 0}.soc-page input,.soc-page select,.soc-page textarea{width:100%;max-width:40rem}' +
    '.soc-line{border-bottom:1px solid var(--line);padding:8px 0}.soc-pack h3{margin:16px 0 6px}' +
    '@media print{#nav,#chips,.soc-noprint{display:none!important}#socPrint{display:block!important}}';

  function ensureStyle() {
    if (typeof document === 'undefined' || document.getElementById('soc-plan-css')) return;
    var st = document.createElement('style'); st.id = 'soc-plan-css'; st.textContent = STYLE;
    document.head.appendChild(st);
  }
  function chipButtons(e, kind) {
    return codes(kind).map(function (g) {
      return '<button type="button" class="btn quiet" data-soc-goal="' + e(g.code) + '" aria-pressed="false" aria-label="' + e(g.code + ': ' + g.title) + '">' + e(g.code) + '</button>';
    }).join('');
  }
  function optionalHtml(e, typeKey) {
    var kind = forType(typeKey);
    if (!kind) return '';
    ensureStyle();
    e = e || esc;
    return '<details class="soc-box" data-soc-box><summary>What we did (optional)</summary>' +
      '<div class="soc-chips" role="group" aria-label="Plan goals">' + chipButtons(e, kind) + '</div>' +
      '<label>What we did <input data-soc-note aria-label="What we did (optional)" autocomplete="off"></label></details>';
  }
  function pickedGoals(root) {
    var out = [];
    if (!root || !root.querySelectorAll) return out;
    Array.prototype.forEach.call(root.querySelectorAll('[data-soc-goal][aria-pressed="true"]'), function (b) { out.push(b.getAttribute('data-soc-goal')); });
    return normGoals(out);
  }
  function readBox(root) {
    if (!root || !root.querySelector) return '';
    var box = root.querySelector('[data-soc-box]');
    if (!box) return '';
    var note = box.querySelector('[data-soc-note]');
    return encodeNote(pickedGoals(box), note ? note.value : '', '');
  }

  function photoList(logIds, links, files) {
    var want = {}, byFile = {}, out = [], seen = {};
    (logIds || []).forEach(function (id) { if (id) want[id] = 1; });
    (files || []).forEach(function (f) { if (f && f.id) byFile[f.id] = f; });
    (links || []).forEach(function (l) {
      if (!l || str(l.role) !== 'evidence' || str(l.from_table) !== 'check_log' || !want[l.from_id]) return;
      if (ymd(l.to_date)) return;
      var f = byFile[l.to_id];
      if (!f || seen[l.from_id + ':' + l.to_id]) return;
      seen[l.from_id + ':' + l.to_id] = 1;
      out.push({ logId: l.from_id, fileId: f.id, name: f.name || 'Photo', driveId: f.drive_file_id || '', day: ymd(l.from_date) });
    });
    return out;
  }

  function packModel(litter, pups, ctx) {
    var gap = gapFor(litter, pups, ctx.logs, ctx.types, ctx.rules, ctx.today);
    var mine = litterLogs(ctx.logs, ctx.types, litter.id, (pups || []).map(function (p) { return p.id; }), gap.born, ctx.today);
    var daily = [], exercise = [], toys = [], activities = [];
    mine.forEach(function (row) {
      var rec = { day: row.day, age: row.day && gap.born ? ageOn(gap.born, row.day) : null, who: str(row.log.taken_by), note: parseNote(row.log.note), item: activityName(row.log), key: row.key, id: row.log.id, puppy: row.log.subject_id || '' };
      if (isActivity(row.log)) activities.push(rec);
      else if (row.key === 'socialisation') daily.push(rec);
      else if (exerciseKeys(row.key)) exercise.push(rec);
      else if (row.key === 'toys') toys.push(rec);
      else if (row.key === 'enrichment') activities.push(rec);
    });
    var ids = mine.map(function (r) { return r.log.id; });
    return { litter: litter, born: gap.born, age: gap.age, goals: codes('puppy'), lines: gap.lines, daily: daily, activities: activities, exercise: exercise, toys: toys, photos: photoList(ids, ctx.links, ctx.files), pups: pups || [] };
  }

  function goHome(pup, litter, ctx) {
    var born = litterBorn(litter) || ymd(pup.dob);
    var age = ageOn(born, ctx.today);
    var mine = litterLogs(ctx.logs, ctx.types, litter && litter.id, [pup.id], born, ctx.today);
    var goals = {}, reactions = [];
    mine.forEach(function (row) {
      if (row.log.subject_id && row.log.subject_id !== pup.id) return;
      var parsed = parseNote(row.log.note);
      parsed.goals.forEach(function (g) { (goals[g] = goals[g] || []).push({ day: row.day, text: parsed.text, activity: activityName(row.log) }); });
      if (parsed.reaction && row.log.subject_id === pup.id) reactions.push({ day: row.day, reaction: parsed.reaction, activity: activityName(row.log) || parsed.text });
    });
    return { pup: pup, born: born, age: age, goals: goals, reactions: reactions, catalogue: codes('puppy') };
  }

  function ageWords(age) { return age ? (age.days + ' days, week ' + age.weeks) : 'age not known'; }

  function packHtml(model, e) {
    e = e || esc;
    var h = '<article class="soc-pack" id="socPrint"><h2>' + e(model.litter.name || 'Litter') + '</h2>';
    h += '<p>' + e(model.born ? 'Born ' + model.born + '. ' + ageWords(model.age) + '.' : 'No birth date, so ages are not shown.') + '</p>';
    h += '<h3>Programme</h3>';
    model.goals.forEach(function (g) { h += '<p><b>' + e(g.code + ' ' + g.title) + '.</b> ' + e(g.text) + '</p>'; });
    h += '<h3>Plan against what is recorded</h3>';
    if (!model.lines.length) h += '<p>No plan lines.</p>';
    model.lines.forEach(function (l) {
      h += '<p class="soc-line">' + e('Day ' + l.from + '–' + l.to + ' · ' + l.goals.join(' ') + ' · ' + l.activity) + ' <b>' + e(l.state) + '</b></p>';
    });
    function block(title, rows, extra) {
      h += '<h3>' + e(title) + '</h3>';
      if (!rows.length) { h += '<p>None recorded.</p>'; return; }
      rows.forEach(function (r) {
        var bits = [r.day || 'No date', ageWords(r.age), extra(r), r.who].filter(Boolean);
        h += '<p class="soc-line">' + e(bits.join(' · ')) + '</p>';
      });
    }
    block('Daily socialisation', model.daily, function (r) {
      return (r.note.goals.length ? r.note.goals.join(' ') + (r.note.text ? ' | ' + r.note.text : '') : r.note.text);
    });
    block('Activities', model.activities, function (r) {
      return r.item + (r.note.goals.length ? ' (' + r.note.goals.join(' ') + ')' : '') + (r.note.reaction ? ', ' + r.note.reaction : '') + (r.note.text ? '. ' + r.note.text : '');
    });
    block('Exercise and play', model.exercise, function (r) { return r.note.text || r.key; });
    block('Toys washed and rotated', model.toys, function (r) { return r.note.text || 'Recorded'; });
    h += '<h3>Photos</h3>';
    if (!model.photos.length) h += '<p>None linked.</p>';
    model.photos.forEach(function (p) {
      h += '<p class="soc-line">' + (p.driveId ? '<img data-cal-photo-id="' + e(p.driveId) + '" alt="' + e(p.name) + '" width="120">' : '') + ' ' + e(p.name) + '</p>';
    });
    h += '</article>';
    return h;
  }

  function goHomeHtml(model, e) {
    e = e || esc;
    var h = '<article class="soc-pack"><h2>Go-home socialisation: ' + e(model.pup.name || 'Puppy') + '</h2>';
    h += '<p>' + e(ageWords(model.age)) + (model.born ? e('. Born ' + model.born + '.') : '') + '</p>';
    model.catalogue.forEach(function (g) {
      var hits = model.goals[g.code] || [];
      h += '<p><b>' + e(g.code + ' ' + g.title) + '.</b> ';
      h += hits.length ? e(hits.map(function (x) { return (x.day || '') + (x.activity ? ' ' + x.activity : '') + (x.text ? ' ' + x.text : ''); }).join('; ')) : 'No record.';
      h += '</p>';
    });
    h += '<h3>Reactions</h3>';
    if (!model.reactions.length) h += '<p>None recorded.</p>';
    model.reactions.forEach(function (r) { h += '<p class="soc-line">' + e((r.day || '') + ' ' + r.reaction + (r.activity ? ' · ' + r.activity : '')) + '</p>'; });
    h += '</article>';
    return h;
  }

  function pageHtml(ctx) {
    ensureStyle();
    var e = ctx.esc || esc;
    var litters = ctx.litters || [], dogs = ctx.dogs || ctx.pups || [];
    function opt(list, id, label) {
      return '<option value="' + e(id) + '">' + e(label) + '</option>';
    }
    var litterOpts = '<option value="">Choose a litter</option>' + litters.map(function (l) { return opt(l, l.id, l.name || 'Litter'); }).join('');
    var dogOpts = '<option value="">Whole litter</option>' + dogs.map(function (d) {
      return '<option value="' + e(d.id) + '" data-litter="' + e(d.litter_id || '') + '">' + e(d.name || 'Dog') + '</option>';
    }).join('');
    var adultOpts = '<option value="">Choose a dog</option>' + dogs.map(function (d) { return opt(d, d.id, d.name || 'Dog'); }).join('');
    var weeks = planWeeks(ctx.rules, ctx.today);
    var adult = adultPlan(ctx.rules, ctx.today);
    var h = '<div class="soc-page"><h2 class="soc-noprint">Socialisation and enrichment</h2>';
    h += '<p class="mut soc-noprint">The daily tick is unchanged. Notes, goals and photos are optional. Nothing already saved is edited.</p>';
    h += '<section class="card"><h3 class="soc-noprint">This litter</h3><label class="soc-noprint">Litter <select data-soc-litter aria-label="Litter">' + litterOpts + '</select></label>';
    h += '<div class="soc-row soc-noprint"><button type="button" class="btn" data-soc-act="gap">Show the gap</button> <button type="button" class="btn" data-soc-act="pack">Inspector pack</button> <button type="button" class="btn" data-soc-act="export-litter">Export this litter</button></div>';
    h += '<div data-soc-out></div></section>';
    h += '<section class="card soc-noprint"><h3>Log an activity</h3><p class="mut">One line for what you did. It does not replace the daily tick.</p>';
    h += '<label>Date <input type="date" data-soc-date max="' + e(ctx.today || '') + '" value="' + e(ctx.today || '') + '" aria-label="Activity date"></label>';
    h += '<label>Litter <select data-soc-act-litter aria-label="Activity litter">' + litterOpts + '</select></label>';
    h += '<label>Puppy (optional) <select data-soc-pup aria-label="Puppy">' + dogOpts + '</select></label>';
    h += '<label>Activity <input data-soc-activity aria-label="Activity" autocomplete="off"></label>';
    h += '<div class="soc-chips" role="group" aria-label="Goals for this activity" data-soc-act-goals>' + chipButtons(e, 'puppy') + chipButtons(e, 'adult') + '</div>';
    h += '<label>Note (optional) <input data-soc-act-note aria-label="Activity note" autocomplete="off"></label>';
    h += '<label>Reaction (optional) <select data-soc-reaction aria-label="Reaction"><option value="">No reaction</option>' + REACTIONS.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') + '</select></label>';
    h += '<button type="button" class="btn" data-soc-act="save-activity">Save activity</button> <p class="mut" data-soc-msg role="status"></p></section>';
    h += '<section class="card soc-noprint"><h3>Go-home summary</h3><label>Puppy <select data-soc-home-pup aria-label="Go-home puppy">' + adultOpts + '</select></label>';
    h += '<button type="button" class="btn" data-soc-act="home">Show summary</button> <button type="button" class="btn" data-soc-act="export-dog">Export this dog</button><div data-soc-home></div></section>';
    h += '<section class="card soc-noprint"><h3>Week-by-week plan</h3><p class="mut">Suggested from the programme and the Welsh guidance. Each line is days|goal|what to do|plan (or welsh). Separate lines with ;; . Edit, then save that week. Saving writes a new setting. It does not fill in any log.</p>';
    weeks.forEach(function (w) {
      h += '<details><summary>Days ' + w.from + '–' + w.to + (w.saved ? ' (saved)' : ' (suggested)') + '</summary>';
      h += '<textarea data-soc-week="' + w.week + '" aria-label="Plan for days ' + w.from + ' to ' + w.to + '" rows="4">' + e(w.value) + '</textarea>';
      h += '<button type="button" class="btn" data-soc-act="save-week" data-week="' + w.week + '">Save this week</button></details>';
    });
    h += '</section>';
    h += '<section class="card soc-noprint"><h3>Adult enrichment</h3><p class="mut">Toy rotation, a change of group or companion, and a note. Optional. The exercise tap is unchanged.</p>';
    h += '<label>Dog <select data-soc-adult aria-label="Adult dog">' + adultOpts + '</select></label>';
    h += '<label>Date <input type="date" data-soc-adult-date max="' + e(ctx.today || '') + '" value="' + e(ctx.today || '') + '" aria-label="Enrichment date"></label>';
    h += '<div class="soc-chips" role="group" aria-label="Enrichment goals" data-soc-adult-goals>' + chipButtons(e, 'adult') + '</div>';
    h += '<label>Toy rotation (optional) <input data-soc-toys aria-label="Toy rotation" autocomplete="off"></label>';
    h += '<label>Group or companion (optional) <input data-soc-group aria-label="Group or companion change" autocomplete="off"></label>';
    h += '<label>Note (optional) <input data-soc-adult-note aria-label="Enrichment note" autocomplete="off"></label>';
    h += '<button type="button" class="btn" data-soc-act="save-adult">Save enrichment</button>';
    h += '<details><summary>Suggested adult plan' + (adult.saved ? ' (saved)' : '') + '</summary>';
    h += '<textarea data-soc-adult-plan aria-label="Adult enrichment plan" rows="4">' + e(adult.value) + '</textarea>';
    h += '<button type="button" class="btn" data-soc-act="save-adult-plan">Save adult plan</button></details></section>';
    h += '<section class="card soc-noprint"><h3>Import and export</h3><p class="mut">The template is empty apart from the header. A row already on file is skipped, so the same file can be imported again.</p>';
    h += '<button type="button" class="btn" data-soc-act="template">Download the template</button> ';
    h += '<label>CSV <input type="file" accept=".csv,text/csv" data-soc-file aria-label="Activity CSV"></label>';
    h += '<div data-soc-import></div><button type="button" class="btn" data-soc-act="import" hidden>Import the new rows</button></section>';
    h += '<section class="card soc-noprint"><h3>Link a photo already saved</h3><p class="mut">Joins a photo already in the hub to a socialisation or enrichment record. The photo itself is not changed.</p>';
    h += '<label>Record <select data-soc-photo-log aria-label="Record to link"><option value="">Choose a record</option></select></label>';
    h += '<label>Photo <select data-soc-photo-file aria-label="Photo already saved"><option value="">Choose a photo</option>';
    (ctx.files || []).forEach(function (f) {
      var img = /^image\//.test(str(f.mime)) || /\.(jpe?g|png|webp)$/i.test(str(f.name));
      if (img) h += '<option value="' + e(f.id) + '">' + e(f.name || f.id) + '</option>';
    });
    h += '</select></label><button type="button" class="btn" data-soc-act="link">Link photo</button></section></div>';
    return h;
  }

  function fillPhotoLogs(sel, ctx, litterId) {
    if (!sel) return;
    var mine = standing(ctx.logs).filter(function (l) {
      var key = typeKeyOf(ctx.types, l.check_type_id);
      if (key !== 'socialisation' && key !== 'enrichment') return false;
      return !litterId || l.litter_id === litterId;
    }).slice(-40);
    sel.innerHTML = '<option value="">Choose a record</option>' + mine.map(function (l) {
      var name = activityName(l) || typeKeyOf(ctx.types, l.check_type_id);
      return '<option value="' + esc(l.id) + '">' + esc((logDay(l) || '') + ' ' + name) + '</option>';
    }).join('');
  }

  function bind(root, ctx, actions) {
    ensureStyle();
    if (!root || !actions) return;
    var pending = [];
    function msg(t) { var m = root.querySelector('[data-soc-msg]'); if (m) m.textContent = t || ''; }
    function litter() {
      var id = (root.querySelector('[data-soc-litter]') || {}).value || '';
      return (ctx.litters || []).filter(function (l) { return l.id === id; })[0] || null;
    }
    function pupsOf(id) { return (ctx.dogs || ctx.pups || []).filter(function (d) { return d.litter_id === id; }); }
    function download(name, text) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      a.download = name; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }
    fillPhotoLogs(root.querySelector('[data-soc-photo-log]'), ctx, '');
    function filterPups() {
      var id = (root.querySelector('[data-soc-act-litter]') || {}).value || '';
      var sel = root.querySelector('[data-soc-pup]');
      if (!sel) return;
      Array.prototype.forEach.call(sel.options, function (o) {
        if (!o.value) { o.hidden = false; return; }
        var lit = o.getAttribute('data-litter') || '';
        o.hidden = !!(id && lit && lit !== id);
      });
      if (sel.selectedOptions && sel.selectedOptions[0] && sel.selectedOptions[0].hidden) sel.value = '';
    }
    var litPick = root.querySelector('[data-soc-act-litter]');
    if (litPick) litPick.addEventListener('change', filterPups);
    root.addEventListener('click', function (ev) {
      var goal = ev.target.closest && ev.target.closest('[data-soc-goal]');
      if (goal && root.contains(goal)) {
        goal.setAttribute('aria-pressed', goal.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        return;
      }
      var b = ev.target.closest && ev.target.closest('[data-soc-act]');
      if (!b || !root.contains(b)) return;
      var act = b.getAttribute('data-soc-act');
      if (act === 'template') { download('socialisation-activities-template.csv', templateCsv()); return; }
      if (act === 'gap' || act === 'pack' || act === 'export-litter') {
        var lit = litter();
        var out = root.querySelector('[data-soc-out]');
        if (!lit) { if (out) out.textContent = 'Choose a litter.'; return; }
        var pups = pupsOf(lit.id);
        if (act === 'export-litter') { download('socialisation-' + (lit.name || 'litter') + '.csv', exportCsv(ctx, { litter_id: lit.id, pupIds: pups.reduce(function (m, p) { m[p.id] = 1; return m; }, {}) })); return; }
        var model = packModel(lit, pups, ctx);
        if (act === 'gap') {
          var late = model.lines.filter(function (l) { return l.state === 'overdue' || l.state === 'due'; });
          out.innerHTML = late.length ? late.map(function (l) { return '<p class="soc-line">' + esc(l.state + ': day ' + l.from + '–' + l.to + ' ' + l.goals.join(' ') + ' ' + l.activity) + '</p>'; }).join('') : '<p>Nothing overdue or due for this age.</p>';
          return;
        }
        out.innerHTML = packHtml(model, esc) + '<p class="soc-noprint"><button type="button" class="btn" data-soc-act="print">Print or save as PDF</button></p>';
        if (typeof loadCalPhotos === 'function') loadCalPhotos();
        return;
      }
      if (act === 'print') { window.print(); return; }
      if (act === 'home' || act === 'export-dog') {
        var pid = (root.querySelector('[data-soc-home-pup]') || {}).value || '';
        var pup = (ctx.dogs || []).filter(function (d) { return d.id === pid; })[0];
        if (!pup) { msg('Choose a dog.'); return; }
        if (act === 'export-dog') { download('socialisation-' + (pup.name || 'dog') + '.csv', exportCsv(ctx, { subject_id: pup.id })); return; }
        var lit2 = (ctx.litters || []).filter(function (l) { return l.id === pup.litter_id; })[0] || { id: pup.litter_id || '', dob: pup.dob || '', name: '' };
        root.querySelector('[data-soc-home]').innerHTML = goHomeHtml(goHome(pup, lit2, ctx), esc);
        return;
      }
      if (act === 'save-week' || act === 'save-adult-plan') {
        var box = act === 'save-week' ? root.querySelector('[data-soc-week="' + b.getAttribute('data-week') + '"]') : root.querySelector('[data-soc-adult-plan]');
        var value = oneLine(box ? box.value : '');
        var key = act === 'save-week' ? 'soc.plan.w' + b.getAttribute('data-week') : 'soc.plan.adult';
        var current = ruleOn(ctx.rules, key, ctx.today);
        if (value.length > 500) { msg('That plan is too long to save (500 characters). Shorten it. Nothing was saved.'); return; }
        if (!value) { msg('Type the week, or "none". Nothing was saved.'); return; }
        if (value !== 'none' && !parseWeekValue(value).length) { msg('That plan could not be read. Nothing was saved.'); return; }
        if (current && str(current.value) === value) { msg('Already saved. Nothing new was written.'); return; }
        if (!current && value === (act === 'save-week' ? weekValue(DEFAULT_WEEKS[+b.getAttribute('data-week')]) : adultPlan([], ctx.today).value)) { msg('That is the suggested plan. Nothing was written.'); return; }
        b.disabled = true;
        actions.saveRule(key, value).then(function (r) { b.disabled = false; msg(r && r.ok ? 'Saved.' : 'Not saved.'); if (r && r.ok && actions.redraw) actions.redraw(); }, function () { b.disabled = false; msg('Not saved.'); });
        return;
      }
      if (act === 'save-activity' || act === 'save-adult') {
        var adultMode = act === 'save-adult';
        var goals = pickedGoals(root.querySelector(adultMode ? '[data-soc-adult-goals]' : '[data-soc-act-goals]'));
        if (goals.some(function (g) { return g[0] === 'S'; }) && goals.some(function (g) { return g[0] === 'E'; })) { msg('Use puppy goals or adult goals, not both. Nothing was saved.'); return; }
        var toys = adultMode ? oneLine((root.querySelector('[data-soc-toys]') || {}).value) : '';
        var group = adultMode ? oneLine((root.querySelector('[data-soc-group]') || {}).value) : '';
        var note = oneLine((root.querySelector(adultMode ? '[data-soc-adult-note]' : '[data-soc-act-note]') || {}).value);
        var activity = adultMode ? (toys ? 'Toy rotation' : group ? 'Companion change' : 'Enrichment') : oneLine((root.querySelector('[data-soc-activity]') || {}).value);
        var bits = [toys, group, note].filter(Boolean).join('. ');
        var built = activityFields({
          types: ctx.types, dogs: ctx.dogs || ctx.pups || [],
          kind: adultMode || goals.some(function (g) { return g[0] === 'E'; }) ? 'adult' : 'puppy',
          activity: activity, goals: goals, note: adultMode ? bits : note,
          reaction: adultMode ? '' : (root.querySelector('[data-soc-reaction]') || {}).value,
          date: (root.querySelector(adultMode ? '[data-soc-adult-date]' : '[data-soc-date]') || {}).value,
          today: ctx.today, now: new Date().toISOString(),
          litter_id: adultMode ? '' : (root.querySelector('[data-soc-act-litter]') || {}).value,
          subject_id: adultMode ? (root.querySelector('[data-soc-adult]') || {}).value : (root.querySelector('[data-soc-pup]') || {}).value
        });
        if (built.error) { msg(built.error); return; }
        if (adultMode && !bits && !goals.length) { msg('Type a toy, a companion change, a note, or pick a goal. Nothing was saved.'); return; }
        if (adultMode && !built.fields.subject_id) { msg('Choose the dog. Nothing was saved.'); return; }
        b.disabled = true;
        actions.saveLog(built.fields).then(function (r) { b.disabled = false; msg(r && r.ok ? 'Saved.' : 'Not saved.'); if (r && r.ok && actions.redraw) actions.redraw(); }, function () { b.disabled = false; msg('Not saved.'); });
        return;
      }
      if (act === 'import') {
        b.disabled = true;
        var i = 0;
        function next() {
          if (i >= pending.length) { b.disabled = false; msg('Imported ' + pending.length + '. Rows already on file were skipped.'); if (actions.redraw) actions.redraw(); return; }
          actions.saveLog(pending[i].fields).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; msg('Stopped at row ' + pending[i].row + '. Earlier new rows in this run were saved. Nothing already on file was changed.'); return; }
            i++; next();
          }, function () { b.disabled = false; msg('Not saved.'); });
        }
        next();
        return;
      }
      if (act === 'link') {
        var logId = (root.querySelector('[data-soc-photo-log]') || {}).value || '';
        var fileId = (root.querySelector('[data-soc-photo-file]') || {}).value || '';
        if (!logId || !fileId) { msg('Choose a record and a photo. Nothing was linked.'); return; }
        var already = (ctx.links || []).some(function (l) { return l.from_id === logId && l.to_id === fileId && str(l.role) === 'evidence' && !ymd(l.to_date); });
        if (already) { msg('That photo is already linked. Nothing new was written.'); return; }
        var log = (ctx.logs || []).filter(function (l) { return l.id === logId; })[0];
        b.disabled = true;
        actions.linkFile(logId, fileId, log ? logDay(log) : ctx.today).then(function (r) { b.disabled = false; msg(r && r.ok ? 'Linked.' : 'Not linked.'); if (r && r.ok && actions.redraw) actions.redraw(); }, function () { b.disabled = false; msg('Not linked.'); });
      }
    });
    var file = root.querySelector('[data-soc-file]');
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = previewImport(String(reader.result || ''), ctx);
        pending = res.ready;
        var box = root.querySelector('[data-soc-import]');
        var go = root.querySelector('[data-soc-act="import"]');
        if (go) go.hidden = !res.ready.length;
        box.innerHTML = '<p>' + res.ready.length + ' new, ' + res.skip.length + ' already on file, ' + res.bad.length + ' need a look.</p>' +
          res.bad.slice(0, 12).map(function (x) { return '<p class="soc-line">Row ' + x.row + ': ' + esc(x.why) + '</p>'; }).join('') +
          res.skip.slice(0, 8).map(function (x) { return '<p class="soc-line">Row ' + x.row + ': ' + esc(x.why) + '</p>'; }).join('');
      };
      reader.readAsText(f);
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('[data-soc-goal]');
      if (!b || b.closest('[data-soc-act-goals],[data-soc-adult-goals],.soc-page')) return;
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    });
  }

  return {
    MARK: MARK, GOALS: GOALS, REACTIONS: REACTIONS, FOR_TYPE: FOR_TYPE, DEFAULT_WEEKS: DEFAULT_WEEKS, DEFAULT_ADULT: DEFAULT_ADULT,
    forType: forType, codes: codes, goal: goal, isActivity: isActivity, activityName: activityName,
    encodeNote: encodeNote, parseNote: parseNote, ageOn: ageOn, londonIso: londonIso,
    weekValue: weekValue, parseWeekValue: parseWeekValue, planWeeks: planWeeks, adultPlan: adultPlan,
    gapFor: gapFor, homeLines: homeLines, previewImport: previewImport, templateCsv: templateCsv, exportCsv: exportCsv, exportRows: exportRows,
    activityFields: activityFields, packModel: packModel, packHtml: packHtml, goHome: goHome, goHomeHtml: goHomeHtml,
    photoList: photoList, optionalHtml: optionalHtml, readBox: readBox, pickedGoals: pickedGoals,
    pageHtml: pageHtml, bind: bind
  };
}));
