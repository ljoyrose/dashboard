const DAY = 86400000;

function shiftDates(off) {
  const Real = globalThis.Date;
  function Shifted(...a) {
    if (!new.target) return new Real(Real.now() + off).toString();
    return Reflect.construct(Real, a.length ? a : [Real.now() + off], new.target === Shifted ? Real : new.target);
  }
  Shifted.prototype = Real.prototype;
  Real.prototype.constructor = Shifted;
  Object.setPrototypeOf(Shifted, Real);
  Shifted.now = function () { return typeof this === 'function' && this !== Shifted ? new this().getTime() : Real.now() + off; };
  Shifted.parse = Real.parse;
  Shifted.UTC = Real.UTC;
  Object.defineProperty(Shifted, 'length', { value: 7 });
  Object.defineProperty(Shifted, 'name', { value: 'Date' });
  globalThis.Date = Shifted;
  const fresh = (ms) => Math.abs(Real.now() - ms) < 60000;
  if (typeof File !== 'undefined' && typeof document !== 'undefined') {
    const file = Object.getOwnPropertyDescriptor(File.prototype, 'lastModified');
    Object.defineProperty(File.prototype, 'lastModified', { ...file, get() { const ms = file.get.call(this); return fresh(ms) ? ms + off : ms; } });
    const doc = Object.getOwnPropertyDescriptor(Document.prototype, 'lastModified');
    const two = (n) => String(n).padStart(2, '0');
    Object.defineProperty(Document.prototype, 'lastModified', { ...doc, get() {
      const text = doc.get.call(this);
      if (!fresh(Real.parse(text))) return text;
      const d = new Real(Real.parse(text) + off);
      return `${two(d.getMonth() + 1)}/${two(d.getDate())}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
    } });
  }
}

function days() {
  const text = process.env.DATE_SHIFT_DAYS;
  if (!text) return 0;
  if (!/^-?\d+$/.test(text)) throw new Error(`DATE_SHIFT_DAYS must be a whole number of days, not "${text}"`);
  return Number(text);
}

const browserSource = (n) => `(${shiftDates})(${n * DAY});`;

function installNode() {
  const n = days(), done = Symbol.for('date-shift');
  if (!n || globalThis[done]) return;
  globalThis[done] = n;
  shiftDates(n * DAY);
  const need = `--require ${JSON.stringify(__filename)}`, had = process.env.NODE_OPTIONS || '';
  if (!had.includes(need)) process.env.NODE_OPTIONS = `${had} ${need}`.trim();
}

async function installBrowser(context, page) {
  const n = days();
  if (!n) return;
  await context.addInitScript(browserSource(n));
  if (page && page.url() === 'about:blank') await page.evaluate(browserSource(n));
}

installNode();

module.exports = { DAY, days, browserSource, installBrowser };
