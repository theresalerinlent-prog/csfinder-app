// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { rankSchools } = require('../src/lib/score');

const cheapWeak = { name: 'Cheap U', avgNetPrice: 5000, graduationRate: 0.3, retentionRate: 0.5 };
const pricyStrong = { name: 'Fancy U', avgNetPrice: 40000, graduationRate: 0.95, retentionRate: 0.97 };

test('cost-focused weights put the cheaper school first', () => {
  const ranked = rankSchools([pricyStrong, cheapWeak], { cost: 90, reputation: 10 });
  assert.strictEqual(ranked[0].name, 'Cheap U');
});

test('reputation-focused weights put the stronger school first', () => {
  const ranked = rankSchools([cheapWeak, pricyStrong], { cost: 10, reputation: 90 });
  assert.strictEqual(ranked[0].name, 'Fancy U');
});

test('weights do not need to add up to 100', () => {
  const a = rankSchools([cheapWeak, pricyStrong], { cost: 1, reputation: 1 });
  const b = rankSchools([cheapWeak, pricyStrong], { cost: 50, reputation: 50 });
  assert.deepStrictEqual(a.map((s) => s.score), b.map((s) => s.score));
});

test('a school missing its price does not beat a complete one', () => {
  const noPrice = { name: 'Mystery U', graduationRate: 0.5, retentionRate: 0.5 };
  const ranked = rankSchools([noPrice, cheapWeak], { cost: 100, reputation: 0 });
  assert.strictEqual(ranked[0].name, 'Cheap U');
});

test('empty list and bad weights do not crash', () => {
  assert.deepStrictEqual(rankSchools([]), []);
  assert.strictEqual(rankSchools([cheapWeak], { cost: 'abc', reputation: -5 }).length, 1);
});
