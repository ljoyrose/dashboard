/*!
 * BLDTempEvidence - keeps a photo of the thermometer with a temperature reading, ONLY while the owner switches it on.
 *
 * the owner, 16 Nov 2026: photos are not kept by default (storage and privacy). The owner can switch keeping on, for
 * example for an inspection, with ONE dated rule row in BLD-breeding_rule:
 *
 *   rule_key  job.temps_keep_photo     (the job. prefix is what staff phones are allowed to read)
 *   value     yes                      (anything else, or no row = off)
 *   effective_from / to_date           the days it is on; blank to_date = until changed. Latest effective_from wins.
 *
 * With the setting off, this file is never loaded and nothing changes: module.js still keeps no picture.
 * With it on, after a reading is saved the person is offered "Take photo" (the live camera, one still) or
 * "Choose photo or PDF" (a picture or PDF already on the phone, e.g. for an earlier reading). Skipping is always allowed: the
 * reading is saved either way. The photo goes through the save script only:
 *   file_add  (kind photo, image/jpeg)  -> stored in the private Shared Drive folder FILES_FOLDER_ID, one BLD-files row
 *   link_add  area_reading/<reading id> -> files/<file id>, role evidence
 * Nothing is written to the phone's camera roll or the page's storage. The picture is shrunk to at most 1600 px on
 * its longest side before it is sent.
 *
 * What the owner must have in place (otherwise the save script refuses and the person is told; the reading stays saved):
 *   Script Properties: FILES_FOLDER_ID, TABLE_ON_files = true, TABLE_ON_links = true
 *   Rule rows: file.types includes image/jpeg; file.who_may includes STAFF (owner always may);
 *              link_kind.evidence (the word shown, e.g. Evidence); link_kind.evidence.who_may includes STAFF;
 *              link_kind.evidence.from_tables includes area_reading (or no row = any).
 *
 * Browser: window.BLDTempEvidence.  Node (tests): module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDTempEvidence = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEY = 'job.temps_keep_photo';

  function ymd(v) { var s = String(v == null ? '' : v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

  /** Is keeping photos on for `day` (YYYY-MM-DD)? The rule row in force that day (latest effective_from) must say yes. */
  function on(rules, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (!r || String(r.rule_key || '').trim() !== KEY) return;
      var f = ymd(r.effective_from), t = ymd(r.to_date);
      if (!f || f > day || (t && t < day)) return;
      if (!best || f >= ymd(best.effective_from)) best = r;
    });
    return !!best && String(best.value || '').trim().toLowerCase() === 'yes';
  }

  /** Any row for the setting at all (cheap check before loading this file in the page). */
  function mentioned(rules) {
    return (rules || []).some(function (r) { return r && String(r.rule_key || '').trim() === KEY; });
  }

  /* The camera, the picture and the two saves are the shared helper (cdhub/staff/lib/evidence-photo.js);
     this file keeps the Temps words, so what staff see is unchanged. */
  function helper() {
    if (typeof self !== 'undefined' && self.BLDEvidencePhoto) return self.BLDEvidencePhoto;
    return typeof require === 'function' ? require('../../lib/evidence-photo.js') : null;
  }

  /**
   * Offer to keep a photo for one saved reading.
   * o: save (BLDSave instance: act, linkAdd), readingId, day (YYYY-MM-DD), areaLabel, past (an earlier reading:
   *    no live thermometer: Take photo is for the paper it came from; Choose photo or PDF as well)
   * Returns stop(): turns the camera off if it is open.
   */
  function offer(host, o) {
    var P = helper(), what = o.what || 'the reading';
    /* o.fromTable / fromIds / title / sub / fileName / source / what: the diary-page photo for job records (PR 755) */
    return P.offer(host, {
      send: P.staffSender(o.save), fromTable: o.fromTable || 'area_reading', fromIds: o.fromIds || [o.readingId], day: o.day, past: o.past,
      name: o.fileName || 'thermometer.jpg', source: o.source || ('Temperature reading' + (o.areaLabel ? ', ' + o.areaLabel : '')), cls: 'tg-evidence',
      title: o.title || 'Photo for the records', photo: o.photo || '',
      hint: o.sub || (o.past ? 'Add the photo this reading came from.' : 'Photograph the thermometer screen before pressing CLR.'),
      camHint: 'Fit the whole thermometer in view.',
      kept: '\u2713 Photo kept with ' + what + '.',
      notKept: function (why) { return (what === 'the reading' ? 'The reading is' : 'The record is') + ' saved, but the photo was not kept: ' + (why || 'something went wrong') + ' Try again or skip.'; }
    });
  }

  /* ---------------------------------------------------------------- read and keep (the owner 29 Nov 2026)
     With the setting on, the picture the numbers were read from is the record's photo: the frame the camera read
     (grab, called by module.js at the moment the read is steady), or a photo chosen from the phone (chooser), which is
     read here and then kept. The picture is held in memory only until the reading is saved, then offer({photo}) sends it. */
  function grab(video) {
    var P = helper();
    return video && video.videoWidth ? P.toJpeg(video, video.videoWidth, video.videoHeight) : '';
  }
  /* The places tried on a still picture, in order: the whole picture and centred crops, then (2 Dec 2026, a room photo that
     could not be read) windows 60% of the picture away from the centre, for a display held off to one side. Measured on
     drawn screens in a 4000x3000 picture: a display 45% of the width or more, anywhere in the picture, is read; none of
     the new windows ever gave a wrong number. A larger working size than 480 px did not help. A display much smaller in the
     picture still needs the photo taken closer (the screen's tip says so). */
  var CROPS = [[0, 0, 1, 1], [0.1, 0.1, 0.8, 0.8], [0.2, 0.2, 0.6, 0.6], [0.1, 0.25, 0.8, 0.5],
    [0, 0, 0.6, 0.6], [0.4, 0, 0.6, 0.6], [0, 0.4, 0.6, 0.6], [0.4, 0.4, 0.6, 0.6], [0.2, 0, 0.6, 0.6], [0, 0.2, 0.6, 0.6], [0.4, 0.2, 0.6, 0.6], [0.2, 0.4, 0.6, 0.6]];
  /** Read MAX and MIN off a still picture: the whole picture, then centred crops, then off-centre windows (CROPS). */
  function readStill(img, R, out) {
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    out = out || {}; out.why = [];
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), got = null;
    CROPS.some(function (b) {
      var sw = W0 * b[2], sh = H0 * b[3], W = 480, H = Math.max(40, Math.round(W * sh / sw));
      c.width = W; c.height = H;
      g.drawImage(img, W0 * b[0], H0 * b[1], sw, sh, 0, 0, W, H);
      var gray = R.toGray(g.getImageData(0, 0, W, H).data, W, H);
      g.clearRect(0, 0, W, H);
      // a still has no live frames to agree: readThermoGray needs the same pair at several small tilts (never a guess)
      var r = R.readThermoGray ? R.readThermoGray(gray, W, H) : null;
      if (r && r.max !== null) got = { max: r.max, min: r.min };
      else if (r) out.why.push('crop ' + b.join(',') + ': ' + (r.debug || r.reason));   // which step failed, for support
      return !!got;
    });
    c.width = 0; c.height = 0;
    return got;
  }
  /** A "Choose photo" button and its hidden picker. onPicked({photo, read}) or onPicked({error}). */
  function chooser(R, onPicked) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;   // the phone offers its gallery, not its camera app
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn quiet'; btn.textContent = 'Choose photo';
    btn.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0]; input.value = '';
      if (f) readFile(f, R, onPicked);
    });
    return { button: btn, input: input };
  }
  /** One picked picture: onPicked({photo, read}) (read = {max, min} or null), or onPicked({error}). */
  function readFile(f, R, onPicked) {
    var rd = new FileReader(), img = new Image();
    rd.onerror = function () { onPicked({ error: 'That picture could not be read.' }); };
    rd.onload = function () {
      img.onload = function () {
        img.onload = img.onerror = null;
        var out = {}, iw = img.naturalWidth, ih = img.naturalHeight, photo = helper().toJpeg(img, iw, ih), read = R ? readStill(img, R, out) : null;
        img.src = '';
        onPicked({ photo: photo, read: read, why: read ? '' : 'photo ' + iw + 'x' + ih + ' || ' + (out.why || []).join(' || ') });
      };
      img.onerror = function () { onPicked({ error: 'That picture could not be read.' }); };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  }

  /* The line when a photo is not read (17 Dec 2026, the owner: the screen said it was reading the photo, then asked for
     typing, and the photo was not in her gallery, so she feared it was lost). Says what to do and where the photo is.
     Names the half day (both rows sit above the line). Where the photo is: kept by this page, and if this browser could
     not store it, the photo's own line by the reading says so at once (keep this page open), so this line points there. */
  function notRead(slot) {
    return 'Couldn\u2019t read this photo. Type the ' + (slot === 'pm' ? 'evening' : 'morning') + ' min and max above to send it with the photo' + (slot === 'pm' ? ' (from 12:00)' : '') + '. '
      + 'The photo is kept by this page on this device, not in your gallery, until it sends; clearing this browser\u2019s data before then loses it. If the line by the reading says to keep this page open, closing it loses the photo too.';
  }
  /* The hub Round's "\u2713 Photo kept" fold (17 Dec 2026): on opening, the photo itself, from the evidence link's file row.
     A photo sent from this page a moment ago has no file row here yet: it shows after Refresh. */
  function kept(d) {
    var G = self, f = ((G.T || {})['BLD-files.csv'] || []).filter(function (x) { return x.id === d.getAttribute('data-to'); })[0];
    var id = f && G.dogPhotoId ? G.dogPhotoId(f.drive_file_id) : '';
    if (!id) { d.insertAdjacentHTML('beforeend', '<p class="mut">The photo shows after Refresh.</p>'); return; }
    var img = document.createElement('img'); img.className = 'galph'; img.alt = 'Photo of this reading'; img.setAttribute('data-gal-id', id);
    /* selecting it opens the full picture with what it proves underneath (photo-view.js, the owner 17 Dec 2026) */
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pvthumb'; b.setAttribute('aria-label', 'Enlarge the photo');
    b.style.cssText = 'border:0;padding:0;background:none;cursor:zoom-in'; b.setAttribute('data-pv', id); b.setAttribute('data-pv-say', keptSay(d));
    b.appendChild(img); d.appendChild(b); if (G.loadGalleryThumb) G.loadGalleryThumb(img);
  }
  /** What a Round photo proves: area, thermometer (when the room has two), half day, date, and the saved numbers. */
  function keptSay(d) {
    var G = self, p = d.closest ? d.closest('.tphoto') : null; if (!p) return '';
    var area = p.getAttribute('data-area'), slot = p.getAttribute('data-slot'), th = p.getAttribute('data-th') || '';
    var date = (G.CD && G.CD._roundDate) || (G.todayISO ? G.todayISO() : ''), a = ((G.CD && G.CD.areas) || []).filter(function (x) { return x.id === area; })[0];
    var tm = th && G.roundThermos ? G.roundThermos(area, date).filter(function (x) { return x.id === th; })[0] : null;
    var v = (G.roundSlotSaved && G.roundSlotSaved(area, slot, th, date)) || {};
    var nums = 'Min ' + (v.min || '\u2013') + ' \u00b7 Max ' + (v.max || '\u2013') + (v.spot ? ' \u00b7 Bed spot ' + v.spot : '') + ' \u00b0C';
    return [(a && (a.name || a.code)) || area, th ? 'Thermometer ' + ((tm && tm.name) || th) : '',
      (slot === 'pm' ? 'PM' : 'AM') + ' \u00b7 ' + (G.dmy ? G.dmy(date) : date), nums].filter(Boolean).join('\n');
  }
  return { kept: kept, keptSay: keptSay, notRead: notRead, KEY: KEY, on: on, mentioned: mentioned, offer: offer, grab: grab, chooser: chooser, readFile: readFile, readStill: readStill, CROPS: CROPS };
}));
