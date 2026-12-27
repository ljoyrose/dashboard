// One record per kind of "not here", plus one record that is here, in design-name tables.
// Every working view must leave out the gone records; away records keep their place but are marked away.
// History and registers keep every row.
const DAY = '2026-12-27';
const AREA = 'area-nh-1';
const add = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const HERE = 'sub-nh-here';
const AWAY = [
  { id: 'sub-nh-away-status', status: 'off_site_temp' },
  { id: 'sub-nh-away-kind', kind: 'temporary' }
];
const GONE = [
  { id: 'sub-nh-dod', dod: -30 },
  { id: 'sub-nh-st-sold', status: 'Sold' },
  { id: 'sub-nh-st-collected', status: 'Collected' },
  { id: 'sub-nh-st-deceased', status: 'Deceased' },
  { id: 'sub-nh-kind-sold', kind: 'sold' },
  { id: 'sub-nh-kind-family', kind: 'owned_by_family' },
  { id: 'sub-nh-kind-deceased', kind: 'deceased' },
  { id: 'sub-nh-cls-collected', kind: 'sold', cls: 'Collected' },
  { id: 'sub-nh-cls-deceased', cls: 'Deceased' }
];
// Signals that must NOT hide a record on DAY: a gone status that starts later, and one that has ended.
const STILL_HERE = [
  { id: 'sub-nh-future-sold', status: 'Sold', from: 60 },
  { id: 'sub-nh-ended-sold', status: 'Sold', from: -300, to: -250 }
];
const ITEM_HERE = 'item-nh-here';
const ITEM_GONE = 'item-nh-ended';

// Dates are counted in days from `day` (default DAY), so the same records hold on any day the tests run.
// `area` (default AREA) is the room every record is placed in.
function tables(day, area) {
  day = day || DAY;
  const room = area || AREA;
  const start = add(day, -365), before = add(day, -30);
  const subject = [], subject_status = [], occupancy = [];
  const place = (id) => occupancy.push({ id: 'occ-' + id, subject_id: id, area_id: room, moved_in: start, moved_out: '', off_site_kind: '', classification: 'Adult' });
  const one = (r, n) => {
    subject.push({ id: r.id, name: 'Record ' + n, dod: r.dod ? add(day, r.dod) : '' });
    place(r.id);
    subject_status.push({ id: 'st0-' + r.id, subject_id: r.id, state: 'Active', from_date: start, to_date: '' });
    if (r.status) subject_status.push({ id: 'st1-' + r.id, subject_id: r.id, state: r.status, from_date: r.from ? add(day, r.from) : before, to_date: r.to ? add(day, r.to) : '' });
    if (r.kind || r.cls) occupancy.push({ id: 'out-' + r.id, subject_id: r.id, area_id: '', moved_in: before, moved_out: '', off_site_kind: r.kind || '', classification: r.cls || '' });
  };
  let n = 1;
  one({ id: HERE }, n++);
  AWAY.concat(GONE, STILL_HERE).forEach((r) => one(r, n++));
  return {
    area: [{ id: room, code: 'NH1', grouping: 'N', group_sort: '1' }],
    subject, subject_status, occupancy,
    requirement: [
      { id: 'req-nh-1', need_type: 'item.in_use', target_table: 'items', target_id: ITEM_GONE, from_date: start, to_date: add(day, -40), source: 'Broken' }
    ],
    items: [
      { id: ITEM_HERE, name: 'Item here', item_no: '1' },
      { id: ITEM_GONE, name: 'Item ended', item_no: '2' }
    ]
  };
}

module.exports = { DAY, AREA, HERE, AWAY, GONE, STILL_HERE, ITEM_HERE, ITEM_GONE, tables };
