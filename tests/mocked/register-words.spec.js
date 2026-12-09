// Register and save wording works on any device (owner rule, 8 Dec 2026: "select", never "tap"; no "phone"). These three
// texts are on screen today: the daily checks register when a month is empty, the message when a save gets no answer,
// and the status filter's tip. Read from the page source; nothing is run.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');

const HUB = fs.readFileSync(path.resolve(__dirname, '..', '..', 'cdhub', 'index.html'), 'utf8');
const TEXTS = [
  'No checks recorded this month. Checks are done in the staff app, or with Done today on the calendars at the top of this page.',
  'No answer from the save script after 2½ minutes. It may still have saved: check with Refresh before trying again.',
  'Select a status to filter, All to clear. Collected and deceased are hidden until you select them.',
];

test('the daily checks, save and status filter texts say select and the staff app, never tap or phone @regression', () => {
  for (const t of TEXTS) {
    expect(HUB.includes(t), t).toBe(true);
    expect(t).not.toMatch(/\b(taps?|tapped|tapping|phones?)\b/i);
  }
  for (const old of ['done on the staff phone', 'tap Refresh', 'Tap a status to filter', 'until you tap them']) expect(HUB.includes(old), old).toBe(false);
});
