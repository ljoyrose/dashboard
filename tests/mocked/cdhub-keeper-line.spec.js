// Dog card keeper line (the owner 29 Nov 2026): a puppy reserved for a buyer home reads "Reserved for · <home>", a collected dog
// "Owner · <home>". "Assigned" read like a staff assignment. Invented rows only.
const { test, expect } = require('../fixtures/job34/load');

test('the dog card keeper line says Reserved for a reserved home and Owner after collection, never Assigned @regression @live', async ({ page, guard }) => {
  await HUBS_open(page, guard);
  const r = await page.evaluate(() => {
    const T = {
      'BLD-subject_owner.csv': [
        { id: 'own-a', subject_id: 'sub-a', household_id: 'hh-a', person_id: 'per-a', role: 'assigned' },
        { id: 'own-b', subject_id: 'sub-b', household_id: 'hh-b', person_id: 'per-b', role: 'assigned' },
        { id: 'own-b2', subject_id: 'sub-b', household_id: 'hh-c', person_id: 'per-c', role: 'owner' },
        { id: 'own-d', subject_id: 'sub-d', household_id: 'hh-d', person_id: 'per-d', role: 'assigned' }],
      'BLD-household.csv': [{ id: 'hh-a', household_name: 'Home A' }, { id: 'hh-b', household_name: 'Home B' }, { id: 'hh-c', household_name: 'Home C' },
        { id: 'hh-d', household_name: '', primary_person_id: 'per-d' }],
      'BLD-person.csv': [{ id: 'per-d', full_name: 'Person D' }]
    };
    return ['sub-a', 'sub-b', 'sub-d', 'sub-none'].map((id) => CDEnquiries.householdLine(T, id));
  });
  expect(r).toEqual(['Reserved for · Home A', 'Owner · Home C', 'Reserved for · Person D', '']);
});

async function HUBS_open(page, guard) {
  const { HUBS } = require('../fixtures/job34/load');
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('enquiries'));
  await page.waitForFunction(() => typeof CDEnquiries !== 'undefined');
}
