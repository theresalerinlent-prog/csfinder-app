// Fills the database with real schools from the College Scorecard.
//
//   npm run import:check   Tests the connection and field names. Writes nothing.
//   npm run import         Does the real import. Safe to run again anytime.
require('dotenv').config();
const extra = require('../data/extra-schools.json');
const { FIELDS, toSchoolRow, query, fetchAll } = require('../src/lib/scorecard');

const apiKey = process.env.SCORECARD_API_KEY;
if (!apiKey) {
  console.error('SCORECARD_API_KEY is missing from your .env file.');
  process.exit(1);
}

async function check() {
  console.log('Asking the Scorecard for a sample of 20 schools...');
  const body = await query(apiKey, { per_page: '20', 'school.degrees_awarded.predominant': '3' });
  console.log(`Connection works. ${body.metadata.total} bachelor's-focused schools in total.\n`);
  console.log('How many of the 20 sample schools had a value for each field:');
  for (const f of FIELDS) {
    const filled = body.results.filter((r) => r[f] !== null && r[f] !== undefined).length;
    console.log(`  ${String(filled).padStart(2)} / 20   ${f}`);
  }
  console.log('\nA field with 0 usually means the name is wrong. Send me this list if you see any.');
}

async function run() {
  const prisma = require('../src/lib/prisma');
  const CS = 'latest.academics.program.bachelors.computer';

  // The Scorecard only lets us filter on some fields, and online_only isn't one of them.
  // So we download every bachelor's-focused school (about 20 pages) and sort through them here.
  console.log("Downloading bachelor's-focused schools (this takes a minute)...");
  const all = await fetchAll(apiKey, { 'school.degrees_awarded.predominant': '3' });
  console.log(`  got ${all.length} schools`);

  // This number says whether a school offers a CS bachelor's. I expect: 0 = no, 1 = yes,
  // 2 = yes but only online, 3 = yes, both online and in person. The tally lets us check that guess.
  const tally = {};
  for (const r of all) tally[r[CS]] = (tally[r[CS]] || 0) + 1;
  console.log('  CS program flag values across all schools:', JSON.stringify(tally));

  const found = new Map(); // unitId -> row. A Map stops the same school being added twice.
  for (const r of all) {
    const flag = r[CS];
    const fullyOnline = r['school.online_only'] === 1;
    if (flag >= 2 || (fullyOnline && flag >= 1)) found.set(r.id, toSchoolRow(r, { offersOnlineCs: true }));
  }
  console.log(`  ${found.size} of them have an online CS bachelor's`);

  // Backup plan. If the flag never says "online" (no 2s or 3s), fall back to the hand-picked list.
  if (!tally[2] && !tally[3]) {
    console.log('No schools flagged as online-CS, so using the hand-picked list instead...');
    for (const name of extra.names) {
      const body = await query(apiKey, { 'school.name': name, per_page: '10' });
      const match = body.results.find((r) => r['school.name'].toLowerCase() === name.toLowerCase());
      if (match) {
        found.set(match.id, toSchoolRow(match, { offersOnlineCs: true }));
        console.log(`  matched   "${name}"`);
      } else {
        console.log(`  NO MATCH  "${name}"`);
      }
    }
  }

  // Save everything. Upsert means "update if it exists, otherwise create", so re-running is safe.
  // On update we leave abetAccredited and notes alone, because those are the ones I fill in by hand.
  for (const row of found.values()) {
    await prisma.school.upsert({ where: { unitId: row.unitId }, update: row, create: row });
  }
  console.log(`\nDone. ${found.size} schools saved.`);
  await prisma.$disconnect();
}

(process.argv.includes('--check') ? check() : run()).catch((err) => {
  console.error('\nSomething went wrong:', err.message);
  process.exit(1);
});
