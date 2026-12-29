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

  function spOne() {
    var w = typeof spW === 'function' ? spW('common_name', 'animal') : 'animal';
    return String(w || 'animal').toLowerCase();
  }
  function pluralWord(w) {
    if (w === 'young') return w;
    var bits = String(w).split(' '), last = bits.pop();
    if (/[^aeiou]y$/.test(last)) last = last.slice(0, -1) + 'ies';
    else last += (/(s|x|z|ch|sh)$/.test(last) ? 'es' : 's');
    bits.push(last);
    return bits.join(' ');
  }
  function spYoung(n) {
    var w = typeof spW === 'function' ? spW('young_word', 'young') : 'young';
    w = String(w || 'young').toLowerCase();
    return n === 1 ? w : pluralWord(w);
  }
  function spGroup(n) {
    var w = typeof spG === 'function' ? spG() : 'birth group';
    w = String(w || 'birth group').toLowerCase();
    return n === 1 ? w : pluralWord(w);
  }
  function spBirth() {
    var w = typeof spW === 'function' ? spW('birth_event_word', 'birth') : 'birth';
    return String(w || 'birth').toLowerCase();
  }
  function spFemale(n) {
    var w = typeof spW === 'function' ? spW('adult_female_word', 'female') : 'female';
    w = String(w || 'female').toLowerCase();
    return n === 1 ? w : pluralWord(w);
  }
  function cap(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function say(s) {
    return String(s || '').replace(/\{(A|As|Y|Ys|G|Gs|B)\}/g, function (_, k) {
      return { A: spOne(), As: (typeof spMany === 'function' ? spMany().toLowerCase() : 'animals'), Y: spYoung(1), Ys: spYoung(2), G: spGroup(1), Gs: spGroup(2), B: spBirth(), F: spFemale(1), Fs: spFemale(2) }[k];
    });
  }

  var GOALS = {
    SG1: { code: 'SG1', kind: 'puppy', title: 'Relaxed with people and other {As}',
      text: 'Staff experienced in {B} and gentle handling. Toys rotated. {Ys} handled by vets, vet nurses and staff. Gentle grooming (brushing, nails, and hair around eyes, ears, paws and bum). Exposure to people of different ages and both genders. {G}-mate play balanced with the risk of infectious disease.' },
    SG2: { code: 'SG2', kind: 'puppy', title: 'Understanding others',
      text: 'Bite inhibition from mum and siblings. A single-born {Y} introduced to similar-aged {Ys} from another {G}, in a controlled way. Exposure to common human gestures and voices. Watching mum with staff.' },
    SG3: { code: 'SG3', kind: 'puppy', title: 'Familiar encounters',
      text: 'Normal house noises (children, voices, doors, hoovers, bustle). Pen and crate training. House, car and plane crates on the premises. Photos of {Ys} so they are used to this before adoption. Grooming started. Short periods away from the dam, with siblings or staff.' },
    SG4: { code: 'SG4', kind: 'puppy', title: 'Investigate different situations',
      text: 'Vet examination room. Toys of different colour, taste, texture and smell. Car journey to the vet. Grooming equipment. Different rooms as {Ys} grow. Natural light in the {Y} rooms.' },
    SG5: { code: 'SG5', kind: 'puppy', title: 'Confident with new things',
      text: 'Toy rotation (balls, kong, wobblers, squeakers), different colours and textures. Grooming. On walks, larger toys such as tunnels and interactive feeders, to encourage investigation.' },
    SG6: { code: 'SG6', kind: 'puppy', title: 'Physical skills',
      text: 'Kong wobbler feeders. Different bowls at weaning, shallow bowls when younger. Toys for {G}-mate play, play rules and bite inhibition.' },
    SG7: { code: 'SG7', kind: 'puppy', title: 'Parent skills',
      text: 'As {Ys} grow and teeth bud, mum has time out. Sibling relationships and positive play. Staff watch for maternal stress and encourage breaks.' },
    SG8: { code: 'SG8', kind: 'puppy', title: 'A wide range of stimuli',
      text: 'Non-slip textures. Staff encourage maternal licking, not excessive licking. A variety of toys. Staff interaction. A warm birthing environment, heating and disposable bedding. Natural daylight. Cleanliness to support later toilet training.' },
    EG1: { code: 'EG1', kind: 'adult', title: 'Natural behaviour',
      text: 'A variety of toys, including chewing, treat dispensers, meal wobblers and bones. Green areas for digging, rolling, running and playing when safe (restricted while raising {Ys}, for sterility). Toys chosen for sight, smell and texture. Communal areas for companionship.' },
    EG2: { code: 'EG2', kind: 'adult', title: 'Exercise',
      text: 'Many cabins have daily access to an exercise area, many of them communal. Field areas on site. Lead training from 3 months, once vaccinations are complete. {As} with limited access are exercised by staff. At least 30 minutes a day for {As} and {Ys} over 6 weeks.' },
    EG3: { code: 'EG3', kind: 'adult', title: 'Variety',
      text: 'Sleeping cabins are changed for a different cabin experience and different companions. Varied outdoor areas (steps, raised platforms, grass, patio, views). Toys are rotated, with treat dispensers for renewed interest.' },
    EG4: { code: 'EG4', kind: 'adult', title: 'Play with other {As}',
      text: 'Communal runs and a large fenced field. Some {As} are housed alone at times (entire males, or for season, temperament or health). Where appropriate, {As} share a cabin overnight. {As} in the house have play time if access is limited or they are under vet care.' },
    EG5: { code: 'EG5', kind: 'adult', title: 'Learn and develop',
      text: 'Pen and crate training. Car training. Socialisation with other {As} by changing groups and area. Educational and anti-boredom toys. Contact with staff and visitors.' },
    EG6: { code: 'EG6', kind: 'adult', title: 'Reducing stress',
      text: 'Anti-boredom and chewing toys, companionship, wobbler feeders, a complete diet, grooming, and flea and worm treatment. {Fs} in season are kept away from males.' },
    EG7: { code: 'EG7', kind: 'adult', title: 'Choices and control',
      text: 'Levels and steps, varied surfaces, toys for playing alone or in a group, choice of where to be, choice of when to interact, and choice of companions.' },
    EG8: { code: 'EG8', kind: 'adult', title: 'Preventing abnormal behaviour',
      text: 'Cabins sized for the {As} in them. Variety of area and toys, with toys rotated. Positive reinforcement. Exercise access, vet and dental checks, parasite control and a complete food.' }
  };

  /* Suggested weeks. Welsh guidance sets the day-14 noise, day-21 people and 6-week exercise lines.
     The programme itself does not name weeks, so every line stays editable and nothing is written
     until someone saves a week. */
  var DEFAULT_WEEKS = [
    week(0, 0, 6, [
      item(['SG8'], 'Warm birth pen, bedding, daylight and cleanliness', 'plan'),
      item(['SG7'], 'Watch mum and offer a break if she is stressed', 'plan'),
      item(['SG2'], '{G}-mates stay together', 'plan')
    ]),
    week(1, 7, 13, [
      item(['SG1'], 'Gentle handling by staff', 'plan'),
      item(['SG8'], 'Staff nearby, clean bedding and daylight', 'plan')
    ]),
    week(2, 14, 20, [
      item(['SG3'], 'Low-level household noise from day 14', 'welsh'),
      item(['SG1'], 'Gentle handling', 'plan'),
      item(['SG2'], 'Time with mum, {G}-mates and everyday voices', 'plan')
    ]),
    week(3, 21, 27, [
      item(['SG1'], 'A variety of people every day from day 21', 'welsh'),
      item(['SG2'], 'Everyday gestures and voices', 'plan'),
      item(['SG3'], 'A short time away from mum, with {G}-mates or staff', 'plan'),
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
      item(['SG3'], 'Photos, so {Ys} are used to a camera', 'plan')
    ]),
    week(7, 49, 55, [
      item(['SG5'], 'Larger toys, tunnels or feeders, when a walk is appropriate', 'plan'),
      item(['SG1'], 'People every day', 'welsh'),
      item(['SG6'], 'Play between {G}-mates, with a break if it gets sharp', 'plan')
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
    item(['EG4'], 'Play with other {As} where it is appropriate', 'plan'),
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
  /* the packs show what a person typed; a script's text stays in the record and the CSV (staff/lib/show-note.js) */
  function shownNote(p, log) {
    if (typeof BLDShowNote !== 'undefined') p.text = BLDShowNote.human(p.text, { table: 'check_log', col: 'note', how: log && log.how_recorded });
    return p;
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
      if ((exerciseKeys(key) || key === 'toys') && !l.subject_id && !l.litter_id && inWindow(logDay(l), born, today)) return true;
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
        out.push({ title: (litter.name || cap(spGroup(1))) + ': birth date not recorded', sub: 'Age goals cannot be checked until the ' + spGroup(1) + ' has a birth date.', go: 'soc', tone: '', kind: 'job' });
        return;
      }
      var late = gap.lines.filter(function (l) { return l.state === 'overdue'; });
      if (!late.length) return;
      var codes = [];
      late.forEach(function (l) { l.goals.forEach(function (g) { if (codes.indexOf(g) < 0) codes.push(g); }); });
      out.push({
        title: (litter.name || cap(spGroup(1))) + ': ' + late.length + ' socialisation goal' + (late.length === 1 ? '' : 's') + ' overdue for their age',
        sub: codes.slice(0, 6).join(', ') + (codes.length > 6 ? '…' : '') + '. A plain tick is not counted as a named goal.',
        go: 'soc', tone: '', kind: 'job'
      });
    });
    return out;
  }

  /* ---- import and export. A second run skips a row that is already on file. Nothing is rewritten. ---- */
  var IMPORT_HEAD = ['date', 'litter', 'litter_id', 'puppy', 'puppy_id', 'activity', 'goal', 'note', 'reaction', 'photo_url', 'video_url', 'filename'];
  /* The save script refuses a file whose base64 is longer than this. Photos are reduced first. Videos are links, not copies. */
  var MAX_FILE_B64 = 1800000;

  function validDate(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    var p = d.split('-').map(Number), t = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return t.getUTCFullYear() === p[0] && t.getUTCMonth() === p[1] - 1 && t.getUTCDate() === p[2];
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /** A date written in a file name. Blank when there is none. Ambiguous UK/US numbers are not guessed. */
  function dateFromName(name) {
    var s = String(name || '');
    var iso = s.match(/(20\d{2})[-_.](\d{2})[-_.](\d{2})/);
    if (iso) { var d = iso[1] + '-' + iso[2] + '-' + iso[3]; return validDate(d) ? { date: d } : { date: '' }; }
    var compact = s.match(/(20\d{2})(\d{2})(\d{2})/);
    if (compact) { var c = compact[1] + '-' + compact[2] + '-' + compact[3]; return validDate(c) ? { date: c } : { date: '' }; }
    var dmy = s.match(/(?:^|[^0-9])(\d{2})[-_.](\d{2})[-_.](20\d{2})(?:[^0-9]|$)/);
    if (dmy) {
      var a = +dmy[1], b = +dmy[2];
      if (a > 12 && b >= 1 && b <= 12) return { date: dmy[3] + '-' + pad2(b) + '-' + pad2(a) };
      if (b > 12 && a >= 1 && a <= 12) return { date: dmy[3] + '-' + pad2(a) + '-' + pad2(b) };
      if (a >= 1 && a <= 12 && b >= 1 && b <= 12) return { date: '', ambiguous: true };
    }
    return { date: '' };
  }
  /** JPEG capture date (DateTimeOriginal), or '' when the file does not say. */
  function dateFromExif(bytes) {
    if (!bytes || bytes.length < 16) return '';
    var b = function (i) { return bytes[i] & 255; };
    if (b(0) !== 0xFF || b(1) !== 0xD8) return '';
    var i = 2;
    while (i + 4 < bytes.length) {
      if (b(i) !== 0xFF) return '';
      var marker = b(i + 1);
      if (marker === 0xDA || marker === 0xD9) return '';
      var len = (b(i + 2) << 8) + b(i + 3);
      if (len < 2 || i + 2 + len > bytes.length) return '';
      if (marker === 0xE1 && b(i + 4) === 0x45 && b(i + 5) === 0x78 && b(i + 6) === 0x69 && b(i + 7) === 0x66) {
        var text = '';
        for (var k = i + 4; k < i + 2 + len; k++) { var ch = b(k); text += (ch >= 32 && ch < 127) ? String.fromCharCode(ch) : ' '; }
        var m = text.match(/(20\d{2}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/);
        if (m) { var d = m[1] + '-' + m[2] + '-' + m[3]; if (validDate(d)) return d; }
      }
      i += 2 + len;
    }
    return '';
  }
  function exifStamp(s) {
    var m = String(s || '').match(/(20\d{2}):(\d{2}):(\d{2})/);
    if (!m) return '';
    var d = m[1] + '-' + m[2] + '-' + m[3];
    return validDate(d) ? d : '';
  }
  function isHttps(url) { return /^https:\/\/[^\s"'<>]{3,2000}$/i.test(str(url)); }
  function driveId(url) {
    var s = str(url);
    var m = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) || s.match(/[?&]id=([A-Za-z0-9_-]+)/);
    return m ? m[1] : '';
  }
  function driveLink(id) { return id ? 'https://drive.google.com/file/d/' + id + '/view' : ''; }
  function videoIsClip(url) { return /^https:\/\/share\.puppyclassroom\.com\/v\/[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(str(url)); }
  function limitWords(maxBytes) {
    var kb = maxBytes > 0 ? ' The saved-file limit is ' + Math.round(maxBytes / 1024) + ' KB.' : '';
    return 'Photos are reduced before they are saved.' + kb + ' A file still over about 1.3 MB cannot be sent. Videos are not copied in: paste an https link (a Drive share link, or a video share link).';
  }
  /** Folder "Name_Social" matches one dog of that name. "Puppies_Social" matches no single dog. */
  function suggestFromFolder(folderName, dogs) {
    var m = /^(.*)_Social$/i.exec(str(folderName));
    if (!m) return { id: '', litter_id: '', label: '' };
    var name = m[1].trim().toLowerCase();
    if (name === 'puppies' || name === 'puppy' || name === 'retired dogs') return { id: '', litter_id: '', label: '' };
    var hits = (dogs || []).filter(function (d) { return str(d.name).toLowerCase() === name; });
    if (hits.length !== 1) return { id: '', litter_id: '', label: '' };
    var litter = hits[0].puppy === false ? '' : (hits[0].litter_id || '');
    return { id: hits[0].id, litter_id: litter, label: hits[0].name || '' };
  }
  function sizeProblem(bytes, maxBytes) {
    if (!bytes || bytes < 1) return '';
    if (maxBytes > 0 && bytes > maxBytes) return 'Too large for the hub limit (' + Math.round(maxBytes / 1024) + ' KB).';
    if (Math.ceil(bytes * 4 / 3) > MAX_FILE_B64) return 'Too large to send (about 1.3 MB).';
    return '';
  }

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

  function linkedTo(logId, fileId, ctx) {
    if (!logId || !fileId) return false;
    return (ctx.links || []).some(function (l) { return l.from_id === logId && l.to_id === fileId && str(l.role) === 'evidence' && !ymd(l.to_date); });
  }
  /* A birth litter stays on an adult dog. Only a dog still in that litter counts as a puppy. */
  function puppyLitter(dog, ctx) {
    if (!dog || dog.puppy === false || !dog.litter_id) return '';
    if (dog.puppy === true) return dog.litter_id;
    var current = false;
    (ctx.litters || []).some(function (l) { if (l.id === dog.litter_id) current = true; });
    return current ? dog.litter_id : '';
  }
  function mediaOn(log, url, ctx) {
    if (!log || !url) return false;
    var id = '';
    (ctx.files || []).forEach(function (f) {
      if (f.url === url || (driveId(f.url) && driveId(f.url) === driveId(url))) id = f.id;
    });
    if (!id) return false;
    return (ctx.links || []).some(function (l) { return l.from_id === log.id && l.to_id === id && str(l.role) === 'evidence' && !ymd(l.to_date); });
  }
  /* A camera name repeats. It counts as the same photo only when that file is already linked to this activity. */
  function localAlready(log, name, ctx) {
    if (!log || !log.id || !str(name)) return false;
    var want = str(name).toLowerCase(), jpg = want.replace(/\.\w+$/, '') + '.jpg', ids = {};
    (ctx.links || []).forEach(function (l) {
      if (l.from_id === log.id && str(l.role) === 'evidence' && !ymd(l.to_date)) ids[l.to_id] = 1;
    });
    return (ctx.files || []).some(function (f) {
      if (!ids[f.id]) return false;
      var n = str(f.name).toLowerCase();
      return n === want || n === jpg;
    });
  }
  function judgeDraft(d, ctx) {
    ctx = ctx || {};
    d = d || {};
    var date = ymd(d.date), note = oneLine(d.note), activity = oneLine(d.activity) || (note ? note.slice(0, 180) : '');
    if (d.ambiguous && !date) return { state: 'bad', why: 'The date in the file name could be day-month or month-day. Type the date.' };
    if (!date) return { state: 'bad', why: 'Type the date.' };
    if (ctx.today && date > ctx.today) return { state: 'bad', why: 'That date is in the future.' };
    if (!d.litter_id && !d.subject_id) return { state: 'bad', why: 'Choose the ' + spGroup(1) + ' or the ' + spOne() + '.' };
    var dog = null;
    if (d.subject_id) (ctx.dogs || []).some(function (x) { if (x.id === d.subject_id) { dog = x; return true; } });
    var born = puppyLitter(dog, ctx);
    if (dog && dog.puppy === false && d.litter_id && !born) d.litter_id = '';
    if (d.subject_id && d.litter_id && born !== d.litter_id) return { state: 'bad', why: 'That ' + spYoung(1) + ' is not in this ' + spGroup(1) + '.' };
    if (!activity) return { state: 'bad', why: 'Type what this shows.' };
    if (d.videoFile && !str(d.videoUrl)) return { state: 'bad', why: 'Paste a video link. Videos are not copied into the hub.' };
    if (d.photoUrl && !isHttps(d.photoUrl)) return { state: 'bad', why: 'The photo link must start with https://' };
    if (d.videoUrl && !isHttps(d.videoUrl)) return { state: 'bad', why: 'The video link must start with https://' };
    var big = d.videoFile ? '' : sizeProblem(d.size, ctx.maxBytes || 0);
    if (big && !d.photoUrl && d.bytes) return { state: 'bad', why: big };
    var goals = d.goals || [];
    var hasE = goals.some(function (g) { return g[0] === 'E'; });
    var hasS = goals.some(function (g) { return g[0] === 'S'; });
    if (hasE && hasS) return { state: 'bad', why: 'Use ' + spYoung(1) + ' goals or adult goals, not both.' };
    var litterId = d.litter_id || born;
    var kind = litterId ? 'puppy' : (hasS ? '' : (d.subject_id ? 'adult' : 'puppy'));
    if (!kind) return { state: 'bad', why: 'Choose the ' + spGroup(1) + ' for ' + spYoung(1) + ' goals.' };
    var built = activityFields({
      types: ctx.types, dogs: ctx.dogs, kind: kind, activity: activity, goals: goals, note: note,
      reaction: d.reaction, date: date, today: ctx.today, litter_id: litterId, subject_id: d.subject_id, how: 'import'
    });
    if (built.error) return { state: 'bad', why: built.error };
    var dup = null;
    standing(ctx.logs).forEach(function (l) { if (!dup && sameActivity(l, built.fields)) dup = l; });
    var media = [];
    if (d.photoUrl) media.push({ kind: 'link', url: d.photoUrl, name: d.name || 'photo' });
    if (d.videoUrl) media.push({ kind: videoIsClip(d.videoUrl) ? 'clip' : 'link', url: d.videoUrl, name: d.name || 'video', mime: d.mime || 'video/mp4' });
    if (d.local) media.push({ kind: 'file', name: d.name || '', local: true });
    var fresh = media.some(function (item) { return item.url && !mediaOn(dup, item.url, ctx); });
    var localNew = !!(d.local && !localAlready(dup, d.name, ctx));
    if (dup && !fresh && !localNew) return { state: 'skip', why: 'Already on file.', fields: built.fields };
    return { state: 'ready', why: dup ? 'Already on file. The new photo or video will be linked.' : '', fields: dup ? null : built.fields, linkOnly: !!dup, logId: dup ? dup.id : '', subject_id: d.subject_id || (dup && dup.subject_id) || '', media: media, date: date };
  }
  function draftsFromDrive(files, ctx) {
    return (files || []).map(function (f, i) {
      var named = dateFromName(f.name);
      var date = exifStamp(f.capture) || named.date || '';
      var who = suggestFromFolder(f.folder || '', (ctx && ctx.dogs) || []);
      var link = f.url || driveLink(f.id), video = /^video\//.test(f.mime || '');
      return {
        n: i + 1, name: f.name || '', date: named.ambiguous && !exifStamp(f.capture) ? '' : date,
        ambiguous: !!(named.ambiguous && !exifStamp(f.capture)),
        litter_id: who.litter_id || '', subject_id: who.id || '', note: '', goals: [], reaction: '',
        photoUrl: video ? '' : link, videoUrl: video ? link : '', mime: f.mime || '', suggested: who.label || '', driveId: f.id || ''
      };
    });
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
      var photoUrl = cellOf(row, map, 'photo_url'), videoUrl = cellOf(row, map, 'video_url'), filename = cellOf(row, map, 'filename');
      var named = filename ? dateFromName(filename) : { date: '' };
      var dropped = filename && ctx.filesByName ? ctx.filesByName[filename.toLowerCase()] : null;
      if (!date && dropped && ymd(dropped.date)) date = ymd(dropped.date);
      if (!date && named.date) date = named.date;
      if (!date && !activity && !note && !cellOf(row, map, 'litter') && !cellOf(row, map, 'goal') && !photoUrl && !videoUrl && !filename) return;
      var why = '';
      if (named.ambiguous && !ymd(cellOf(row, map, 'date')) && !(dropped && ymd(dropped.date))) why = 'The date in the file name could be day-month or month-day. Type the date.';
      else if (!date) why = 'Type the date.';
      else if (ctx.today && date > ctx.today) why = 'That date is in the future.';
      else if (!activity) why = 'Activity is needed.';
      else if (activity.length > 180) why = 'Shorten the activity (180 characters).';
      else if (/[|;]/.test(activity)) why = 'Leave | and ; out of the activity.';
      else if (/^[=+\-@]/.test(activity) || /^[=+\-@]/.test(note)) why = 'Do not start a cell with = + - or @.';
      else if (reaction && !REACT_SET[reaction]) why = 'Reaction must be confident, neutral, cautious or worried, or blank.';
      else if (photoUrl && !isHttps(photoUrl)) why = 'The photo link must start with https://';
      else if (videoUrl && !isHttps(videoUrl)) why = 'The video link must start with https://';
      else if (filename && !photoUrl && !videoUrl && ctx.filesByName && !dropped) why = 'No added file is named ' + filename + '.';
      var hasE = goals.some(function (g) { return g[0] === 'E'; });
      var hasS = goals.some(function (g) { return g[0] === 'S'; });
      var litterNamed = !!(cellOf(row, map, 'litter') || cellOf(row, map, 'litter_id'));
      if (!why && hasE && hasS) why = 'Use ' + spYoung(1) + ' goals (SG) or adult goals (EG), not both.';
      var kind = hasE && !hasS && !litterNamed ? 'adult' : 'puppy';
      var litter = null, pup = null;
      if (!why) {
        var lf = findOne(ctx.litters, cellOf(row, map, 'litter_id'), cellOf(row, map, 'litter'), function (x) { return x.name || x.label || ''; });
        if (lf.why && (kind === 'puppy' || cellOf(row, map, 'litter') || cellOf(row, map, 'litter_id'))) why = lf.why;
        else litter = lf.hit;
        if (!why && kind === 'puppy' && !litter) why = 'Name the ' + spGroup(1) + '.';
      }
      if (!why && (cellOf(row, map, 'puppy') || cellOf(row, map, 'puppy_id'))) {
        var pool = (ctx.dogs || ctx.pups || []).filter(function (d) {
          if (kind === 'adult') return true;
          return d.puppy !== false && (!litter || d.litter_id === litter.id);
        });
        var pf = findOne(pool, cellOf(row, map, 'puppy_id'), cellOf(row, map, 'puppy'), function (x) { return x.name || ''; });
        if (pf.why) why = pf.why;
        else pup = pf.hit;
        if (!why && !pup) why = 'Name the ' + spYoung(1) + ', or leave the name blank for the whole ' + spGroup(1) + '.';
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
      var media = [];
      if (photoUrl) media.push({ kind: 'link', url: photoUrl, name: filename || 'photo' });
      if (videoUrl) media.push({ kind: videoIsClip(videoUrl) ? 'clip' : 'link', url: videoUrl, name: filename || 'video' });
      if (!photoUrl && !videoUrl && filename && dropped) media.push({ kind: 'file', name: filename, local: true });
      var key = [date, fields.check_type_id, fields.litter_id || '', fields.subject_id || '', fields.item, parsedKey.goals.join(' '), parsedKey.text, reaction, photoUrl, videoUrl, filename.toLowerCase()].join('|');
      var dupLog = null;
      have.forEach(function (l) { if (!dupLog && sameActivity(l, fields)) dupLog = l; });
      var mediaNew = media.some(function (item) { return item.url && !mediaOn(dupLog, item.url, ctx); });
      if ((dupLog && !mediaNew) || seen[key]) { skip.push({ row: n, why: 'Already on file.' }); return; }
      seen[key] = 1;
      ready.push({ row: n, fields: dupLog ? null : fields, linkOnly: !!dupLog, logId: dupLog ? dupLog.id : '', media: media, date: date });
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
        var own = l.litter_id === filter.litter_id || (filter.pupIds && filter.pupIds[l.subject_id]);
        var siteWide = (exerciseKeys(key) || key === 'toys') && !l.subject_id && !l.litter_id && inWindow(logDay(l), born, ctx.today);
        if (!own && !siteWide) return false;
      }
      return true;
    }).map(function (l) {
      var parsed = parseNote(l.note), day = logDay(l), born = bornOf[l.litter_id] || '';
      var age = ageOn(born, day), media = linkedMedia(l, ctx);
      return {
        date: day, litter: nameL[l.litter_id] || '', litter_id: l.litter_id || '',
        puppy: nameD[l.subject_id] || '', puppy_id: l.subject_id || '',
        activity: activityName(l) || (typeKeyOf(types, l.check_type_id) || ''),
        goal: parsed.goals.join(' '), note: isActivity(l) ? parsed.text : (parsed.goals.length ? parsed.text : str(l.note)),
        reaction: parsed.reaction, photo_url: media.photo_url, video_url: media.video_url, filename: media.filename,
        age_days: age ? String(age.days) : '', age_weeks: age ? String(age.weeks) : '',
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
    if (o.kind !== 'adult' && !o.litter_id) return { error: 'Choose the ' + spGroup(1) + '. Nothing was saved.' };
    if (o.subject_id && o.dogs) {
      var dog = null;
      (o.dogs || []).some(function (d) { if (d.id === o.subject_id) { dog = d; return true; } });
      if (o.litter_id && dog && dog.litter_id !== o.litter_id) return { error: 'That ' + spYoung(1) + ' is not in this ' + spGroup(1) + '. Nothing was saved.' };
    }
    var fields = { check_type_id: type.id, item: MARK + activity, outcome: 'ok', happened_at: day === o.today && o.now ? o.now : londonIso(day), note: note, how_recorded: o.how === 'import' ? 'import' : 'typed' };
    if (o.litter_id) fields.litter_id = o.litter_id;
    if (o.subject_id) fields.subject_id = o.subject_id;
    if (o.today && daysBetween(day, o.today) >= 7) fields.confirm_unusual = 'yes';
    if (!fields.note) delete fields.note;
    return { fields: fields };
  }

  /* ---- drawing. Optional, and empty until someone types or taps a chip. ---- */
  var STYLE = '.soc-box{margin:8px 0}.soc-box summary{min-height:44px;display:flex;align-items:center;cursor:pointer}' +
    '.soc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.soc-chips .btn{white-space:normal;text-align:left}.soc-chips .btn[aria-pressed="true"]{border-color:var(--ink)}' +
    '.soc-page section.card{display:flex;flex-direction:column;gap:12px;padding:12px}' +
    '.soc-page section.card>*{margin:0}' +
    '.soc-page{overflow-wrap:anywhere}.soc-page label{min-width:0;max-width:100%}.soc-page select,.soc-page input,.soc-page textarea{max-width:100%;min-width:0;box-sizing:border-box}' +
    '.soc-page section.card>:empty{display:none}' +
    '.soc-page .soc-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0}' +
    '.soc-page label{display:block;margin:0}.soc-page :is(input,select,textarea){width:100%;max-width:40rem;box-sizing:border-box;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:var(--radius)}' +
    '.soc-line{border-bottom:1px solid var(--line);padding:8px 0}.soc-pack h3{margin:16px 0 6px}' +
    '@media print{#nav,#chips,.soc-noprint{display:none!important}#socPrint{display:block!important}' +
      'body.soc-printing-pack .soc-page>section:not([data-soc-pack-sec]){display:none!important}' +
      'body.soc-printing-home .soc-page>section:not([data-soc-home-sec]){display:none!important}}';

  function ensureStyle() {
    if (typeof document === 'undefined' || document.getElementById('soc-plan-css')) return;
    var st = document.createElement('style'); st.id = 'soc-plan-css'; st.textContent = STYLE;
    document.head.appendChild(st);
  }
  function chipButtons(e, kind, pressed) {
    var on = {};
    (pressed || []).forEach(function (g) { on[g] = 1; });
    return codes(kind).map(function (g) {
      return '<button type="button" class="btn quiet" data-soc-goal="' + e(g.code) + '" data-soc-kind="' + e(g.kind) + '" title="' + e(g.code) + '" aria-pressed="' + (on[g.code] ? 'true' : 'false') + '" aria-label="' + e(g.code + ': ' + say(g.title)) + '">' + e(say(g.title)) + '</button>';
    }).join('');
  }
  function linkedMedia(log, ctx) {
    var photo = '', video = '', name = '', ids = {};
    (ctx.links || []).forEach(function (l) {
      if (!l || l.from_id !== log.id || str(l.role) !== 'evidence' || ymd(l.to_date)) return;
      ids[l.to_id] = 1;
    });
    (ctx.files || []).forEach(function (f) {
      if (!f || !ids[f.id]) return;
      var url = str(f.url) || (f.drive_file_id ? 'https://drive.google.com/file/d/' + f.drive_file_id + '/view' : '');
      var videoFile = videoIsClip(url) || /^video\//.test(str(f.mime)) || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(str(f.name));
      if (videoFile) { if (!video && url) video = url; if (!name && f.name) name = f.name; }
      else if (url && !photo) { photo = url; if (f.name) name = f.name; }
      else if (!name && f.name) name = f.name;
    });
    return { photo_url: photo, video_url: video, filename: name };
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
  /** typed: a note the job's own box already holds; kept, after what we did, never replaced */
  function readBox(root, typed) {
    if (!root || !root.querySelector) return '';
    var box = root.querySelector('[data-soc-box]');
    if (!box) return '';
    var note = box.querySelector('[data-soc-note]'), said = [note ? oneLine(note.value).trim() : '', oneLine(typed).trim()].filter(Boolean).join(' \u00b7 ');
    return encodeNote(pickedGoals(box), said, '');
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
      out.push({ logId: l.from_id, fileId: f.id, name: f.name || 'Photo', driveId: f.drive_file_id || driveId(f.url) || '', day: ymd(l.from_date) });
    });
    return out;
  }

  function packModel(litter, pups, ctx) {
    var gap = gapFor(litter, pups, ctx.logs, ctx.types, ctx.rules, ctx.today);
    var mine = litterLogs(ctx.logs, ctx.types, litter.id, (pups || []).map(function (p) { return p.id; }), gap.born, ctx.today);
    var daily = [], exercise = [], toys = [], activities = [];
    mine.forEach(function (row) {
      var rec = { day: row.day, age: row.day && gap.born ? ageOn(gap.born, row.day) : null, who: str(row.log.taken_by), note: shownNote(parseNote(row.log.note), row.log), item: activityName(row.log), key: row.key, id: row.log.id, puppy: row.log.subject_id || '' };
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
    var h = '<article class="soc-pack" id="socPrint"><h2>' + e(model.litter.name || cap(spGroup(1))) + '</h2>';
    h += '<p>' + e(model.born ? 'Born ' + model.born + '. ' + ageWords(model.age) + '.' : 'No birth date, so ages are not shown.') + '</p>';
    h += '<h3>Programme</h3>';
    model.goals.forEach(function (g) { h += '<p><b>' + e(g.code + ' ' + say(g.title)) + '.</b> ' + e(say(g.text)) + '</p>'; });
    h += '<h3>Plan against what is recorded</h3>';
    if (!model.lines.length) h += '<p>No plan lines.</p>';
    model.lines.forEach(function (l) {
      h += '<p class="soc-line">' + e('Day ' + l.from + '–' + l.to + ' · ' + l.goals.join(' ') + ' · ' + say(l.activity)) + ' <b>' + e(l.state) + '</b></p>';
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
      return say(r.item) + (r.note.goals.length ? ' (' + r.note.goals.join(' ') + ')' : '') + (r.note.reaction ? ', ' + r.note.reaction : '') + (r.note.text ? '. ' + say(r.note.text) : '');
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
    var h = '<article class="soc-pack"><h2>Go-home socialisation: ' + e(model.pup.name || cap(spYoung(1))) + '</h2>';
    h += '<p>' + e(ageWords(model.age)) + (model.born ? e('. Born ' + model.born + '.') : '') + '</p>';
    model.catalogue.forEach(function (g) {
      var hits = model.goals[g.code] || [];
      h += '<p><b>' + e(g.code + ' ' + say(g.title)) + '.</b> ';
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
    function opt(list, id, label, on) {
      return '<option value="' + e(id) + '"' + (on ? ' selected' : '') + '>' + e(label) + '</option>';
    }
    var litterOpts = '<option value="">Choose a ' + e(spGroup(1)) + '</option>' + litters.map(function (l) { return opt(l, l.id, l.name || cap(spGroup(1)), litters.length === 1); }).join('');
    var dogOpts = '<option value="">Whole ' + e(spGroup(1)) + '</option>' + dogs.map(function (d) {
      return '<option value="' + e(d.id) + '" data-litter="' + e(puppyLitter(d, ctx)) + '">' + e(d.name || cap(spOne())) + '</option>';
    }).join('');
    var adultOpts = '<option value="">Choose a ' + e(spOne()) + '</option>' + dogs.map(function (d) { return opt(d, d.id, d.name || cap(spOne())); }).join('');
    var weeks = planWeeks(ctx.rules, ctx.today);
    var adult = adultPlan(ctx.rules, ctx.today);
    var h = '<div class="soc-page"><h2 class="soc-noprint">Socialisation and enrichment</h2>';
    h += '<p class="mut soc-noprint">The daily record is unchanged. Notes, goals and photos are optional. Nothing already saved is edited.</p><p class="mut" data-soc-said role="status"></p>';
    h += '<section class="card" data-soc-pack-sec><h3 class="soc-noprint">This ' + e(spGroup(1)) + '</h3><label class="soc-noprint">' + e(cap(spGroup(1))) + ' <select data-soc-litter aria-label="' + e(cap(spGroup(1))) + '">' + litterOpts + '</select></label>';
    h += '<div class="soc-row soc-noprint"><button type="button" class="btn" data-soc-act="gap">Show the gap</button> <button type="button" class="btn" data-soc-act="pack">Inspector pack</button> <button type="button" class="btn" data-soc-act="export-litter">Export this ' + e(spGroup(1)) + '</button></div>';
    h += '<div data-soc-out></div></section>';
    h += '<section class="card soc-noprint"><h3>Log an activity</h3><p class="mut">One line for what you did. It does not replace the daily tick.</p>';
    h += '<label>Date <input type="date" data-soc-date max="' + e(ctx.today || '') + '" value="' + e(ctx.today || '') + '" aria-label="Activity date"></label>';
    h += '<label>' + e(cap(spGroup(1))) + ' <select data-soc-act-litter aria-label="Activity ' + e(spGroup(1)) + '">' + litterOpts + '</select></label>';
    h += '<label>' + e(cap(spYoung(1))) + ' (optional) <select data-soc-pup aria-label="' + e(cap(spYoung(1))) + '">' + dogOpts + '</select></label>';
    h += '<label>Activity <input data-soc-activity aria-label="Activity" autocomplete="off"></label>';
    h += '<div class="soc-chips" role="group" aria-label="Goals for this activity" data-soc-act-goals>' + chipButtons(e, 'puppy') + chipButtons(e, 'adult') + '</div>';
    h += '<label>Note (optional) <input data-soc-act-note aria-label="Activity note" autocomplete="off"></label>';
    h += '<label>Reaction (optional) <select data-soc-reaction aria-label="Reaction"><option value="">No reaction</option>' + REACTIONS.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') + '</select></label>';
    h += '<button type="button" class="btn" data-soc-act="save-activity">Save activity</button> <p class="mut" data-soc-msg role="status"></p></section>';
    h += '<section class="card" data-soc-home-sec><h3 class="soc-noprint">Go-home summary</h3><label class="soc-noprint">' + e(cap(spYoung(1))) + ' <select data-soc-home-pup aria-label="Go-home ' + e(spYoung(1)) + '">' + adultOpts + '</select></label>';
    h += '<div class="soc-row soc-noprint"><button type="button" class="btn" data-soc-act="home">Show summary</button> <button type="button" class="btn" data-soc-act="export-dog">Export this ' + e(spOne()) + '</button> <button type="button" class="btn" data-soc-act="print-home">Print summary</button></div><div data-soc-home></div></section>';
    h += '<section class="card soc-noprint"><h3>Week-by-week plan</h3><p class="mut">Suggested from the programme and the Welsh guidance. Each line is days|goal|what to do|plan (or welsh). Separate lines with ;; . Edit, then save that week. Saving writes a new setting. It does not fill in any log.</p>';
    weeks.forEach(function (w) {
      h += '<details><summary>Days ' + w.from + '–' + w.to + (w.saved ? ' (saved)' : ' (suggested)') + '</summary>';
      h += '<textarea data-soc-week="' + w.week + '" aria-label="Plan for days ' + w.from + ' to ' + w.to + '" rows="4">' + e(say(w.value)) + '</textarea>';
      h += '<button type="button" class="btn" data-soc-act="save-week" data-week="' + w.week + '">Save this week</button></details>';
    });
    h += '</section>';
    h += '<section class="card soc-noprint"><h3>Adult enrichment</h3><p class="mut">Toy rotation, a change of group or companion, and a note. Optional. The exercise record is unchanged.</p>';
    h += '<label>' + e(cap(spOne())) + ' <select data-soc-adult aria-label="Adult ' + e(spOne()) + '">' + adultOpts + '</select></label>';
    h += '<label>Date <input type="date" data-soc-adult-date max="' + e(ctx.today || '') + '" value="' + e(ctx.today || '') + '" aria-label="Enrichment date"></label>';
    h += '<div class="soc-chips" role="group" aria-label="Enrichment goals" data-soc-adult-goals>' + chipButtons(e, 'adult') + '</div>';
    h += '<label>Toy rotation (optional) <input data-soc-toys aria-label="Toy rotation" autocomplete="off"></label>';
    h += '<label>Group or companion (optional) <input data-soc-group aria-label="Group or companion change" autocomplete="off"></label>';
    h += '<label>Note (optional) <input data-soc-adult-note aria-label="Enrichment note" autocomplete="off"></label>';
    h += '<button type="button" class="btn" data-soc-act="save-adult">Save enrichment</button>';
    h += '<details><summary>Suggested adult plan' + (adult.saved ? ' (saved)' : '') + '</summary>';
    h += '<textarea data-soc-adult-plan aria-label="Adult enrichment plan" rows="4">' + e(say(adult.value)) + '</textarea>';
    h += '<button type="button" class="btn" data-soc-act="save-adult-plan">Save adult plan</button></details></section>';
    h += '<section class="card soc-noprint"><h3>Import and export</h3>';
    h += '<p class="mut" data-soc-limit>' + e(limitWords(ctx.maxBytes || 0)) + '</p>';
    h += '<p class="mut">Drop photos, add a video link, or use a sheet. A date is taken from the photo or the file name. If it cannot be read, type it. Nothing is written until you save. The same file again skips what is already on file.</p>';
    h += '<div class="soc-row"><label class="btn">Add photos or videos<input type="file" accept="image/*,video/*" multiple class="ev-sr" data-soc-drop aria-label="Add photos or videos"></label>';
    h += '<button type="button" class="btn" data-soc-act="template">Download the template</button>';
    h += '<button type="button" class="btn" data-soc-act="drive">Look in Drive for EN/SOC_proof</button></div>';
    h += '<label>Sheet (optional) <input type="file" accept=".csv,text/csv" data-soc-file aria-label="Activity CSV"></label>';
    h += '<p class="mut">The sheet can name a photo link, a video link and a file name. A file name matches a photo you added. Drive links and other https links are kept as links, not copied.</p>';
    h += '<div data-soc-counts></div><div data-soc-import></div><div data-soc-drafts></div>';
    h += '<button type="button" class="btn" data-soc-act="import" hidden>Save the ready rows</button></section>';
    h += '<section class="card soc-noprint"><h3>Link a photo already saved</h3><p class="mut">Joins a photo already in the hub to a socialisation or enrichment record. The photo itself is not changed.</p>';
    var linkLogs = standing(ctx.logs).filter(function (l) {
      var key = typeKeyOf(ctx.types, l.check_type_id);
      return key === 'socialisation' || key === 'enrichment';
    }).slice(-40);
    var linkPhotos = (ctx.files || []).filter(function (f) {
      return /^image\//.test(str(f.mime)) || /\.(jpe?g|png|webp)$/i.test(str(f.name));
    });
    if (!linkLogs.length) h += '<p class="mut">No record to link yet.</p>';
    else {
      h += '<label>Record <select data-soc-photo-log aria-label="Record to link"><option value="">Choose a record</option>';
      linkLogs.forEach(function (l) {
        var name = activityName(l) || typeKeyOf(ctx.types, l.check_type_id);
        h += '<option value="' + e(l.id) + '">' + e((logDay(l) || '') + ' ' + name) + '</option>';
      });
      h += '</select></label>';
    }
    if (!linkPhotos.length) h += '<p class="mut">No photo saved yet.</p>';
    else {
      h += '<label>Photo <select data-soc-photo-file aria-label="Photo already saved"><option value="">Choose a photo</option>';
      linkPhotos.forEach(function (f) { h += '<option value="' + e(f.id) + '">' + e(f.name || f.id) + '</option>'; });
      h += '</select></label>';
    }
    if (linkLogs.length && linkPhotos.length) h += '<button type="button" class="btn" data-soc-act="link">Link photo</button>';
    h += '</section></div>';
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
    var pending = [], pendingSkip = 0, pendingBad = 0, drafts = [], draftFrom = 0, driveFrom = null;
    function msg(t) { var m = root.querySelector('[data-soc-msg]'); if (m) m.textContent = t || ''; }
    function said(t) { var m = root.querySelector('[data-soc-said]'); if (m) m.textContent = t || ''; }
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
        o.hidden = !!(id && lit !== id);
      });
      if (sel.selectedOptions && sel.selectedOptions[0] && sel.selectedOptions[0].hidden) sel.value = '';
    }
    var litPick = root.querySelector('[data-soc-act-litter]');
    function goalKind() {
      var box = root.querySelector('[data-soc-act-goals]');
      if (!box) return;
      var lit = (root.querySelector('[data-soc-act-litter]') || {}).value || '';
      var pid = (root.querySelector('[data-soc-pup]') || {}).value || '';
      var dog = (ctx.dogs || ctx.pups || []).filter(function (d) { return d.id === pid; })[0];
      var kind = !lit && dog && !dog.puppy && !dog.litter_id ? 'adult' : 'puppy';
      Array.prototype.forEach.call(box.querySelectorAll('[data-soc-goal]'), function (b) {
        var off = b.getAttribute('data-soc-kind') !== kind;
        b.hidden = off;
        b.style.display = off ? 'none' : '';
        if (off) b.setAttribute('aria-pressed', 'false');
      });
    }
    if (litPick) litPick.addEventListener('change', function () { filterPups(); goalKind(); });
    var pupPick = root.querySelector('[data-soc-pup]');
    if (pupPick) pupPick.addEventListener('change', goalKind);
    goalKind();
    filterPups();
    function showGap() {
      var lit = litter();
      var out = root.querySelector('[data-soc-out]');
      if (!out) return;
      if (!lit) { out.textContent = ''; return; }
      var model = packModel(lit, pupsOf(lit.id), ctx);
      var late = model.lines.filter(function (l) { return l.state === 'overdue' || l.state === 'due'; });
      out.innerHTML = late.length ? late.map(function (l) { return '<p class="soc-line">' + esc(l.state + ': day ' + l.from + '–' + l.to + ' ' + l.goals.join(' ') + ' ' + say(l.activity)) + '</p>'; }).join('') : '<p>Nothing overdue or due for this age.</p>';
    }
    var packPick = root.querySelector('[data-soc-litter]');
    if (packPick) packPick.addEventListener('change', showGap);
    if (litter()) showGap();
    root.addEventListener('click', function (ev) {
      var goal = ev.target.closest && ev.target.closest('[data-soc-goal]');
      if (goal && root.contains(goal)) {
        goal.setAttribute('aria-pressed', goal.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        if (goal.closest('[data-draft]')) { readDraftCards(); showCounts(); }
        return;
      }
      var b = ev.target.closest && ev.target.closest('[data-soc-act]');
      if (!b || !root.contains(b)) return;
      var act = b.getAttribute('data-soc-act');
      if (act === 'template') { download('socialisation-activities-template.csv', templateCsv()); return; }
      if (act === 'draft-next' || act === 'draft-prev') {
        readDraftCards();
        var pages = Math.max(1, Math.ceil(drafts.length / 40));
        var page = Math.floor(draftFrom / 40);
        page = act === 'draft-next' ? Math.min(pages - 1, page + 1) : Math.max(0, page - 1);
        draftFrom = page * 40;
        renderDrafts();
        return;
      }
      if (act === 'gap' || act === 'pack' || act === 'export-litter') {
        var lit = litter();
        var out = root.querySelector('[data-soc-out]');
        if (!lit) { if (out) out.textContent = 'Choose a ' + spGroup(1) + '.'; return; }
        var pups = pupsOf(lit.id);
        if (act === 'export-litter') { download('socialisation-' + (String(lit.name || 'litter').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'litter') + '.csv', exportCsv(ctx, { litter_id: lit.id, pupIds: pups.reduce(function (m, p) { m[p.id] = 1; return m; }, {}) })); return; }
        var model = packModel(lit, pups, ctx);
        if (act === 'gap') { showGap(); return; }
        out.innerHTML = packHtml(model, esc) + '<div class="soc-row soc-noprint"><button type="button" class="btn" data-soc-act="print">Print or save as PDF</button></div>';
        if (typeof loadCalPhotos === 'function') loadCalPhotos();
        return;
      }
      if (act === 'print' || act === 'print-home') {
        document.body.classList.remove('soc-printing-pack', 'soc-printing-home');
        document.body.classList.add(act === 'print' ? 'soc-printing-pack' : 'soc-printing-home');
        said(act === 'print' ? 'Ready to print the inspector pack.' : 'Ready to print the summary.');
        window.print();
        return;
      }
      if (act === 'home' || act === 'export-dog') {
        var pid = (root.querySelector('[data-soc-home-pup]') || {}).value || '';
        var pup = (ctx.dogs || []).filter(function (d) { return d.id === pid; })[0];
        if (!pup) { msg('Choose a ' + spOne() + '.'); return; }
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
        if (!current && value === say(act === 'save-week' ? weekValue(DEFAULT_WEEKS[+b.getAttribute('data-week')]) : adultPlan([], ctx.today).value)) { msg('That is the suggested plan. Nothing was written.'); return; }
        b.disabled = true;
        actions.saveRule(key, value).then(function (r) { b.disabled = false; msg(r && r.ok ? 'Saved.' : 'Not saved.'); if (r && r.ok && actions.redraw) actions.redraw(); }, function () { b.disabled = false; msg('Not saved.'); });
        return;
      }
      if (act === 'save-activity' || act === 'save-adult') {
        var adultMode = act === 'save-adult';
        var goals = pickedGoals(root.querySelector(adultMode ? '[data-soc-adult-goals]' : '[data-soc-act-goals]'));
        if (goals.some(function (g) { return g[0] === 'S'; }) && goals.some(function (g) { return g[0] === 'E'; })) { msg('Use ' + spYoung(1) + ' goals or adult goals, not both. Nothing was saved.'); return; }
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
        if (adultMode && !built.fields.subject_id) { msg('Choose the ' + spOne() + '. Nothing was saved.'); return; }
        b.disabled = true;
        actions.saveLog(built.fields).then(function (r) { b.disabled = false; msg(r && r.ok ? 'Saved.' : 'Not saved.'); if (r && r.ok && actions.redraw) actions.redraw(); }, function () { b.disabled = false; msg('Not saved.'); });
        return;
      }
      if (act === 'drive') {
        if (!actions.listSocial) { msg('Drive lookup is not available here.'); return; }
        readDraftCards();
        b.disabled = true;
        actions.listSocial(driveFrom).then(function (list) {
          b.disabled = false;
          if (!list || list.error) { msg((list && list.error) || 'Drive could not be read.'); return; }
          var have = {};
          drafts.forEach(function (d) { if (d.driveId) have[d.driveId] = 1; });
          draftsFromDrive(list.files || [], ctx).forEach(function (d) {
            if (d.driveId && have[d.driveId]) return;
            drafts.push(d);
          });
          driveFrom = list.next || null;
          renderDrafts();
          showCounts();
          if (list.capped) msg('More files are still in the folder. Save these, then look again.');
        }, function () { b.disabled = false; msg('Drive could not be read.'); });
        return;
      }
      if (act === 'import') {
        readDraftCards();
        var byFile = {}, used = {};
        drafts.forEach(function (d) { if (d.name && d.file) byFile[d.name.toLowerCase()] = d; });
        var batch = [], stillPending = [];
        pending.forEach(function (item) {
          var local = (item.media || []).filter(function (m) { return m.local && m.name; })[0];
          var hit = local && byFile[String(local.name).toLowerCase()];
          if (hit) { item.file = hit.file; used[hit.name.toLowerCase()] = hit; }
          var live = absorb(item);
          if (live) { batch.push({ item: live, pending: item, draft: hit || null }); stillPending.push(item); }
          else pendingSkip++;
        });
        pending = stillPending;
        drafts.forEach(function (d) {
          if (d.name && used[d.name.toLowerCase()]) return;
          var j = judgeDraft(d, ctx);
          if (j.state !== 'ready') return;
          j.file = d.file;
          j.subject_id = d.subject_id || j.subject_id;
          batch.push({ item: j, draft: d });
        });
        if (!batch.length) {
          msg(pendingSkip ? 'Already on file. Nothing new was written.' : 'Nothing is ready. Fill the dates and what each one shows.');
          if (!drafts.length && !pending.length && actions.redraw) actions.redraw();
          else { renderDrafts(); showCounts(); }
          return;
        }
        b.disabled = true;
        var i = 0, saved = 0;
        function next() {
          if (i >= batch.length) {
            b.disabled = false;
            msg('Saved ' + saved + '.' + (drafts.length ? ' ' + drafts.length + ' still need a date and a description.' : ' Already on file was skipped.'));
            if (!drafts.length && !pending.length && actions.redraw) actions.redraw();
            else { renderDrafts(); showCounts(); }
            return;
          }
          var job = batch[i];
          var live = absorb(job.item);
          if (!live) {
            dropJob(job);
            i++; next(); return;
          }
          saveReady(live).then(function (r) {
            if (r && r.logId) { live.logId = r.logId; live.linkOnly = true; live.fields = null; }
            if (!r || !r.ok) { b.disabled = false; msg('Stopped. ' + saved + ' saved. Press save again for the rest. Nothing already on file was changed.'); renderDrafts(); showCounts(); return; }
            saved++;
            dropJob(job);
            i++; next();
          }, function (err) { b.disabled = false; msg(err && err.message ? err.message : 'Not saved.'); });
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
    function showCounts() {
      readDraftCards();
      var dReady = 0, dSkip = 0, dBad = 0;
      drafts.forEach(function (d) {
        var j = judgeDraft(d, ctx);
        if (j.state === 'ready') dReady++;
        else if (j.state === 'skip') dSkip++;
        else dBad++;
      });
      var box = root.querySelector('[data-soc-counts]');
      if (box) box.textContent = 'To import ' + (pending.length + dReady) + '. Already on file ' + (pendingSkip + dSkip) + '. Problem ' + (pendingBad + dBad) + '.';
      var go = root.querySelector('[data-soc-act="import"]');
      if (go) go.hidden = !(pending.length + dReady);
    }
    function litterOpts(selected) {
      return '<option value="">Choose a ' + esc(spGroup(1)) + '</option>' + (ctx.litters || []).map(function (l) {
        return '<option value="' + esc(l.id) + '"' + (l.id === selected ? ' selected' : '') + '>' + esc(l.name || cap(spGroup(1))) + '</option>';
      }).join('');
    }
    function dogOpts(selected) {
      return '<option value="">Choose a ' + esc(spOne()) + '</option>' + (ctx.dogs || []).map(function (d) {
        return '<option value="' + esc(d.id) + '" data-litter="' + esc(puppyLitter(d, ctx)) + '"' + (d.id === selected ? ' selected' : '') + '>' + esc(d.name || cap(spOne())) + '</option>';
      }).join('');
    }
    function needsMedia(item, log) {
      var media = item.media || [];
      if (media.some(function (m) { return m.url && !mediaOn(log, m.url, ctx); })) return true;
      return media.some(function (m) {
        if (!m.local || !item.file) return false;
        if (m.savedId && linkedTo(log.id, m.savedId, ctx)) return false;
        return !localAlready(log, m.name, ctx);
      });
    }
    function absorb(item) {
      if (!item) return null;
      var dup = null;
      if (item.linkOnly && item.logId) (ctx.logs || []).some(function (l) { if (l.id === item.logId) { dup = l; return true; } });
      else if (item.fields) standing(ctx.logs).forEach(function (l) { if (!dup && sameActivity(l, item.fields)) dup = l; });
      if (!dup) return item.fields || item.linkOnly ? item : null;
      item.linkOnly = true;
      item.logId = dup.id;
      item.fields = null;
      item.subject_id = item.subject_id || dup.subject_id || '';
      return needsMedia(item, dup) ? item : null;
    }
    function dropJob(job) {
      if (job.pending) pending = pending.filter(function (p) { return p !== job.pending; });
      if (job.draft) drafts = drafts.filter(function (d) { return d !== job.draft; });
      if (draftFrom >= drafts.length) draftFrom = drafts.length ? Math.floor((drafts.length - 1) / 40) * 40 : 0;
    }
    function renderDrafts() {
      var host = root.querySelector('[data-soc-drafts]');
      if (!host) return;
      if (draftFrom > 0 && draftFrom >= drafts.length) draftFrom = 0;
      var slice = drafts.slice(draftFrom, draftFrom + 40);
      host.innerHTML = slice.map(function (d, i) {
        var n = draftFrom + i, j = judgeDraft(d, ctx);
        return '<article class="soc-line" data-draft="' + n + '"><p><b>' + esc(d.name || 'Photo') + '</b>' + (d.suggested ? ' · folder matches ' + esc(d.suggested) : '') + '</p>'
          + (j.why ? '<p class="mut">' + esc(j.why) + '</p>' : '')
          + '<label>Date <input type="date" data-draft-date value="' + esc(d.date || '') + '" max="' + esc(ctx.today || '') + '" aria-label="Date for ' + esc(d.name || 'photo') + '"></label>'
          + '<label>' + esc(cap(spGroup(1))) + ' <select data-draft-litter aria-label="' + esc(cap(spGroup(1))) + ' for ' + esc(d.name || 'photo') + '">' + litterOpts(d.litter_id) + '</select></label>'
          + '<label>' + esc(cap(spOne())) + ' <select data-draft-dog aria-label="' + esc(cap(spOne())) + ' for ' + esc(d.name || 'photo') + '">' + dogOpts(d.subject_id) + '</select></label>'
          + '<div class="soc-chips" role="group" aria-label="' + esc(cap(spYoung(1))) + ' goals">' + chipButtons(esc, 'puppy', d.goals) + '</div>'
          + '<div class="soc-chips" role="group" aria-label="Adult goals">' + chipButtons(esc, 'adult', d.goals) + '</div>'
          + '<label>What this shows <input data-draft-note value="' + esc(d.note || '') + '" aria-label="What this shows" autocomplete="off"></label>'
          + (d.videoFile || d.videoUrl ? '<label>Video link <input data-draft-video value="' + esc(d.videoUrl || '') + '" aria-label="Video link" autocomplete="off"></label>' : '')
          + '</article>';
      }).join('') + (drafts.length > 40
        ? '<p class="mut">Showing ' + (draftFrom + 1) + '–' + (draftFrom + slice.length) + ' of ' + drafts.length + '.</p><div class="soc-row"><button type="button" class="btn" data-soc-act="draft-prev">Previous</button> <button type="button" class="btn" data-soc-act="draft-next">Next</button></div>'
        : '');
    }
    function readDraftCards() {
      Array.prototype.forEach.call(root.querySelectorAll('[data-draft]'), function (card) {
        var d = drafts[+card.getAttribute('data-draft')];
        if (!d) return;
        d.date = (card.querySelector('[data-draft-date]') || {}).value || '';
        d.litter_id = (card.querySelector('[data-draft-litter]') || {}).value || '';
        d.subject_id = (card.querySelector('[data-draft-dog]') || {}).value || '';
        d.note = (card.querySelector('[data-draft-note]') || {}).value || '';
        d.videoUrl = (card.querySelector('[data-draft-video]') || {}).value || d.videoUrl || '';
        d.goals = pickedGoals(card);
        if (d.date) d.ambiguous = false;
      });
    }
    function shrink(file) {
      var P = window.BLDEvidencePhoto;
      if (!P || !P.readPhoto) return Promise.reject(new Error('Photos could not be prepared on this page.'));
      return P.readPhoto(file, { name: file.name, day: '' }).then(function (pic) {
        var b64 = pic && pic.fields && pic.fields.data_base64;
        var too = sizeProblem(Math.floor(String(b64 || '').length * 3 / 4), ctx.maxBytes || 0);
        if (!b64 || too) throw new Error(too || 'That photo could not be read.');
        return { b64: b64, name: String(file.name || 'photo').replace(/\.\w+$/, '') + '.jpg' };
      });
    }
    function saveReady(item) {
      function afterLog(logId) {
        var media = item.media || [], k = 0;
        function step() {
          if (k >= media.length) return Promise.resolve({ ok: true });
          var m = media[k++], day = item.date || (item.fields && logDay({ happened_at: item.fields.happened_at })) || ctx.today;
          var log = { id: logId };
          if (m.savedId && linkedTo(logId, m.savedId, ctx)) return step();
          if (m.url && mediaOn(log, m.url, ctx)) return step();
          function found(match) {
            var id = '';
            (ctx.files || []).some(function (f) { if (match(f)) { id = f.id; return true; } });
            return id;
          }
          function linked(r) {
            if (!r || !r.ok) return Promise.resolve(r || { ok: false });
            var id = r.result && r.result.id;
            if (id) m.savedId = id;
            if (!id || !actions.linkFile) return step();
            return actions.linkFile(logId, id, day).then(function (lr) { return lr && lr.ok === false ? lr : step(); });
          }
          if (m.savedId && actions.linkFile) return actions.linkFile(logId, m.savedId, day).then(function (lr) { return lr && lr.ok === false ? lr : step(); });
          if (m.local && item.file) {
            return shrink(item.file).then(function (pic) {
              return actions.saveFile({ kind: 'photo', mime: 'image/jpeg', data_base64: pic.b64, name: pic.name, taken_on: day, source: 'Socialisation import' });
            }).then(linked);
          }
          if (m.url && actions.saveFile) {
            var have = found(function (f) { return f.url === m.url || (driveId(f.url) && driveId(f.url) === driveId(m.url)); });
            if (have && actions.linkFile) return actions.linkFile(logId, have, day).then(function (lr) { return lr && lr.ok === false ? lr : step(); });
            var subject = item.subject_id || (item.fields && item.fields.subject_id) || '';
            if (!subject && item.logId) (ctx.logs || []).some(function (l) { if (l.id === item.logId) { subject = l.subject_id || ''; return true; } });
            var clip = m.kind === 'clip' && subject && actions.saveVideo
              ? actions.saveVideo({ subject_id: subject, video_url: m.url, title: String(m.name || 'Video').slice(0, 80) }).then(function () { return null; }, function () { return null; })
              : Promise.resolve(null);
            return clip.then(function () {
              return actions.saveFile({ kind: 'link', url: m.url, mime: m.mime || '', name: String(m.name || 'link').slice(0, 180), taken_on: day, source: 'Socialisation import' });
            }).then(linked);
          }
          return step();
        }
        return step();
      }
      if (item.linkOnly) return afterLog(item.logId).then(function (r) { return r && r.ok === false ? { ok: false, logId: item.logId } : { ok: true, logId: item.logId }; });
      return actions.saveLog(item.fields).then(function (r) {
        if (!r || !r.ok) return r;
        var id = r.result && r.result.id;
        if (!id) return r;
        return afterLog(id).then(function (lr) { return lr && lr.ok === false ? { ok: false, logId: id } : { ok: true, logId: id }; });
      });
    }
    var file = root.querySelector('[data-soc-file]');
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var byName = {};
        drafts.forEach(function (d) { if (d.name) byName[d.name.toLowerCase()] = { date: d.date }; });
        var res = previewImport(String(reader.result || ''), Object.assign({}, ctx, { filesByName: byName }));
        pending = res.ready; pendingSkip = res.skip.length; pendingBad = res.bad.length;
        var box = root.querySelector('[data-soc-import]');
        if (box) box.innerHTML = res.bad.slice(0, 12).map(function (x) { return '<p class="soc-line">Row ' + x.row + ': ' + esc(x.why) + '</p>'; }).join('')
          + res.skip.slice(0, 8).map(function (x) { return '<p class="soc-line">Row ' + x.row + ': ' + esc(x.why) + '</p>'; }).join('');
        showCounts();
      };
      reader.readAsText(f);
    });
    var drop = root.querySelector('[data-soc-drop]');
    if (drop) drop.addEventListener('change', function () { takeDrop(drop.files); drop.value = ''; });
    root.addEventListener('change', function (ev) {
      var pick = ev.target && ev.target.closest && ev.target.closest('[data-soc-photo-log],[data-soc-photo-file]');
      if (pick) said('Chosen.');
      var card = ev.target && ev.target.closest && ev.target.closest('[data-draft]');
      if (!card) return;
      var litterSel = card.querySelector('[data-draft-litter]');
      var sel = card.querySelector('[data-draft-dog]');
      var litterId = litterSel ? litterSel.value || '' : '';
      var chosen = sel && sel.selectedOptions && sel.selectedOptions[0];
      var home = chosen ? (chosen.getAttribute('data-litter') || '') : '';
      if (litterSel && litterId && chosen && chosen.value && !home) { litterSel.value = ''; litterId = ''; }
      else if (sel && litterId && home && home !== litterId) sel.value = '';
      if (sel) Array.prototype.forEach.call(sel.options, function (o) {
        if (!o.value) { o.hidden = false; return; }
        var lit = o.getAttribute('data-litter') || '';
        o.hidden = !!(litterId && lit && lit !== litterId);
      });
      readDraftCards();
      showCounts();
    });
    function takeDrop(list) {
      readDraftCards();
      var files = Array.prototype.slice.call(list || []), left = files.length;
      if (!left) return;
      files.forEach(function (file) {
        var base = { name: file.name, size: file.size, mime: file.type, videoFile: /^video\//.test(file.type), local: /^image\//.test(file.type), file: /^image\//.test(file.type) ? file : null, note: '', goals: [], reaction: '', litter_id: '', subject_id: '', photoUrl: '', videoUrl: '' };
        function add(date, amb) { base.date = date || ''; base.ambiguous = !!amb && !date; drafts.push(base); if (--left === 0) { renderDrafts(); showCounts(); } }
        if (!/^image\/jpe?g$/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) { var named = dateFromName(file.name); add(named.date, named.ambiguous); return; }
        var rd = new FileReader();
        rd.onload = function () { var ex = dateFromExif(new Uint8Array(rd.result)), named = dateFromName(file.name); add(ex || named.date, !ex && named.ambiguous); };
        rd.onerror = function () { var named = dateFromName(file.name); add(named.date, named.ambiguous); };
        rd.readAsArrayBuffer(file);
      });
    }
  }

  if (typeof window !== 'undefined') {
    /* once per page, not once per redraw of the page (bind runs again after every save) */
    window.addEventListener('afterprint', function () {
      document.body.classList.remove('soc-printing-pack', 'soc-printing-home');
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
    forType: forType, codes: codes, say: say, goal: goal, isActivity: isActivity, activityName: activityName,
    encodeNote: encodeNote, parseNote: parseNote, ageOn: ageOn, londonIso: londonIso,
    weekValue: weekValue, parseWeekValue: parseWeekValue, planWeeks: planWeeks, adultPlan: adultPlan,
    gapFor: gapFor, homeLines: homeLines, previewImport: previewImport, templateCsv: templateCsv, exportCsv: exportCsv, exportRows: exportRows,
    activityFields: activityFields, packModel: packModel, packHtml: packHtml, goHome: goHome, goHomeHtml: goHomeHtml,
    photoList: photoList, optionalHtml: optionalHtml, readBox: readBox, pickedGoals: pickedGoals,
    dateFromName: dateFromName, dateFromExif: dateFromExif, driveId: driveId, limitWords: limitWords,
    suggestFromFolder: suggestFromFolder, draftsFromDrive: draftsFromDrive, judgeDraft: judgeDraft, sizeProblem: sizeProblem,
    pageHtml: pageHtml, bind: bind
  };
}));
