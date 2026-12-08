// House colours only on the owner page (the owner, 8 Dec 2026: "check colour and style in all sections"). On every owner tab at a
// 412px phone, every word, fill and line drawn is a colour tokens.css makes in that look, and no button but a pressed / chosen one
// has a fill other than the house paper, card or hover grey (a meaning button shows its meaning in its line). The dog's own coat
// and nose swatches (.sw, .nose) are its real colours, not the house's. The code side is tools/lint (COLOUR, no known count on
// cdhub/index.html). Pretend Google and Drive; every row is invented.
const { test, expect } = require('../support/test');
const { HUBS, go } = require('../support/hubs');

function offHouse() {
  const probe = document.createElement('i'); document.body.appendChild(probe);
  const norm = (c) => { probe.style.color = ''; probe.style.color = c; return getComputedStyle(probe).color; };
  const names = new Set();
  for (const sh of document.styleSheets) { if (!/tokens\.css/.test(sh.href || '')) continue; for (const r of sh.cssRules) { const st = r.style; if (st) for (let i = 0; i < st.length; i++) if (st[i].startsWith('--')) names.add(st[i]); } }
  const tok = new Map();
  for (const n of names) { const c = norm('var(' + n + ')'); if (c) tok.set(c, (tok.get(c) ? tok.get(c) + ' ' : '') + n); }
  probe.remove();
  const ok = (c) => c === 'rgba(0, 0, 0, 0)' || tok.has(c) || /^color\(srgb/.test(c);   // color(srgb …) is a hover mix of two tokens (house.css --hov)
  const vis = (e) => { const b = e.getBoundingClientRect(); if (!b.width || !b.height) return false; const d = e.closest('details:not([open])'); if (d && !(d.querySelector(':scope > summary') || d).contains(e)) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0; };
  const nm = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 3).map((c) => '.' + c).join('');
  const out = [];
  for (const e of document.querySelectorAll('#main *')) {
    if (!vis(e) || e.closest('.sw, .nose, canvas')) continue;
    const s = getComputedStyle(e), has = [['fill', s.backgroundColor]];
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) has.push(['words', s.color]);
    if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none') has.push(['line', s.borderTopColor]);
    if (e.namespaceURI === 'http://www.w3.org/2000/svg' && s.stroke !== 'none') has.push(['stroke', s.stroke]);
    for (const [k, c] of has) if (!ok(c) && !/^url/.test(c)) out.push(`${nm(e)}: ${k} ${c}`);
    // no bright solid fill (--ljr-2..7 or its -solid) anywhere: the house draws meaning as a line and a tint; the black broken
    // badge is the one fill a count may have (tokens.css K), a heading's small colour dot (.dot) is the house marker, and a done day on the
    // daily records calendar is solid green on purpose (the owner 17 Nov 2026: "say done then it shows as green"; by shape, not colour alone)
    if (/(^| )--ljr-[2-7](-solid)?( |$)/.test(tok.get(s.backgroundColor) || '') && !e.matches('.broken, .cnt.broken, .dot, .jd.done')) out.push(`${nm(e)}: solid fill ${s.backgroundColor} (${tok.get(s.backgroundColor)})`);
    if (e.matches('button, a.btn') && !e.matches('.on, [aria-pressed=true], [aria-selected=true], [aria-current], .jd.done')) {   // a meaning button shows its meaning in its line, never a fill
      const f = s.backgroundColor;
      if (f !== 'rgba(0, 0, 0, 0)' && !/^color\(srgb/.test(f) && !/--ljr-paper|--house-card|--ljr-cream|--house-paper|--house-canvas|--house-soft\b|-tint\b/.test(tok.get(f) || '')) out.push(`${nm(e)} "${e.textContent.trim().slice(0, 20)}": solid button fill ${f} (${tok.get(f) || 'not a token'})`);
    }
  }
  return [...new Set(out)];
}

test('owner page: every colour is a house token and no button has a bright solid fill, every tab at 412px @regression @live', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page);
  const views = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-go]')].map((b) => b.getAttribute('data-go')))]);
  const bad = [];
  await test.step('live: house colours on every owner tab', async () => {
    for (const v of views) {
      await go(page, v);
      await page.mouse.move(411, 899);
      await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
      await page.waitForTimeout(250);
      const n = v === 'dogs' ? await page.locator('#main details.dcs').count() : 0;
      for (let i = -1; i < n; i++) {
        if (i >= 0) { await page.evaluate((k) => document.querySelectorAll('#main details.dcs').forEach((d, j) => { d.open = j === k; }), i); await page.waitForTimeout(100); }
        for (const x of await page.evaluate(offHouse)) bad.push(`#/${v}${i >= 0 ? ' section ' + (i + 1) : ''}: ${x}`);
      }
    }
  });
  // The fixture has no medicine course, chosen calendar or photo with a sex disc, so those pieces are put on the page as the
  // page itself draws them (its own classes) and read the same way.
  await test.step('live: the medicine Given button, the calendar done day and vet mark, and a sex disc are house colours', async () => {
    await go(page, 'compliance');
    await page.evaluate(() => {
      const c = document.createElement('div'); c.className = 'card'; c.id = 'zz-pieces';
      c.innerHTML = '<div class="meds"><div class="med-due meds-due"><div class="med-acts"><button type="button" class="btn med-given">Given</button></div></div></div>'
        + '<div class="jdays"><button type="button" class="jd done">8</button><span class="jd" style="position:relative"><span class="jvet">v</span></span></div>'
        + '<div class="ph" style="position:relative;width:40px;height:40px"><span class="gicon m"><svg viewBox="0 0 10 10"><path d="M1 1L9 9"/></svg></span><span class="gicon f"></span></div>'
        + '<span class="st-bi" style="border:3px solid var(--sc)">Bitch</span>';
      (document.getElementById('jobCals') || document.querySelector('#main')).prepend(c);   // inside the calendar card, where its rules apply
    });
    for (const x of await page.evaluate(offHouse)) if (/zz-pieces|jd|jvet|gicon|med-given|st-bi/.test(x)) bad.push('pieces: ' + x);
    await page.evaluate(() => document.getElementById('zz-pieces').remove());
  });
  expect([...new Set(bad)]).toEqual([]);
});
