// Draws fake min/max thermometer screens as grey pixels, for testing the reader without any photo.
// Layout like the kennel units: big current reading on the left, MAX top right, MIN bottom right.
const SEG = { // segment boxes in a 10 x 18 digit cell: [x0, y0, x1, y1]
  a: [1.5, 0, 8.5, 1.6], b: [8.4, 1.2, 10, 8.6], c: [8.4, 9.4, 10, 16.8], d: [1.5, 16.4, 8.5, 18],
  e: [0, 9.4, 1.6, 16.8], f: [0, 1.2, 1.6, 8.6], g: [1.5, 8.2, 8.5, 9.8]
};
const DIGIT = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g' };

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function screen({ max, min, now = '20.1', W = 480, H = 300, slant = 0.12, ink = 40, paper = 190, glare = 40, noise = 10, seed = 1, labels = true, bezel = true, invert = false, range = false }) {
  const R = rng(seed), img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = paper - glare * (x / W) + glare * 0.5 * (y / H);
  const fill = (x0, y0, x1, y1, v, sl, yb) => {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
      const dx = sl * (yb - y);
      for (let x = Math.max(0, Math.floor(x0 + dx)); x < Math.min(W, Math.ceil(x1 + dx)); x++) img[y * W + x] = v;
    }
  };
  const number = (text, x, y, size) => {
    const k = size / 18, cellW = 10 * k, gap = 3.2 * k, yb = y + size;
    let cx = x;
    for (const ch of text) {
      if (ch === '.') { fill(cx - gap * 0.5 - 0.9 * k, yb - 1.8 * k, cx - gap * 0.5 + 0.9 * k, yb, ink, 0, yb); continue; }
      if (ch === '1') { // the "1" sits on the right side of its cell
        for (const s of 'bc') { const [a0, b0, a1, b1] = SEG[s]; fill(cx + a0 * k, y + b0 * k, cx + a1 * k, y + b1 * k, ink, slant, yb); }
        cx += cellW + gap; continue;
      }
      for (const s of DIGIT[ch] || '') { const [a0, b0, a1, b1] = SEG[s]; fill(cx + a0 * k, y + b0 * k, cx + a1 * k, y + b1 * k, ink, slant, yb); }
      cx += cellW + gap;
    }
  };
  if (bezel) { fill(0, 0, W, 6, 20, 0, 0); fill(0, H - 6, W, H, 20, 0, 0); fill(0, 0, 6, H, 20, 0, 0); fill(W - 6, 0, W, H, 20, 0, 0); }
  number(now, W * 0.04, H * 0.32, H * 0.3);
  if (labels) { // "MAX" / "MIN" as small marks to the left of each number
    for (const yy of [H * 0.1, H * 0.58]) for (let i = 0; i < 3; i++) fill(W * 0.52 + i * 8, yy, W * 0.52 + i * 8 + 5, yy + 9, ink, 0, 0);
    fill(W * 0.93, H * 0.12, W * 0.95, H * 0.15, ink, 0, 0); // degree sign
  }
  if (range) { // a printed range label such as "-50C~+70C" above the numbers: a row of small marks
    for (let i = 0; i < 9; i++) fill(W * 0.3 + i * 12, H * 0.03, W * 0.3 + i * 12 + 7, H * 0.03 + 8, ink, 0, 0);
  }
  number(max, W * 0.58, H * 0.14, H * 0.22);
  number(min, W * 0.58, H * 0.62, H * 0.22);
  const g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) { let v = img[i] + (R() - 0.5) * 2 * noise; if (invert) v = 255 - v; g[i] = Math.max(0, Math.min(255, Math.round(v))); }
  return { g, W, H };
}

/**
 * The common black-framed min/max unit (29 Nov 2026): a dark case with a range label such as -50~70 printed above the
 * lit screen; on the screen a big current reading on the left, MAX small at top right, MIN small at bottom right, all
 * digits one height with a decimal point, and small MAX / MIN words. tilt turns the whole picture (degrees); glare adds
 * a bright patch. Drawn pixels only.
 */
export function common({ max, min, now = '20.2', W = 560, H = 420, tilt = 0, glare = 0, noise = 8, seed = 1, slant = 0.1, range = true, lcd = 185, ink = 38 }) {
  const R = rng(seed), img = new Float32Array(W * H).fill(28);              // the black case
  const sx = Math.round(W * 0.06), sy = Math.round(H * 0.24), sw = Math.round(W * 0.88), sh = Math.round(H * 0.66);
  const fill = (x0, y0, x1, y1, v, sl = 0, yb = 0) => {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
      const dx = sl * (yb - y);
      for (let x = Math.max(0, Math.floor(x0 + dx)); x < Math.min(W, Math.ceil(x1 + dx)); x++) img[y * W + x] = v;
    }
  };
  const number = (text, x, y, size, v) => {
    const k = size / 18, cellW = 10 * k, gap = 3.2 * k, yb = y + size;
    let cx = x;
    for (const ch of text) {
      if (ch === '.') { fill(cx - 0.2 * k, yb - 1.8 * k, cx + 1.6 * k, yb, v); cx += 4.6 * k; continue; }   // the dot has its own narrow place, as on the unit
      if (ch === '~') { fill(cx, y + size * 0.45, cx + cellW, y + size * 0.55, v); cx += cellW + gap; continue; }
      const segs = ch === '1' ? 'bc' : (DIGIT[ch] || '');
      for (const s of segs) { const [a0, b0, a1, b1] = SEG[s]; fill(cx + a0 * k, y + b0 * k, cx + a1 * k, y + b1 * k, v, slant, yb); }
      cx += cellW + gap;
    }
  };
  if (range) number('-50~70', W * 0.3, H * 0.07, H * 0.09, 200);         // printed on the case, light on black
  fill(sx, sy, sx + sw, sy + sh, lcd);                                      // the lit screen
  for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) img[y * W + x] += -18 * ((x - sx) / sw);   // uneven light
  number(now, sx + sw * 0.04, sy + sh * 0.28, sh * 0.42, ink);              // the big current value
  const wy = (yy) => { for (let i = 0; i < 3; i++) fill(sx + sw * 0.58 + i * 7, yy, sx + sw * 0.58 + i * 7 + 4, yy + 7, ink); };
  wy(sy + sh * 0.06); wy(sy + sh * 0.56);                                   // the small MAX and MIN words
  number(max, sx + sw * 0.66, sy + sh * 0.12, sh * 0.25, ink);
  number(min, sx + sw * 0.66, sy + sh * 0.62, sh * 0.25, ink);
  if (glare) {                                                             // a bright patch, as from a ceiling light
    const gx = sx + sw * 0.3, gy = sy + sh * 0.3, rr = sw * 0.18;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.hypot(x - gx, y - gy); if (d < rr) img[y * W + x] += glare * (1 - d / rr); }
  }
  let g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(img[i] + (R() - 0.5) * 2 * noise)));
  if (tilt) {
    const a = -tilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = (W - 1) / 2, cy = (H - 1) / 2, out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = Math.round(cx + c * (x - cx) + s * (y - cy)), py = Math.round(cy - s * (x - cx) + c * (y - cy));
      out[y * W + x] = px >= 0 && py >= 0 && px < W && py < H ? g[py * W + px] : 28;
    }
    g = out;
  }
  return { g, W, H };
}

/**
 * The owner's unit as seen in a real photo (29 Nov 2026): black case with the range label "-50C~+70C" on the bezel
 * above a grey-green LCD window. Left: the big current value, every digit full height including the one after the
 * point (e.g. 20.4), with a small C at its top right. Right top: a tiny MAX word, the whole degrees and point in medium
 * digits (23.), then the tenths digit HALF height at the bottom right under a small C sign. A thin line across the
 * right half, then the same for MIN (17. and a half-height 5). Drawn pixels only.
 */
export function kennel({ max, min, now = '20.4', W = 600, H = 440, tilt = 0, glare = 0, noise = 8, seed = 1, slant = 0.1, range = true, lcd = 168, ink = 32, line = true, sep = 0.5 }) {
  const R = rng(seed), img = new Float32Array(W * H).fill(26);
  const sx = Math.round(W * 0.07), sy = Math.round(H * 0.22), sw = Math.round(W * 0.86), sh = Math.round(H * 0.66);
  const fill = (x0, y0, x1, y1, v, sl = 0, yb = 0) => {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
      const dx = sl * (yb - y);
      for (let x = Math.max(0, Math.floor(x0 + dx)); x < Math.min(W, Math.ceil(x1 + dx)); x++) img[y * W + x] = v;
    }
  };
  const digits = (text, x, y, size, v) => {   // returns the x after the last character
    const k = size / 18, cellW = 10 * k, gap = 3.2 * k, yb = y + size;
    let cx = x;
    for (const ch of text) {
      if (ch === '.') { fill(cx - 0.2 * k, yb - 2 * k, cx + 1.8 * k, yb, v); cx += 4.8 * k; continue; }
      if (ch === '~') { fill(cx, y + size * 0.45, cx + cellW, y + size * 0.55, v); cx += cellW + gap; continue; }
      const segs = ch === '1' ? 'bc' : (DIGIT[ch] || '');
      for (const s of segs) { const [a0, b0, a1, b1] = SEG[s]; fill(cx + a0 * k, y + b0 * k, cx + a1 * k, y + b1 * k, v, slant, yb); }
      cx += cellW + gap;
    }
    return cx;
  };
  const degC = (x, y, s, v) => {   // a small degree ring and C
    fill(x, y, x + s * 0.3, y + s * 0.08, v); fill(x, y + s * 0.22, x + s * 0.3, y + s * 0.3, v);
    fill(x, y, x + s * 0.08, y + s * 0.3, v); fill(x + s * 0.22, y, x + s * 0.3, y + s * 0.3, v);
    const cx = x + s * 0.42;
    fill(cx, y, cx + s * 0.5, y + s * 0.1, v); fill(cx, y + s * 0.6, cx + s * 0.5, y + s * 0.7, v); fill(cx, y, cx + s * 0.1, y + s * 0.7, v);
  };
  const word = (x, y, s, v) => { for (let i = 0; i < 3; i++) fill(x + i * s * 0.55, y, x + i * s * 0.55 + s * 0.4, y + s * 0.55, v); };
  if (range) digits('-50~70', W * 0.28, H * 0.06, H * 0.08, 205);          // on the black bezel, light on black
  fill(sx, sy, sx + sw, sy + sh, lcd);                                      // grey-green window
  for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) img[y * W + x] += -14 * ((x - sx) / sw);
  const bigS = sh * 0.34, bigEnd = digits(now, sx + sw * 0.03, sy + sh * 0.33, bigS, ink);
  degC(bigEnd - bigS * 0.1, sy + sh * 0.33, bigS * 0.3, ink);
  const rx = sx + sw * 0.6, mS = sh * 0.26;
  const side = (txt, top) => {   // "23.9" -> "23." medium, then "9" half height at the bottom, under a small C
    word(rx - sw * 0.01, top, sh * 0.06, ink);
    const y = top + sh * 0.1, end = digits(txt.slice(0, -1), rx, y, mS, ink);
    degC(end + mS * 0.02, y, mS * 0.36, ink);
    digits(txt.slice(-1), end + mS * 0.04, y + mS * 0.5, mS * 0.5, ink);
  };
  side(max, sy + sh * 0.03);
  if (line) fill(rx - sw * 0.02, sy + sh * sep, sx + sw - sw * 0.02, sy + sh * sep + 2, ink);
  side(min, sy + sh * 0.53);
  if (glare) {
    const gx = sx + sw * 0.3, gy = sy + sh * 0.3, rr = sw * 0.18;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.hypot(x - gx, y - gy); if (d < rr) img[y * W + x] += glare * (1 - d / rr); }
  }
  let g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(img[i] + (R() - 0.5) * 2 * noise)));
  if (tilt) {
    const a = -tilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = (W - 1) / 2, cy = (H - 1) / 2, out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = Math.round(cx + c * (x - cx) + s * (y - cy)), py = Math.round(cy - s * (x - cx) + c * (y - cy));
      out[y * W + x] = px >= 0 && py >= 0 && px < W && py < H ? g[py * W + px] : 26;
    }
    g = out;
  }
  return { g, W, H };
}
