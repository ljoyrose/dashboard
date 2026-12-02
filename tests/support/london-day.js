// London calendar days for tests (2 Dec 2026). Adding n x 24 hours, or setDate in the machine's own time zone, and then
// reading the London date crosses a clock change and lands one day off in the last hour of a day (UTC 23:00-24:00 in
// winter for a day in summer time). These step whole calendar days from today in London.
const londonToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
// londonDay(n): the London date n days from today (n < 0 is in the past), as YYYY-MM-DD
const londonDay = (n) => { const d = new Date(londonToday() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Math.round(n)); return d.toISOString().slice(0, 10); };
module.exports = { londonToday, londonDay };
