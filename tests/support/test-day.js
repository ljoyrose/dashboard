const TEST_DAY = '2026-12-20';
const TEST_NOW = `${TEST_DAY}T12:00:00Z`;
const pinTestDay = (page) => page.clock.setFixedTime(new Date(TEST_NOW));
module.exports = { TEST_DAY, TEST_NOW, pinTestDay };
