// The test owner: a placeholder sign-in address (config.js leaves money.owner empty; the private settings file fills it).
// Every page test gets it through the settings loader's browser store (see test.js), so pages run as they do once the
// file is in use. OWN is the key (part before @), OWNC its display form, TAG the ClickUp tag who-<key>.
const EMAIL = 'quinn@example.test';
const OWN = EMAIL.split('@')[0].toLowerCase();
const OWNC = OWN.charAt(0).toUpperCase() + OWN.slice(1);
const STORE_KEY = 'ljr-dash-private-config';

module.exports = { EMAIL, OWN, OWNC, TAG: 'who-' + OWN, STORE_KEY };
