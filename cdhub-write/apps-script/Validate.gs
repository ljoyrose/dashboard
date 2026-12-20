/** Checking what the browser sends. Every message is plain English: staff read them. */

/** Build an Error that carries a machine code and a plain-English message. */
function err_(code, message, extra) {
  var e = new Error(message);
  e.code = code;
  e.userMessage = message;
  if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) e[k] = extra[k];
  return e;
}

var TEMP_RE_ = /^-?\d{1,2}(\.\d)?$/;   // 1 decimal place (the owner, 7 Nov 2026)
var ID_RE_ = /^[A-Za-z0-9][A-Za-z0-9_.\-]{0,80}$/;
var DATE_RE_ = /^\d{4}-\d{2}-\d{2}$/;
var ISO_DT_RE_ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+\-]\d{2}:\d{2})$/;
// eslint-disable-next-line no-control-regex
var CONTROL_RE_ = /[\u0000-\u0008\u000a-\u001f\u007f]/;

function isRealDate_(s) {
  if (!DATE_RE_.test(s)) return false;
  var p = s.split('-'), y = +p[0], m = +p[1], d = +p[2];
  var dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Check browser input against a table spec.
 * @return {{clean:Object, errors:Object}} errors maps field name -> message.
 */
function validateInput_(spec, fields, lookups, nowMs, opts) {
  var errors = {}, clean = {};
  fields = fields || {};
  var name;

  // "Save anyway" (overseer 12 Nov 2026): an unusual value (temperature outside TEMP_MIN..TEMP_MAX, a time more than
  // PERIOD_MAX_AGE_HOURS ago) is a warning, not a stop. Any table takes confirm_unusual = yes; it is never a column.
  var confirmed = String(fields.confirm_unusual == null ? '' : fields.confirm_unusual).trim() === 'yes', warn = false;
  if (!Object.prototype.hasOwnProperty.call(spec.input, 'confirm_unusual') && fields.confirm_unusual != null &&
      String(fields.confirm_unusual).trim() !== '' && !confirmed) errors.confirm_unusual = 'Not one of: yes.';
  for (name in fields) {
    if (name === 'confirm_unusual') continue;
    if (Object.prototype.hasOwnProperty.call(fields, name) &&
        !Object.prototype.hasOwnProperty.call(spec.input, name)) {
      errors[name] = 'This is not a field you can set. The system fills it in.';
    }
  }

  for (name in spec.input) {
    if (!Object.prototype.hasOwnProperty.call(spec.input, name)) continue;
    var def = spec.input[name];
    var raw = fields[name];
    if (Array.isArray(raw) && def.type === 'idlist') raw = raw.join('|');
    var v = (raw === undefined || raw === null) ? '' : String(raw).trim();
    if (v === '' && def.dflt !== undefined) v = def.dflt;
    if (v === '') {
      if (def.required) errors[name] = 'This is needed.';
      clean[name] = '';
      continue;
    }
    switch (def.type) {
      case 'text':
        var textCap = def.max || BLD.LIMITS.MAX_TEXT_CHARS;
        if (v.length > textCap) errors[name] = 'Too long (keep it under ' + textCap + ' characters).';
        else if (CONTROL_RE_.test(v)) errors[name] = 'Please use plain text on one line.';
        else if (/^[=+\-@\t]/.test(v)) errors[name] = 'Please do not start with = + - or @ (spreadsheets would treat it as a formula).';
        else clean[name] = v;
        break;
      case 'temp':
        if (!TEMP_RE_.test(v)) {
          errors[name] = 'Type a temperature in degrees C with at most 1 decimal, e.g. 21.4.';
        } else {
          var n = parseFloat(v);
          if ((n < BLD.LIMITS.TEMP_MIN || n > BLD.LIMITS.TEMP_MAX) && !confirmed) {
            errors[name] = 'Unusual: outside ' + BLD.LIMITS.TEMP_MIN + ' to ' + BLD.LIMITS.TEMP_MAX + ' C. Check the number, or save anyway.'; warn = true;
          } else clean[name] = n.toFixed(1);
        }
        break;
      case 'bool':
        if (/^(true|yes|1)$/i.test(v)) clean[name] = 'true';
        else if (/^(false|no|0)$/i.test(v)) clean[name] = 'false';
        else errors[name] = 'Choose yes or no.';
        break;
      case 'enum':   // def.match: a fixed pattern that is also allowed (time_given 'part:<code>', 29 Nov 2026)
        if (def.values.indexOf(v) < 0 && !(def.match && def.match.test(v))) errors[name] = 'Not one of: ' + def.values.join(', ') + '.';
        else clean[name] = v;
        break;
      case 'date':
        if (!isRealDate_(v)) errors[name] = 'Use a real date as YYYY-MM-DD.';
        else clean[name] = v;
        break;
      case 'datetime':
        if (!ISO_DT_RE_.test(v) || isNaN(Date.parse(v))) {
          errors[name] = 'Use a date and time with its time zone, e.g. 2026-10-15T07:40:00+01:00.';
        } else {
          var t = Date.parse(v);
          if (t > nowMs + 5 * 60000) errors[name] = 'That time is in the future.';
          else if (opts && opts.oldestMs && t < opts.oldestMs) {
            errors[name] = 'That is older than these records are kept (' + opts.keepYears + ' years).';   // retention: a stop
          } else if (!(opts && opts.oldestMs) && t < nowMs - BLD.LIMITS.PERIOD_MAX_AGE_HOURS * 3600000 && !confirmed) {
            errors[name] = 'That is more than ' + Math.round(BLD.LIMITS.PERIOD_MAX_AGE_HOURS / 24) + ' days ago. Check the date, or save anyway.'; warn = true;
          }
          else clean[name] = v;
        }
        break;
      case 'number':   // any measured value (readings, 14 Nov 2026): no unit in the number, no range here (limits are rows)
        if (!/^-?\d{1,9}(\.\d{1,6})?$/.test(v)) errors[name] = 'Type a number, e.g. 0.05 or 21.4.';
        else clean[name] = v;
        break;
      case 'count':
        if (!/^\d{1,3}$/.test(v)) errors[name] = 'Use a whole number from 0 to 999.';
        else clean[name] = String(parseInt(v, 10));
        break;
      case 'idlist': {
        // a pipe-separated list of ids, each of which must exist in the lookup. Sorted and de-duplicated so the
        // same set of dogs always gives the same text (the repeat-tap guard relies on it).
        var parts = v.split('|').map(function (x) { return x.trim(); }).filter(String), seenIds = {}, uniq = [], badIds = [], j;
        for (j = 0; j < parts.length; j++) {
          if (seenIds[parts[j]]) continue;
          seenIds[parts[j]] = true; uniq.push(parts[j]);
        }
        if (!uniq.length) errors[name] = 'This is needed.';
        else if (uniq.length > (def.max || BLD.LIMITS.CHECK_MAX_DOGS)) errors[name] = 'Too many dogs in one list (the limit is ' + (def.max || BLD.LIMITS.CHECK_MAX_DOGS) + ').';
        else if (!lookups[def.lookup]) errors[name] = 'Cannot check this against ' + def.lookup + ' right now.';
        else {
          for (j = 0; j < uniq.length; j++) if (!ID_RE_.test(uniq[j]) || !lookups[def.lookup][uniq[j]]) badIds.push(uniq[j]);
          if (badIds.length) errors[name] = 'Not found in the ' + def.lookup + ' list: ' + badIds.slice(0, 3).join(', ') + (badIds.length > 3 ? ' and ' + (badIds.length - 3) + ' more' : '') + '.';
          else clean[name] = uniq.sort().join('|');
        }
        break;
      }
      case 'ref':
        if (!ID_RE_.test(v)) {
          errors[name] = 'That is not a valid id.';
        } else if (def.builtIn && def.builtIn.indexOf(v) >= 0) {
          clean[name] = v;   // a built-in id that needs no row (1.5.89: check_log data_check, bb_check)
        } else if (!lookups[def.lookup]) {
          errors[name] = 'Cannot check this against ' + def.lookup + ' right now.';
        } else if (!lookups[def.lookup][v]) {
          errors[name] = 'Not found in the ' + def.lookup + ' list: ' + v + '.';
        } else {
          clean[name] = v;
        }
        break;
      default:
        errors[name] = 'Unknown field type.';
    }
  }
  if (spec.checkRow) spec.checkRow(clean, errors, lookups);
  if (warn && !errors.confirm_unusual) errors.confirm_unusual = 'Save anyway?';   // the page shows a "Save anyway" button
  return { clean: clean, errors: errors };
}

/** Build a complete row object in table-column order from validated input. */
function buildRow_(spec, clean, ctx) {
  var row = {}, i;
  for (i = 0; i < spec.columns.length; i++) row[spec.columns[i]] = '';
  for (var k in clean) if (Object.prototype.hasOwnProperty.call(clean, k)) row[k] = clean[k];
  row.id = ctx.rowId;
  row.tenant_id = ctx.tenantId;
  if (ctx.correctsId) row.corrects_id = ctx.correctsId;
  spec.stamp(row, ctx);
  return row;
}

function rowValues_(columns, row) {
  return columns.map(function (c) { return row[c] === undefined ? '' : row[c]; });
}

/**
 * A new row's id: the table prefix and 8 random letters/digits, e.g. "sub-7k2q9xbm" (15 Nov 2026, Q4: every record
 * has a permanent meaningless id; the name is a separate, editable column). Never built from a name or a date, so the id
 * says nothing about the row and never needs to change. Existing ids are kept as they are. The second argument is
 * ignored (it was the date). Random bytes from two UUIDs, skipping their fixed version and variant digits.
 */
function newId_(prefix, longId) {
  var chars = 'abcdefghjkmnpqrstuvwxyz23456789', raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  // longId (1 Dec 2026): 12 characters for a save that no longer reads every old id (FAST APPEND ids): a clash is then
  // about 1 in 10^13 at 31,000 rows instead of 1 in 10^8
  var at = longId === true ? [0, 2, 4, 6, 8, 10, 20, 22, 32, 34, 52, 54] : [0, 2, 4, 6, 8, 10, 20, 22], id = '';
  for (var i = 0; i < at.length; i++) id += chars.charAt(parseInt(raw.substr(at[i], 2), 16) % chars.length);
  return prefix + '-' + id;
}

/** S4.2: a datetime as stored, in UTC: 'YYYY-MM-DDTHH:MM:SSZ'. Screens show London time. */
function utcIso_(d) { return new Date(d.getTime()).toISOString().replace(/\.\d{3}Z$/, 'Z'); }

function londonIso_(d) {
  return Utilities.formatDate(d, BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}
