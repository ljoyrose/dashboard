var SETTING_KEYS_ = [
  { key: 'save.owner_direct', record_type: 'save', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: true, who_may_change: [] },
  { key: 'record.delete_on_correct', record_type: 'record', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'no', is_locked: true, who_may_change: [] },
  { key: 'record.future_dated_facts', record_type: 'record', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'no', is_locked: true, who_may_change: [] },
  { key: 'record.who_saved_stamp', record_type: 'record', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: true, who_may_change: [] },
  { key: 'visibility.inspector_guest', record_type: 'visibility', value_type: 'enum', allowed: ['as_visibility_rows'], 'default': 'as_visibility_rows', is_locked: true, who_may_change: [] },
  { key: 'retention.legal_floor', record_type: 'retention', value_type: 'enum', allowed: ['as_retention_rows'], 'default': 'as_retention_rows', is_locked: true, who_may_change: [] },
  { key: 'licence.labels', record_type: 'licence', value_type: 'enum', allowed: ['as_licence_rows'], 'default': 'as_licence_rows', is_locked: true, who_may_change: [] },
  { key: 'occupancy_plans.confirm_on_day.sold', record_type: 'occupancy_plans', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: true, who_may_change: [] },
  { key: 'occupancy_plans.confirm_on_day.deceased', record_type: 'occupancy_plans', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: true, who_may_change: [] },
  { key: 'occupancy_plans.confirm_on_day.collected', record_type: 'occupancy_plans', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: true, who_may_change: [] },
  { key: 'occupancy_plans.confirm_on_day.temporary', record_type: 'occupancy_plans', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: false, who_may_change: ['OWNER'] },
  { key: 'occupancy_plans.confirm_on_day.owned_by_family', record_type: 'occupancy_plans', value_type: 'bool', allowed: ['yes', 'no'], 'default': 'yes', is_locked: false, who_may_change: ['OWNER'] }
];

function settingKey_(key) {
  for (var i = 0; i < SETTING_KEYS_.length; i++) if (SETTING_KEYS_[i].key === key) return SETTING_KEYS_[i];
  return null;
}

function settingValueOk_(spec, value) {
  if (value === '') return false;
  if (spec.allowed) return spec.allowed.indexOf(value) >= 0;
  if (spec.value_type === 'number') return /^-?\d+(\.\d+)?$/.test(value);
  return true;
}

function settingFromRows_(spec, records, day, tenant) {
  var best = null, val = spec['default'];
  if (spec.is_locked || !records) return val;
  records.forEach(function (r) {
    if (String(r.rule_key || '') !== spec.key) return;
    if (tenant && r.tenant_id && r.tenant_id !== tenant) return;
    var from = String(r.effective_from || ''), to = String(r.to_date || ''), v = String(r.value || '').trim();
    if (!from || from > day || (to && to < day)) return;
    if (!settingValueOk_(spec, v)) return;
    if (best === null || from >= best) { best = from; val = v; }
  });
  return val;
}

function setting_(key, day) {
  var spec = settingKey_(key);
  if (!spec) return null;
  if (spec.is_locked) return spec['default'];
  var d = day || todayLondon_(new Date()), rules = null;
  try { rules = store_readSmall_(SETTINGS_FILE_); } catch (e) { rules = null; }
  return settingFromRows_(spec, rules ? rules.records : null, d, prop_(BLD.PROP.TENANT_ID));
}
