// Turns a school's numbers into one score from 0 to 100, based on what matters to the person searching.
// The idea is simple: every number gets squeezed onto the same 0 to 1 scale first,
// then we blend them using the weights. Cost counts backwards, since cheaper is better.

// Pick the cheapest price we know about. Online schools often charge everyone the same.
function priceOf(school) {
  const prices = [school.avgNetPrice, school.tuitionInState, school.tuitionOutState].filter(
    (p) => typeof p === 'number'
  );
  return prices.length ? Math.min(...prices) : null;
}

// "Reputation" isn't one number anywhere, so this blends the closest honest signals:
// how many students finish, how many stay for year two, and what graduates earn.
function reputationSignals(school, maxEarnings) {
  const parts = [];
  if (typeof school.graduationRate === 'number') parts.push(school.graduationRate);
  if (typeof school.retentionRate === 'number') parts.push(school.retentionRate);
  if (typeof school.medianEarnings === 'number' && maxEarnings > 0) {
    parts.push(Math.min(school.medianEarnings / maxEarnings, 1));
  }
  if (school.abetAccredited) parts.push(1);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

// weights looks like { cost: 60, reputation: 40 }. They don't have to add up to 100.
function rankSchools(schools, weights = { cost: 50, reputation: 50 }) {
  const wCost = Math.max(Number(weights.cost) || 0, 0);
  const wRep = Math.max(Number(weights.reputation) || 0, 0);
  const total = wCost + wRep || 1;

  const prices = schools.map(priceOf).filter((p) => p !== null);
  const cheapest = prices.length ? Math.min(...prices) : 0;
  const priciest = prices.length ? Math.max(...prices) : 0;
  const maxEarnings = Math.max(0, ...schools.map((s) => s.medianEarnings || 0));

  return schools
    .map((school) => {
      const price = priceOf(school);
      // If every school costs the same, nobody gets an edge on price.
      const costScore =
        price === null ? null : priciest === cheapest ? 1 : 1 - (price - cheapest) / (priciest - cheapest);
      const repScore = reputationSignals(school, maxEarnings);

      // A missing number counts as zero, so schools with gaps in their data don't rank higher by default.
      const score = ((wCost * (costScore ?? 0) + wRep * (repScore ?? 0)) / total) * 100;
      return {
        ...school,
        price,
        costScore: costScore === null ? null : Math.round(costScore * 100),
        reputationScore: repScore === null ? null : Math.round(repScore * 100),
        score: Math.round(score),
      };
    })
    .sort((a, b) => b.score - a.score);
}

module.exports = { rankSchools, priceOf };
