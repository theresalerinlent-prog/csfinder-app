const test = require('node:test');
const assert = require('node:assert');
const { toSchoolRow } = require('../src/lib/scorecard');

test('turns a Scorecard record into a School row', () => {
  const row = toSchoolRow(
    {
      id: 123,
      'school.name': 'Example University',
      'school.school_url': 'www.example.edu',
      'school.ownership': 1,
      'school.online_only': 0,
      'latest.cost.avg_net_price.overall': 9000,
      'latest.completion.completion_rate_4yr_150nt': 0.61,
    },
    { offersOnlineCs: true }
  );
  assert.strictEqual(row.unitId, 123);
  assert.strictEqual(row.url, 'https://www.example.edu');
  assert.strictEqual(row.isPublic, true);
  assert.strictEqual(row.onlineOnly, false);
  assert.strictEqual(row.offersOnlineCs, true);
  assert.strictEqual(row.avgNetPrice, 9000);
  assert.strictEqual(row.graduationRate, 0.61);
});

test('missing numbers stay null and never become zero', () => {
  const row = toSchoolRow({ id: 1, 'school.name': 'Gap College', 'latest.cost.tuition.in_state': null });
  assert.strictEqual(row.tuitionInState, null);
  assert.strictEqual(row.medianEarnings, null);
  assert.strictEqual(row.url, null);
});
