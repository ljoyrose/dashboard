/* My shifts: this device's own week (Day, Overnight, off) and its own holiday requests. Rules: ../../rota-rules.js. */
(function (root) {
  'use strict';
  var DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var STATUS = { requested: 'Asked', approved: 'Approved', declined: 'Declined' };

  function short(d) { var p = String(d).split('-'); return DAY[root.BLDRota.dow(d)] + ' ' + (+p[2]) + ' ' + MON[+p[1] - 1]; }

  /** One line per day of the week holding anyDay: 'Day', 'Overnight (key holder)', 'Off', 'Holiday' or ''. */
  function week(R, me, anyDay, ctx) {
    var mon = R.weekStart(anyDay), out = [];
    var mine = { rules: ctx.rules, duties: ctx.duties, leave: [] };   // the plan alone: a day-off row or holiday shows as Off
    for (var i = 0; i < 7; i++) {
      var d = R.addDays(mon, i), on = [], planned = false;
      R.SHIFTS.forEach(function (s) {
        if (R.onShift(d, s, ctx).planned.indexOf(me) >= 0) on.push(s);
        if (patternHas(R, d, s, me, mine)) planned = true;
      });
      var away = R.awayOn(me, d, ctx.leave);
      var text = away ? (away.leave_type === 'holiday' ? 'Holiday' : 'Off')
        : on.length ? on.map(function (s) { return s === R.KEY_HOLDER_SHIFT ? 'Overnight (key holder)' : 'Day'; }).join(' and ')
        : planned ? 'Off' : '';
      out.push({ date: d, text: text });
    }
    return out;
  }
  /* the weekly pattern alone (no one-day rows): was this person due on this shift? */
  function patternHas(R, d, s, me, ctx) {
    var plan = ctx.duties.filter(function (r) { return !r.on_date; });
    return R.onShift(d, s, { rules: ctx.rules, duties: plan, leave: [] }).planned.indexOf(me) >= 0;
  }

  /** The rows a holiday request saves: one per leave year, hours shared by days (BLDRota.splitByYear). */
  function requestRows(R, me, from, to, hours, rules) {
    return R.splitByYear(from, to || from, hours, rules).map(function (p) {
      return { person_id: me, leave_type: 'holiday', from_date: p.from_date, to_date: p.to_date, hours: String(p.hours), status: 'requested' };
    });
  }

  var LEAVE_SPEC = {
    label: 'Holiday request', file: 'BLD-leave.csv',
    fields: {
      person_id: { type: 'text', required: true, label: 'Person' },
      leave_type: { type: 'enum', values: ['holiday'], required: true, label: 'Kind' },
      from_date: { type: 'date', required: true, label: 'From' },
      to_date: { type: 'date', label: 'To' },
      hours: { type: 'text', required: true, label: 'Hours' },
      status: { type: 'enum', values: ['requested'], required: true, label: 'Status' }
    }
  };

  var api = { week: week, requestRows: requestRows, LEAVE_SPEC: LEAVE_SPEC };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.StaffRota = api;

  var state = { week: '' };
  root.StaffPage.register({ id: 'rota', title: 'My shifts', icon: root.StaffPage.ctx.icons.cal, order: 25, open: function (host, c) {
    var R = root.BLDRota, h = c.h;
    c.addTable('leave', LEAVE_SPEC);
    function draw() {
      host.textContent = '';
      host.appendChild(h('p', { class: 'msg', role: 'status', text: 'Loading\u2026' }));
      Promise.all([c.readOptional('duty_assignment'), c.readOptional('leave'), c.readOptional('breeding_rule')]).then(function (x) {
        host.textContent = '';
        var me = c.save.whoId ? c.save.whoId() : '';
        if (!x[0].ok) { host.appendChild(h('p', { class: 'msg', role: 'status', 'data-rota-off': '1', text: 'Rota not set up yet.' })); return; }
        if (!me) { host.appendChild(h('p', { class: 'msg bad', role: 'status', text: 'Device code not found. Try again later.' })); return; }
        var ctx = { rules: x[2].rows || [], duties: x[0].rows || [], leave: x[1].ok ? x[1].rows : [] };
        var mon = R.weekStart(state.week || c.today());
        host.appendChild(h('h2', { text: 'My shifts' }));
        host.appendChild(h('p', { class: 'rota-nav' }, [
          h('button', { class: 'btn quiet', type: 'button', 'data-rota-week': '-7', 'aria-label': 'Previous week', text: '\u2039', onclick: function () { state.week = R.addDays(mon, -7); draw(); } }),
          h('strong', { text: short(mon) + ' \u2013 ' + short(R.addDays(mon, 6)) }),
          h('button', { class: 'btn quiet', type: 'button', 'data-rota-week': '7', 'aria-label': 'Next week', text: '\u203a', onclick: function () { state.week = R.addDays(mon, 7); draw(); } })
        ]));
        host.appendChild(h('ul', { class: 'rota-mine', 'data-rota-mine': '1' }, week(R, me, mon, ctx).map(function (d) {
          return h('li', { 'aria-current': d.date === c.today() ? 'date' : false }, [h('strong', { text: short(d.date) + ': ' }), d.text || 'Not on']);
        })));
        var mine = R.current(ctx.leave).filter(function (l) { return l.person_id === me && l.leave_type === 'holiday' && (l.to_date || l.from_date) >= c.today(); });
        if (mine.length) {
          host.appendChild(h('h3', { text: 'Holiday' }));
          host.appendChild(h('ul', { 'data-rota-requests': '1' }, mine.map(function (l) {
            return h('li', { text: short(l.from_date) + (l.to_date && l.to_date !== l.from_date ? ' \u2013 ' + short(l.to_date) : '') + ' \u00b7 ' + l.hours + ' h \u00b7 ' + (STATUS[l.status] || l.status) });
          })));
        }
        host.appendChild(form(!mine.length));
      });
    }
    function form(heading) {
      var msg = h('p', { class: 'msg', role: 'status', 'data-rota-msg': '1' });
      var f = h('form', { class: 'rota-ask', 'data-rota-ask': '1' }, [
        heading ? h('h3', { text: 'Holiday' }) : null,
        h('label', {}, ['From ', h('input', { class: 'inp', type: 'date', name: 'from_date', required: true })]),
        h('label', {}, ['To ', h('input', { class: 'inp', type: 'date', name: 'to_date' })]),
        h('label', {}, ['Hours ', h('input', { class: 'inp', type: 'number', name: 'hours', min: '0.25', step: '0.25', inputmode: 'decimal', required: true })]),
        h('button', { class: 'btn', type: 'submit', text: 'Ask' }), msg
      ]);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var g = function (n) { return f.elements[n].value; }, from = g('from_date'), to = g('to_date') || from;
        if (!from || !g('hours')) { msg.textContent = 'Enter the first day and the hours.'; return; }
        if (to < from) { msg.textContent = 'The last day cannot be before the first.'; return; }
        var rows = requestRows(root.BLDRota, c.save.whoId(), from, to, g('hours'), []);
        msg.textContent = 'Sending\u2026';
        rows.reduce(function (p, r) { return p.then(function (ok) { return ok ? c.save.submit('leave', r).then(function (x) { if (!x.ok) msg.textContent = x.message || 'Not sent.'; return x.ok; }) : false; }); }, Promise.resolve(true))
          .then(function (ok) { if (ok) { msg.textContent = 'Asked. Shows as Asked until answered.'; setTimeout(draw, 800); } });
      });
      return f;
    }
    draw();
  } });
}(typeof self !== 'undefined' ? self : this));
