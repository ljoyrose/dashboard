/*!
 * BLDDetailHead - the one header for every drill-down, detail, edit and record view (4 Dec 2026, the owner: "name of dog is
 * tiny"; "improve designs in all places"). One row: Back, then a small photo or icon, then the subject (a dog, litter, room
 * or item) as the page heading, with what you are looking at under it ("Elbows X-ray · edit result").
 *   BLDDetailHead.html(o, esc)   o: { title, sub, back: {label, attrs}, photoId, icon (svg markup), expectPhoto }
 *       title   the subject's name: the largest heading on the view (data-subject; the usability guard's "subject" rule)
 *       sub     what is shown, in plain words
 *       back    the Back button: its words (default "Back") and the attributes the page already uses (e.g. data-bb-edit-back="1")
 *       photoId the main photo's file id (the page loads it: img.dogphoto.off[data-photo-id]); icon when there is none
 *       expectPhoto true when the subject has a main photo: the guard then checks it is shown
 *   BLDDetailHead.label(col)     a column name as a field label in sentence case: "tested_on" -> "Tested on"
 *   BLDDetailHead.dateText(iso)  "23 Feb 2023" (BLDDates.long when the page has it), '' for no date
 * The look is house.css (.dhead, screen only). Works in a browser (window.BLDDetailHead) and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDDetailHead = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function t(x) { return String(x == null ? '' : x).trim(); }
  function plainEsc(s) { return t(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function label(col) {
    var s = t(col).replace(/[_\s]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateText(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t(iso));
    if (!m) return '';
    var D = typeof self !== 'undefined' && self.BLDDates;
    return D && D.long ? D.long(m[0]) : Number(m[3]) + ' ' + MON[Number(m[2]) - 1] + ' ' + m[1];
  }

  function html(o, esc) {
    o = o || {}; esc = esc || plainEsc;
    var back = o.back || {}, attrs = back.attrs || {};
    var a = Object.keys(attrs).map(function (k) { return ' ' + k + '="' + esc(attrs[k]) + '"'; }).join('');
    var pic = o.photoId ? '<span class="dhead-pic"><img class="dogphoto off" alt="" data-photo-id="' + esc(o.photoId) + '" referrerpolicy="no-referrer"></span>'
      : o.icon ? '<span class="dhead-pic dhead-ic" aria-hidden="true">' + o.icon + '</span>' : '';
    return '<div class="dhead" data-subject-head' + (o.expectPhoto ? ' data-expect-photo' : '') + '>'
      + '<button type="button" class="btn dhead-back"' + a + '>' + esc(back.label || 'Back') + '</button>'
      + pic
      + '<div class="dhead-t"><h3 class="dhead-name" data-subject>' + esc(o.title) + '</h3>'
      + (t(o.sub) ? '<p class="dhead-sub">' + esc(o.sub) + '</p>' : '') + '</div></div>';
  }

  return { html: html, label: label, dateText: dateText };
}));
