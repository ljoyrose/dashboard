const EMAIL = 'quinn@example.test';
const OWN = EMAIL.split('@')[0].toLowerCase();
const OWNC = OWN.charAt(0).toUpperCase() + OWN.slice(1);
const STORE_KEY = 'ljr-dash-private-config';

module.exports = { EMAIL, OWN, OWNC, TAG: 'who-' + OWN, STORE_KEY };
