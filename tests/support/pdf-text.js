// Text of each page of a Chromium PDF, read through each font's own ToUnicode map.
// The old reader added a fixed offset to glyph numbers, which only held for one font's glyph order: with another
// default font installed (Inter here, 1 Dec 2026) the text came out garbled and the yearly print test failed though
// the print was right. This reads what the PDF itself says each glyph means, so it works with any installed font.
const zlib = require('zlib');

function objects(raw) {
  const out = {};
  const re = /(\d+) 0 obj\b([\s\S]*?)\bendobj/g;
  let m;
  while ((m = re.exec(raw))) {
    const body = m[2];
    const s = /\bstream\r?\n/.exec(body);
    const dict = s ? body.slice(0, s.index) : body;
    let data = null;
    if (s) {
      const end = body.lastIndexOf('endstream');
      data = Buffer.from(body.slice(s.index + s[0].length, end).replace(/\r?\n$/, ''), 'latin1');
      if (/\/FlateDecode/.test(dict)) { try { data = zlib.inflateSync(data); } catch (e) { data = null; } }
    }
    out[m[1]] = { dict, data: data ? data.toString('latin1') : '' };
  }
  return out;
}

const ref = (txt, key) => { const m = new RegExp('/' + key + '\\s+(\\d+) 0 R').exec(txt); return m ? m[1] : null; };
const utf16 = (hex) => { let s = ''; for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return s; };

function cmap(text) {
  const map = {};
  (text.match(/beginbfchar([\s\S]*?)endbfchar/g) || []).forEach((b) => {
    const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g; let m;
    while ((m = re.exec(b))) map[parseInt(m[1], 16)] = utf16(m[2]);
  });
  (text.match(/beginbfrange([\s\S]*?)endbfrange/g) || []).forEach((b) => {
    const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g; let m;
    while ((m = re.exec(b))) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
      if (m[4] !== undefined) { const base = parseInt(m[4], 16); for (let c = lo; c <= hi; c++) map[c] = String.fromCharCode(base + c - lo); }
      else { const list = m[5].match(/<([0-9A-Fa-f]+)>/g) || []; list.forEach((h, i) => { map[lo + i] = utf16(h.slice(1, -1)); }); }
    }
  });
  return map;
}

function pageIds(objs, id) {
  const o = objs[id]; if (!o) return [];
  if (/\/Type\s*\/Page\b/.test(o.dict)) return [id];
  const kids = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict);
  return kids ? (kids[1].match(/(\d+) 0 R/g) || []).flatMap((r) => pageIds(objs, r.split(' ')[0])) : [];
}

/** One string per page, in page order. */
function pdfPageText(buf) {
  const objs = objects(Buffer.from(buf).toString('latin1'));
  const root = Object.keys(objs).find((k) => /\/Type\s*\/Pages\b/.test(objs[k].dict) && !/\/Parent\s/.test(objs[k].dict));
  return pageIds(objs, root).map((pid) => {
    const page = objs[pid].dict;
    const resId = ref(page, 'Resources');
    const res = resId ? objs[resId].dict : page;
    const fontId = ref(res, 'Font');
    const fontDict = fontId ? objs[fontId].dict : ((/\/Font\s*<<([\s\S]*?)>>/.exec(res) || [])[1] || '');
    const maps = {}, fre = /\/([A-Za-z0-9_.]+)\s+(\d+) 0 R/g; let f;
    while ((f = fre.exec(fontDict))) {
      const fd = (objs[f[2]] || {}).dict || '', tu = ref(fd, 'ToUnicode');
      // a Type0 (CID) font uses two-byte codes; a simple or Type3 font (system-ui is embedded as Type3) uses one byte
      maps[f[1]] = { map: tu ? cmap(objs[tu].data) : {}, hex: /\/Subtype\s*\/Type0\b/.test(fd) ? 4 : 2 };
    }
    const contents = /\/Contents\s*\[([^\]]*)\]/.exec(page);
    const cids = contents ? (contents[1].match(/(\d+) 0 R/g) || []).map((r) => r.split(' ')[0]) : [ref(page, 'Contents')];
    let s = '', cur = { map: {}, hex: 4 }, t;
    const tok = /\/([A-Za-z0-9_.]+)\s+[-\d.]+\s+Tf|<([0-9A-Fa-f]+)>/g;
    cids.forEach((cid) => {
      const data = (objs[cid] || {}).data || '';
      tok.lastIndex = 0;
      while ((t = tok.exec(data))) {
        if (t[1]) { cur = maps[t[1]] || { map: {}, hex: 4 }; continue; }
        for (let i = 0; i + cur.hex <= t[2].length; i += cur.hex) { const ch = cur.map[parseInt(t[2].slice(i, i + cur.hex), 16)]; if (ch !== undefined) s += ch; }
      }
    });
    return s;
  });
}

module.exports = { pdfPageText };
