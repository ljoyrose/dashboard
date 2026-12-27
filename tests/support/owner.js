// The owner's ClickUp key (OWN) and its display form (OWNC), read from config.js the same way factory/index.html builds them,
// so tests and fixtures carry no owner names (public repo rule, 19 Dec 2026).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const noop = () => {};
const w = { addEventListener: noop };
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8'),
  vm.createContext({ window: w, self: w, document: { addEventListener: noop, documentElement: {} }, navigator: {}, location: {} }));
const OWN = String(((w.DASH_CONFIG || {}).money || {}).owner || '').split('@')[0].toLowerCase();
const OWNC = OWN.charAt(0).toUpperCase() + OWN.slice(1);

module.exports = { OWN, OWNC, TAG: 'who-' + OWN };
