/* Area walk (lazy; loads the first time Areas opens, LAZY.walk in index.html).
   A person walking a cabin checks each dog against what is in front of them: name, colour, size and chip number.
   Each dog row keeps its name-and-colour button and its sex, age and litter line, and adds a second line: the size word
   and the chip number in full, in groups of three so it can be read aloud against a scanner. No chip on file: no chip
   part (no new wording). The cabin's strip adds The round's own words, "Takes … · N here", so both pages say the same.
   Screen only: the printed page is unchanged. Uses the hub's globals (esc, dogMoveChip, ageDays, ageYM, litName, spG,
   sizeName, CD) at call time. */
var BLDAreaWalk = (function () {
  var styled = 0;
  var CSS = '@media screen{'
    + '.adog .awid{flex:1 0 100%;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:0 0 4px 4px}'
    + '.awid .awsz{font-weight:600}'
    + '.awid .awchip{display:inline-flex;align-items:center;gap:4px;font-size:var(--fs-head);font-variant-numeric:tabular-nums;letter-spacing:.02em;white-space:nowrap}'   /* house font, 18 px token (one font, 14/15/18 only) */
    + '.awid .awchip .ricon{width:1em;height:1em}'
    + '.astrip .awtakes{flex:1 0 100%}'
    + '}@media print{.adog .awid,.astrip .awtakes{display:none!important}}';

  function style() {
    if (styled) return;
    styled = 1;
    var s = document.createElement('style');
    s.setAttribute('data-area-walk', '');
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* "900000000000107" -> "900 000 000 000 107"; anything that is not all digits is shown as typed */
  function chip(c) {
    var t = String(c == null ? '' : c).trim(), n = t.replace(/\s+/g, '');
    return /^\d{4,}$/.test(n) ? n.replace(/(\d{3})(?=\d)/g, '$1 ') : t;
  }

  /* One dog in a cabin card. Same button and line as before (tap = Move, unchanged); the size and chip line is added. */
  function dogLine(d, aid, sid, date) {
    if (!d) return '<div class="adog">' + dogMoveChip(d, aid, sid) + '</div>';
    var n = ageDays(d.dob, date), lit = d.birthLitter ? (CD.litters || []).filter(function (l) { return l.id === d.birthLitter; })[0] : null;
    var bits = [/^f/i.test(d.sex || '') ? 'female' : /^m/i.test(d.sex || '') ? 'male' : '', n !== null ? ageYM(n) : '', lit ? spG() + ' ' + litName(lit) : ''].filter(Boolean);
    var sz = d.sizeWord ? sizeName(d.sizeWord) : '', ch = chip(d.chip);
    var id = sz || ch ? '<div class="awid" data-awid="' + esc(sid) + '">'
      + (sz ? '<span class="awsz" data-awsz>' + esc(sz) + '</span>' : '')
      + (ch ? '<span class="awchip" data-awchip><svg class="ricon" aria-hidden="true"><use href="#i-chip"/></svg><span class="sr">Microchip </span>' + esc(ch) + '</span>' : '')
      + '</div>' : '';
    return '<div class="adog" data-adog="' + esc(sid) + '">' + dogMoveChip(d, aid, sid) + (bits.length ? ' <span class="mut">' + esc(bits.join(' · ')) + '</span>' : '') + id + '</div>';
  }

  /* The round's capacity words for a cabin (index.html pageRound): only once the flap is chosen */
  function takes(aid, chk, n, cur) {
    if (!cur || !chk) return '';
    var t = chk.status === 'over' ? chk.message : (chk.alternatives ? 'Takes ' + chk.alternatives + ' · ' : '') + n + ' here';
    return t ? '<span class="mut awtakes" data-awtakes="' + esc(aid) + '">' + esc(t) + '</span>' : '';
  }

  return { style: style, chip: chip, dogLine: dogLine, takes: takes };
})();
