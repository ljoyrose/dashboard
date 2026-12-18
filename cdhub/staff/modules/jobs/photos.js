/*!
 * Staff Jobs: job photos (BLDJobsPhotos), loaded on the first "+ Photo" or Done, or when photos wait on this phone, so the
 * Jobs page itself stays light (8 Dec 2026, "do the photo save automatically").
 * - "+ Photo" before Done: held in the photo outbox (IndexedDB) at once, so a refresh keeps it (it comes back on its card);
 *   it goes with the Done. A job done meanwhile (another phone) takes it at once.
 * - "+ Photo" after today's Done: joins today's row(s) at once (it used to wait for a Done that writes nothing).
 * - The card says saving / saved / kept on this phone. Also the photo offer after a Done and the diary page after an
 *   Earlier entry. jobs/module.js hands over its screen (E); E.EVP is the photos picked for each job's next Done.
 */
(function (root) {
  'use strict';
  function screen(E) {
    var c = E.c, today = E.today, EVP = E.EVP, sent = {}, tried = {}, tgt = [E.target.subject_id, E.target.area_id, E.target.litter_id].join('/');
    function key(t) { return t.type_key + '|' + tgt + '|' + today; }   // the held photos of one job, on this screen, today
    function many(n) { return n + ' photo' + (n === 1 ? '' : 's'); }
    function words(t) {
      var po = E.po(), k = key(t), all = po ? po.jobs().filter(function (j) { return !j.hold && j.key === k; }) : [], said = [];
      /* kept aside by this device (its record not saved, or came back without an id): named, never said as sending */
      [['not sent', ' not sent: the record was not saved. Kept aside on this device.'], ['no row', ' not joined: its record came back without an id. Kept aside on this device.']].forEach(function (w) {
        var c = all.filter(function (j) { return j.aside && j.why === w[0]; }).length; if (c) said.push(many(c) + w[1]);
      });
      var pend = all.filter(function (j) { return !(j.aside && (j.why === 'not sent' || j.why === 'no row')); }), n = pend.length || (said.length ? 0 : sent[k] || 0);
      if (said.length) return said.concat(pend.length ? [words1(pend, n, k)] : []).join(' ');
      return words1(pend, n, k);
    }
    function words1(pend, n, k) {
      if (!n) return '';
      if (!pend.length) return many(n) + ' saved.';
      if (pend.some(function (j) { return (j.awaits || []).length; })) return many(n) + ' kept on this device: joined once the owner approves the record.';
      return tried[k] || !sent[k] ? many(n) + ' kept on this device, sending when there is signal.' : many(n) + ' saving...';
    }
    function hold(t, p, i) {
      var po = E.po(); if (!po) return;
      p.poId = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      po.add({ id: p.poId, hold: true, key: key(t), thumb: p.thumb, date: today, file: Object.assign({}, p.fields, { name: t.type_key + '-' + i + '.jpg' }) });
    }
    /* the picked photos go to the photo outbox: ids = rows saved now, rids = saves kept on this phone, awaits = rows waiting
       for the owner's approval. Held photos are released to those rows. Returns the words to say. */
    function send(t, ph, ids, rids, awaits) {
      var po = E.po(), n = ph.length; awaits = awaits || [];
      if (!po || (!ids.length && !rids.length && !awaits.length)) return many(n) + ' not sent: they stay here; press Done again or add them from the records.';
      var k = key(t), a = { ids: ids, rids: rids, awaits: awaits };
      sent[k] = (sent[k] || 0) + n; tried[k] = false;
      ph.forEach(function (p, i) { if (!p.poId) po.add(Object.assign({ key: k, fromTable: 'check_log', date: today, file: Object.assign({}, p.fields, { name: t.type_key + '-' + (i + 1) + '.jpg' }) }, a)); });
      Promise.all([po.release(k, a), po.run()]).then(function () { tried[k] = true; E.show(); });
      delete EVP[t.type_key];
      if (awaits.length) return many(n) + ' kept on this phone: ' + (n === 1 ? 'it joins' : 'they join') + ' the record once the owner approves it.';
      return many(n) + (rids.length ? ' kept on this phone: ' + (n === 1 ? 'it goes' : 'they go') + ' with the save.' : ' on ' + (n === 1 ? 'its' : 'their') + ' way.');
    }
    /* today's done row(s) on this card, or null (not done, or dogs still to tick: the photo goes with their Done) */
    function doneRows(t, st) {
      var ids = st.dogIds, did = E.doneToday(t.type_key);
      if (st.ticks && !st.one && ids && ids.some(function (id) { return !did[id]; })) return null;
      var rows = E.todays(t.type_key).filter(function (x) { return x.id && !x._noId && String(x.id).indexOf('dup-') && ['ok', 'recorded', 'concern'].indexOf(x.outcome) >= 0
        && (ids ? ids.indexOf(x.subject_id) >= 0 || E.coveredBy(x).some(function (id) { return ids.indexOf(id) >= 0; }) : E.here(x)); });
      return rows.length ? rows : null;
    }
    /* photos for a job done today join its row(s) now: the words to say, or '' when it is not done today */
    function now(t, st, ph) {
      var rows = doneRows(t, st), id = function (x) { return x.id; };
      return rows ? send(t, ph, rows.filter(function (x) { return !x._queued; }).map(id), [],
        rows.filter(function (x) { return x._queued; }).map(function (x) { return { table: 'check_log', id: x.id, day: today }; })) : '';
    }
    /* after a refresh: photos held on this phone come back on their cards; a job done since takes them */
    function restore() {
      var po = E.po(), tail = '|' + tgt + '|' + today; if (!po) return;
      po.jobs().forEach(function (j) {
        var k = j.hold && j.key.slice(-tail.length) === tail ? j.key.slice(0, -tail.length) : '';
        if (k && !(EVP[k] = EVP[k] || []).some(function (p) { return p.poId === j.id; })) EVP[k].push({ thumb: j.thumb, fields: j.file, poId: j.id });
      });
      Object.keys(E.cards).forEach(function (k) { var e = E.cards[k], w = (EVP[k] || []).length ? now(e.t, e.st, EVP[k]) : ''; if (w) E.say(w, 'good'); });
      E.show();
    }
    /* After a Done, offer a photo. The record is already saved; the photo is optional and joins each saved row
       (one per dog) as evidence. Switch: rule rows job.done_photo(.<type_key>), default on. */
    function offer(job, t, entry, r) {
      var P = root.BLDEvidencePhoto;
      if (P && P.evidenceMode && P.evidenceMode(t)) return;   // the job has its own "+ Photo" (evidence optional / required)
      // a problem found (concern) is offered a photo too (proof wherever it is needed)
      if (!P || r.status === 'queued' || ['ok', 'recorded', 'concern'].indexOf(entry.outcome) < 0) return;
      var ids = r.ids && r.ids.length ? r.ids : [r.id];
      if (!ids[0] || !P.doneOn(E.rules, t.type_key, today)) return;
      var card = E.list.querySelector('[data-job="' + t.type_key + '"]');
      if (!card) return;
      P.offer(card, { send: P.staffSender(c.save), fromTable: 'check_log', fromIds: ids, day: today,
        name: t.type_key + '.jpg', source: 'Job done: ' + (t.label || t.type_key), title: 'Add photo', hint: entry.outcome === 'concern' ? 'A photo of the problem, or skip.' : 'A photo of the job done, or skip.' });
    }
    /* after an Earlier save that has real record ids, offer the page it came from. Optional; the record is saved either way. */
    function diary(job, ids, day) {
      E.evidence().then(function (V) {
        if (!V || !V.offer) return;
        E.photoBox.textContent = '';
        V.offer(E.photoBox, { save: c.save, fromTable: 'check_log', fromIds: ids, day: day, past: true,
          title: 'Diary page: ' + job.label + ', ' + E.dmy(day), sub: 'Add the page this came from (a photo of the diary or sheet).',
          fileName: 'diary-page.jpg', source: 'Diary page, ' + job.label, what: ids.length === 1 ? 'the record' : 'the ' + ids.length + ' records' });
      });
    }
    return { words: words, hold: hold, send: send, now: now, restore: restore, offer: offer, diary: diary };
  }
  root.BLDJobsPhotos = { screen: screen };
})(typeof window !== 'undefined' ? window : this);
