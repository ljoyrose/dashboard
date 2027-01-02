'use strict';

const READS = {
  OWNER: {
    area_reading: { days: 0, columns: ['id', 'area_id', 'min_c', 'max_c', 'taken_at', 'taken_by', 'mitigation_note', 'period_start', 'spot_c', 'corrects_id', 'room_empty', 'thermometer_id'] },
    check_log: { days: 0, columns: ['id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'covered_ids', 'exceptions'] },
    dispense: { days: 0, columns: ['id', 'subject_id', 'given_on', 'product', 'presentation', 'dose_volume', 'weight_band', 'weight_kg_used', 'dosage_basis', 'route', 'batch', 'batch_use_by', 'given_by', 'prescriber', 'reason', 'withdrawal_period', 'registration_number', 'source', 'ruling_needed', 'note', 'end_reason', 'course_id', 'planned_at', 'outcome', 'outcome_reason', 'prescription_id', 'corrects_id', 'change_reason'] }
  },
  STAFF: {
    area_reading: { days: 1, columns: ['area_id', 'period_start', 'thermometer_id'] },
    check_log: { days: 400, columns: ['id', 'check_type_id', 'area_id', 'subject_id', 'litter_id', 'outcome', 'note', 'taken_at', 'taken_by', 'happened_at', 'corrects_id', 'how_recorded', 'note_for_id', 'item', 'amount', 'item_id', 'time_given', 'covered_ids', 'exceptions'] },
    dispense: { days: 14, columns: ['id', 'subject_id', 'given_on', 'product', 'course_id', 'planned_at', 'outcome', 'corrects_id', 'end_reason'] }
  }
};
const DAY_COL = { area_reading: 'taken_at', check_log: 'taken_at', dispense: 'given_on' };
function readAs(role, table, rows, filter, now) {
  const shape = READS[role][table], f = filter || {}, at = now || Date.now();
  if (!shape) return { ok: false, code: 'NOT_ALLOWED', message: 'Pretend' };
  const seen = rows.filter((r) => {
    const v = String(r[DAY_COL[table]] || ''), t = Date.parse(v), d = v.slice(0, 10);
    return !(shape.days && (isNaN(t) || t < at - shape.days * 86400000)) && !(f.from && d < f.from) && !(f.to && d > f.to) && !(f.area_id && r.area_id !== f.area_id);
  });
  return { ok: true, result: { table, fields: shape.columns, count: seen.length, truncated: false, role, scope: shape.days ? 'rows from the last ' + shape.days + ' days' : 'all rows',
    rows: seen.map((r) => Object.fromEntries(shape.columns.map((c) => [c, r[c] === undefined ? '' : r[c]]))) } };
}
module.exports = { READS, readAs };
