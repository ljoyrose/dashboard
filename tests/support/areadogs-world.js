// A pretend site for the Areas and dogs print: 3 blocks, 21 rooms that take dogs, 3 corridors (24 areas), 34 dogs,
// today's AM/PM temperatures (two out of band, one missed), room and dog checks, dog and litter notes. Invented rows only.
const DAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const at = (hh, mm) => DAY + 'T' + hh + ':' + (mm || '00') + ':00Z';
const pad = (n) => String(n).padStart(2, '0');

function world() {
  const area = [], requirement = [], occupancy = [], subject = [], weight = [], area_reading = [], thermometer = [], check_log = [];
  const blocks = [['Block 1', 1, 8], ['Block 2', 2, 7], ['Block 3', 3, 6]];
  let dogN = 0, roomN = 0;
  const sizes = [6, 12, 30];   // small, medium, large by weight
  blocks.forEach(([group, sort, rooms]) => {
    for (let i = 1; i <= rooms; i++) {
      roomN++;
      const id = 'ar-' + pad(roomN);
      area.push({ id, code: 'Room ' + sort + '.' + i, grouping: group, group_sort: String(sort * 100 + i), area_value: '6' });
      requirement.push({ id: 'rq-' + id, need_type: 'room.in_use', target_table: 'area', target_id: id, from_date: '2020-01-01' });
      thermometer.push({ id: 'th-' + id, name: 'Thermo ' + roomN, area_id: id });
      const dogsHere = roomN % 5 === 0 ? 0 : (roomN % 3 === 0 ? 3 : (roomN % 2 === 0 ? 2 : 1));
      for (let k = 0; k < dogsHere && dogN < 34; k++) {
        dogN++;
        const sid = 'd' + pad(dogN);
        subject.push({ id: sid, name: 'Dog A' + pad(dogN), sex: dogN % 2 ? 'Female' : 'Male', dob: '2021-0' + (1 + (dogN % 8)) + '-01' });
        weight.push({ subject_id: sid, performed_on: '2026-11-01', weight_kg: String(sizes[dogN % 3]) });
        occupancy.push({ subject_id: sid, area_id: id, moved_in: '2026-01-01' });
        check_log.push({ id: 'cf-' + sid, check_type_id: 'ct-feed', area_id: id, subject_id: sid, outcome: 'ok', item: 'Sample kibble', happened_at: at('08', '15') });
      }
      if (roomN !== 7) area_reading.push({ id: 'ra-' + id, area_id: id, thermometer_id: 'th-' + id, period_start: at('08'), taken_at: at('08'),
        min_c: roomN === 4 ? '6.5' : '12.0', max_c: roomN === 4 ? '9.0' : '15.5' });
      area_reading.push({ id: 'rp-' + id, area_id: id, thermometer_id: 'th-' + id, period_start: at('14'), taken_at: at('14'),
        min_c: '13.0', max_c: roomN === 11 ? '29.5' : '17.0' });
      if (roomN % 2) check_log.push({ id: 'cc-' + id, check_type_id: 'ct-clean', area_id: id, outcome: roomN === 9 ? 'concern' : 'ok', note: roomN === 9 ? 'Drain slow' : '', happened_at: at('09') });
    }
  });
  for (let c = 1; c <= 3; c++) {
    const id = 'ar-c' + c;
    area.push({ id, code: 'Corridor ' + c, grouping: 'Block ' + c, group_sort: String(c * 100 + 50), area_value: '' });
    requirement.push({ id: 'rq-' + id, need_type: 'room.in_use', target_table: 'area', target_id: id, from_date: '2020-01-01' });
    requirement.push({ id: 'rn-' + id, need_type: 'room.no_dogs', target_table: 'area', target_id: id, from_date: '2020-01-01' });
    thermometer.push({ id: 'th-' + id, name: 'Corridor thermo ' + c, area_id: id });
    area_reading.push({ id: 'rc-' + id, area_id: id, thermometer_id: 'th-' + id, period_start: at('08'), taken_at: at('08'), min_c: '10.0', max_c: '13.0' });
  }
  check_log.push({ id: 'cn-1', check_type_id: 'ct-dn', subject_id: 'd03', outcome: 'recorded', note: 'Limping on the left hind, vet called', happened_at: at('10') });
  check_log.push({ id: 'cn-2', check_type_id: 'ct-dn', subject_id: 'd12', outcome: 'recorded', note: 'Off food this morning', happened_at: at('09', '30') });
  const litter = [{ id: 'lit-1', dam_subject_id: 'd20', sire_subject_id: 'd21', born_on: '2026-10-01' }];
  check_log.push({ id: 'cn-3', check_type_id: 'ct-ln', litter_id: 'lit-1', outcome: 'recorded', note: 'Eyes opening', happened_at: at('11') });
  return {
    area, requirement, occupancy, subject, weight, litter, area_reading, thermometer, check_log,
    area_access: area.map((a) => ({ area_id: a.id, access_type: 'limited', from_date: '2020-01-01' })),
    area_capacity: [], subject_status: [], microchip: [], qr_tag: [], area_link: [],
    temperature_band: [{ id: 'tb-1', band: 'Adult', min_temp: '10', max_temp: '26', from_date: '2020-01-01' }],
    check_type: [{ id: 'ct-clean', type_key: 'clean', label: 'Clean the room' }, { id: 'ct-feed', type_key: 'feed', label: 'Feeding' },
      { id: 'ct-dn', type_key: 'dog_note', label: 'Dog note' }, { id: 'ct-ln', type_key: 'litter_note', label: 'Litter note' }],
    breeding_rule: [
      { rule_key: 'kennel.name', value: 'Sample Kennel', effective_from: '2020-01-01' },
      { rule_key: 'size_from_kg.medium', value: '10', effective_from: '2020-01-01', source: 'Pretend rule' },
      { rule_key: 'size_from_kg.large', value: '25', effective_from: '2020-01-01', source: 'Pretend rule' }]
  };
}

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
/** Opens the print page against the pretend site and shows Areas and dogs. Returns the reads made. */
async function openAreaDogs(page, tables) {
  const reads = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    reads.push(b);
    if (b.action && b.action !== 'read') throw new Error('nothing is written');
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [] } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-OWNER', SCRIPT]);
  await page.goto('cdhub/staff/print/');
  await page.getByRole('button', { name: 'Areas and dogs (by cabin)' }).click();
  return reads;
}

module.exports = { world, openAreaDogs, DAY, at };
