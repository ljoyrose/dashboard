/*
 * Never lose an entry (the owner 17 Nov 2026; OV12 20 Nov 2026): the line above a screen that shows what this phone is
 * still holding to send, and anything the records refused.
 *   BLDOutboxLine.mount(save, beforeEl, opts)   save = BLDSave.create(...); the line goes just before beforeEl in the page
 *     opts.above = a fixed bottom bar (the tabs): the line sits just above it; opts.room = the element whose bottom
 *     padding makes room to scroll past the line (CSS reads --outbox-room). --bottom-cover on the page root says how much of
 *     the screen bottom the tabs and the line cover, for sticky bottom actions.
 * The line lies over the page, fixed above the tabs (1 Dec 2026): in the page, it pushed the page down on each save.
 * Fewest words (staff screens). The phone also sends by itself every minute; "Send now" tries at once.
 * An entry held over 5 hours is not sent by itself: the person checks the records, then sends or removes it.
 */
(function (root) {
  'use strict';
  var CSS = '.outbox{position:fixed;z-index:30;left:max(12px,env(safe-area-inset-left,0px));right:max(12px,env(safe-area-inset-right,0px));'
    + 'bottom:calc(var(--outbox-above,0px) + env(safe-area-inset-bottom,0px) + 8px);max-width:520px;margin:0 auto;max-height:40vh;overflow-y:auto;box-sizing:border-box;'
    + 'padding:6px 10px;border-radius:12px;border:2px solid var(--ljr-3);background:var(--card);box-shadow:var(--house-shadow);display:grid;grid-template-columns:minmax(0,1fr);gap:4px}'
    + '@media print{.outbox{display:none!important}}'
    + '.outbox[hidden]{display:none}.outbox p{margin:0}.outbox .row{display:flex;gap:4px 8px;flex-wrap:wrap;align-items:center}.outbox .row>*{min-width:0;max-width:100%;overflow-wrap:anywhere}.outbox .row>p{flex:1 0 100%}.outbox button{min-height:44px}';

  function el(doc, tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(doc, text, quiet, fn) { var b = el(doc, 'button', quiet ? 'btn quiet' : 'btn', text); b.type = 'button'; b.onclick = fn; return b; }
  var NAMES = {}, loading = {}, tries = 0, NAME_COL = { subject: ['name'], check_type: ['label'], area: ['code', 'name'] };
  function nameOf(kind, id) { return (NAMES[kind] && NAMES[kind][id]) || ''; }
  function again(done) { if (tries < 30) { tries += 1; setTimeout(done, tries < 6 ? 1500 : 20000); } }
  function askNames(save, done) {
    if (!save || typeof save.read !== 'function') return;
    Object.keys(NAME_COL).forEach(function (kind) {
      if (NAMES[kind] || loading[kind]) return;
      loading[kind] = 1;
      Promise.resolve(save.read(kind)).then(function (r) {
        loading[kind] = 0;
        if (!r || !r.ok) { again(done); return; }
        var m = NAMES[kind] = {};
        (r.rows || []).forEach(function (x) { NAME_COL[kind].some(function (c) { return (m[x.id] = String(x[c] || '')); }); });
        done();
      }, function () { loading[kind] = 0; again(done); });
    });
  }
  function dayText(iso) { var t = Date.parse(iso + 'T12:00:00Z'); return isNaN(t) ? String(iso || '') : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(t)); }
  function givenAt(iso) {
    var t = new Date(iso), zone = root.BLD_TZ || 'Europe/London'; if (isNaN(t)) return '';
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone }).format(t) + ' ' + new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }).format(t);
  }
  function named(x) { return x.table === 'dispense' || !!x.onFile; }
  function what(f, table, onFile) {
    if (named({ table: table, onFile: onFile }) && f) {
      return (table === 'dispense' ? [nameOf('subject', f.subject_id), f.product, f.dose_volume, f.given_on ? dayText(f.given_on) : '']
        : [table === 'area_reading' ? 'Temperatures' : nameOf('check_type', f.check_type_id), f.item, nameOf('subject', f.subject_id), nameOf('area', f.area_id), f.happened_at ? givenAt(f.happened_at) : f.period_start ? dayText(String(f.period_start).slice(0, 10)) : '']).filter(Boolean).join(', ');
    }
    var w = (f && (f.area_id || f.check_type_id || f.subject_id)) || (table === 'breeding_rule' ? 'setting' : table) || 'entry';
    return String(w).replace(/^(area|cty|sub)-/, '');
  }
  function hhmm(at) { return String(at || '').slice(11, 16); }

  function mount(save, beforeEl, opts) {
    opts = opts || {};
    if (!save || !save.outbox || !beforeEl || !beforeEl.parentNode) return null;
    var doc = beforeEl.ownerDocument;
    if (!doc.getElementById('outbox-css')) { var st = el(doc, 'style'); st.id = 'outbox-css'; st.textContent = CSS; doc.head.appendChild(st); }
    var box = el(doc, 'div', 'outbox'); box.id = 'outbox'; box.hidden = true; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    beforeEl.parentNode.insertBefore(box, beforeEl);
    var busy = false, room = 0, rowsP = 0;
    /* CLOSE (the owner 17 Dec 2026: the "removed" line stayed 8 days with Undo its only button). Close hides it on this
       phone and deletes nothing: the entries stay kept aside. A later removal shows it again. */
    var CLOSED_KEY = 'bld.outbox.aside.closed', ls = null;
    try { ls = doc.defaultView && doc.defaultView.localStorage; } catch (e) { ls = null; }
    function closedAt() { try { return (ls && ls.getItem(CLOSED_KEY)) || ''; } catch (e) { return ''; } }
    function asideShown(list) { var c = closedAt(); return list.some(function (x) { return !c || String(x.asideAt) > c; }); }
    function asideClose(list) {
      var last = ''; list.forEach(function (x) { if (String(x.asideAt) > last) last = String(x.asideAt); });
      try { if (last && ls) ls.setItem(CLOSED_KEY, last); } catch (e) { /* stays shown */ }
    }
    /* where the line sits and the room under the page: the bar it sits above (its height already holds the safe area, so
       the line's own safe-area term is taken off again), and the tallest line shown so far, which is never taken back
       while the page is open, so hiding the line never moves the page */
    function place() {
      var bar = opts.above, h = bar && !bar.hidden && bar.offsetHeight ? bar.offsetHeight : 0;
      box.style.setProperty('--outbox-above', h ? 'calc(' + h + 'px - env(safe-area-inset-bottom, 0px))' : '0px');
      // --bottom-cover: how much of the screen bottom the tabs and the line cover, so a sticky bottom action sits above both
      doc.documentElement.style.setProperty('--bottom-cover', (h + (box.hidden ? 0 : box.offsetHeight + 8)) + 'px');
      if (!box.hidden && opts.room) {
        var need = box.offsetHeight + 8;
        if (need > room) { room = need; opts.room.style.setProperty('--outbox-room', room + 'px'); }
      }
    }
    if (opts.above && typeof ResizeObserver !== 'undefined') new ResizeObserver(place).observe(opts.above);
    function draw() {
      var every = save.outbox.items(), rf = save.outbox.refused(), onFile = every.filter(function (x) { return x.onFile; }), items = every.filter(function (x) { return !x.onFile; });
      var fresh = items.filter(function (x) { return !x.old; }), old = items.filter(function (x) { return x.old; });
      var asideList = save.outbox.aside ? save.outbox.aside() : [], asideN = asideShown(asideList) ? asideList.length : 0;
      /* photos waiting on this phone or set aside (17 Dec 2026, M16): their rows are in lib/photo-rows.js, loaded when needed */
      var po = opts.photos && opts.photos(), pn = po ? po.jobs().filter(function (j) { return !j.hold; }).length : 0;
      if (po && !po.seen) { po.seen = 1; po.listen(draw); }
      if (rf.concat(old, onFile).some(named)) askNames(save, draw);
      box.textContent = ''; box.hidden = !every.length && !rf.length && !asideN && !pn;
      if (fresh.length) {
        var signIn = !!(save.outbox.needsSignIn && save.outbox.needsSignIn());   // 22 Nov 2026: the sign-in has ended
        var stopped = !!(save.outbox.stopped && save.outbox.stopped());   // 3 Dec 2026: busy 3 times, so it stopped trying
        var p1 = el(doc, 'p', '', fresh.length + (stopped ? ' held: the records were busy 3 times, so sending stopped. Press Send now when ready. '
          : signIn ? ' waiting: sign in again to send. ' : ' waiting to send. ') + 'Kept on this device: do not type again.');
        if (stopped) p1.setAttribute('data-outbox-busy-stop', '');
        p1.setAttribute('data-outbox-waiting', String(fresh.length));
        if (signIn) p1.setAttribute('data-outbox-sign-in', '');
        var go = btn(doc, busy ? 'Sending...' : 'Send now', false, function () {
          busy = true; draw();
          save.outbox.flush().then(function () { busy = false; draw(); }, function () { busy = false; draw(); });
        });
        go.disabled = busy; go.setAttribute('data-outbox-send', '');
        var r1 = el(doc, 'div', 'row'); r1.appendChild(p1); r1.appendChild(go); box.appendChild(r1);
      }
      old.forEach(function (x) {
        var p = el(doc, 'p', '', 'Not confirmed: ' + what(x.fields, x.table) + ' (' + hhmm(x.at) + '). Check the records first.');
        p.setAttribute('data-outbox-old', x.id);
        var send = btn(doc, 'Send', false, function () { save.outbox.flush({ old: true }).then(draw, draw); });
        var rm = btn(doc, 'Remove', true, function () { save.outbox.remove(x.id); });
        var r = el(doc, 'div', 'row'); r.appendChild(p); r.appendChild(send); r.appendChild(rm); box.appendChild(r);
      });
      onFile.forEach(function (x) {
        var K = root.BLDKeptCheck, p4 = el(doc, 'p', '', 'Not sent: ' + what(x.fields, x.table, true) + '. ' + (K && K.says ? K.says({ tried: x.tried, removed: x.removed, body: { table: x.table, fields: x.fields } }) : ''));
        p4.setAttribute('data-outbox-on-file', x.id);
        var go4 = btn(doc, 'Send', false, function () { go4.disabled = true; save.outbox.sendAnyway(x.id); });
        var r4 = el(doc, 'div', 'row'); r4.appendChild(p4); r4.appendChild(go4); r4.appendChild(btn(doc, 'Remove', true, function () { save.outbox.remove(x.id); })); box.appendChild(r4);
      });
      rf.forEach(function (x) {
        var p2 = el(doc, 'p', '', 'Not saved: ' + what(x.fields, x.table) + (named(x) ? '. ' : ' (' + hhmm(x.at) + '). ') + (x.message || x.code || '') + ' It will not be sent again.');
        p2.setAttribute('data-outbox-refused', x.id);
        var ok = btn(doc, 'OK', true, function () { save.outbox.dismissRefused(x.id); });
        var r2 = el(doc, 'div', 'row'); r2.appendChild(p2); r2.appendChild(ok); box.appendChild(r2);
      });
      var aside = asideN;
      if (aside) {
        var p3 = el(doc, 'p', '', aside + ' removed: kept aside on this device, not sent.');
        p3.setAttribute('data-outbox-aside', String(aside));
        var undo = btn(doc, 'Undo', true, function () { save.outbox.undoAside(); });
        undo.setAttribute('data-outbox-undo', '');
        var close = btn(doc, 'Close', true, function () { asideClose(asideList); draw(); });
        close.setAttribute('data-outbox-aside-close', '');
        var r3 = el(doc, 'div', 'row'); r3.appendChild(p3); r3.appendChild(undo); r3.appendChild(close); box.appendChild(r3);
      }
      if (pn) { var R = doc.defaultView.BLDPhotoRows;
        if (R) R.draw(doc, box, po, el, btn);
        else if (!rowsP) { rowsP = 1; var sc = el(doc, 'script'); sc.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src('lib/photo-rows.js') : 'lib/photo-rows.js'); sc.onload = draw; sc.onerror = function () { rowsP = 0; }; doc.head.appendChild(sc); } }
      place();
    }
    save.outbox.onChange(draw); draw();
    return { draw: draw, el: box };
  }

  var api = { mount: mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BLDOutboxLine = api;
}(typeof window !== 'undefined' ? window : this));
