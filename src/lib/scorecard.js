// Talks to the College Scorecard and turns its messy answers into rows for our School table.
// It's kept apart from the import script so the conversion part can be tested without internet.

const API = 'https://api.data.gov/ed/collegescorecard/v1/schools';

// Every number we ask the government for. Dotted names are how their API spells nested data.
const FIELDS = [
  'id',
  'school.name',
  'school.city',
  'school.state',
  'school.school_url',
  'school.ownership',
  'school.online_only',
  'latest.cost.tuition.in_state',
  'latest.cost.tuition.out_of_state',
  'latest.cost.avg_net_price.overall',
  'latest.completion.completion_rate_4yr_150nt',
  'latest.student.retention_rate.four_year.full_time',
  'latest.admissions.admission_rate.overall',
  'latest.earnings.10_yrs_after_entry.median',
  'latest.academics.program.bachelors.computer',
];

// The API leaves gaps as null. A gap should stay a gap, never turn into a fake zero.
const orNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function toSchoolRow(r, { offersOnlineCs = false } = {}) {
  const url = r['school.school_url'];
  return {
    unitId: r.id,
    name: r['school.name'],
    city: r['school.city'] ?? null,
    state: r['school.state'] ?? null,
    // The government leaves off "https://", and a link without it won't open properly.
    url: url ? (/^https?:\/\//.test(url) ? url : `https://${url}`) : null,
    onlineOnly: r['school.online_only'] === 1,
    offersOnlineCs,
    isPublic: r['school.ownership'] === 1, // 1 = public. 2 = private nonprofit. 3 = for-profit.
    tuitionInState: orNull(r['latest.cost.tuition.in_state']),
    tuitionOutState: orNull(r['latest.cost.tuition.out_of_state']),
    avgNetPrice: orNull(r['latest.cost.avg_net_price.overall']),
    graduationRate: orNull(r['latest.completion.completion_rate_4yr_150nt']),
    retentionRate: orNull(r['latest.student.retention_rate.four_year.full_time']),
    admissionRate: orNull(r['latest.admissions.admission_rate.overall']),
    medianEarnings: orNull(r['latest.earnings.10_yrs_after_entry.median']),
  };
}

async function query(apiKey, params) {
  const qs = new URLSearchParams({ api_key: apiKey, fields: FIELDS.join(','), per_page: '100', ...params });
  const res = await fetch(`${API}?${qs}`);
  if (!res.ok) {
    const text = await res.text();
    // Never print the URL here. It has the key in it.
    throw new Error(`Scorecard said ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

// The API hands out results in pages of up to 100, so keep asking until we have them all.
async function fetchAll(apiKey, params) {
  const rows = [];
  for (let page = 0; ; page++) {
    const body = await query(apiKey, { ...params, page: String(page) });
    rows.push(...body.results);
    if (rows.length >= body.metadata.total || body.results.length === 0) return rows;
    await new Promise((r) => setTimeout(r, 300)); // Gentle on their servers.
  }
}

module.exports = { FIELDS, toSchoolRow, query, fetchAll };
