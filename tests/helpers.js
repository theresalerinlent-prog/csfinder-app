// A fake database that lives in memory. It does only what our routes ask of it,
// so the tests run fast, offline, and never touch the real Supabase data.
const { createApp } = require('../src/createApp');

function fakePrisma(schools = []) {
  const users = [];
  let saved = [];
  let nextUser = 1;
  let nextSaved = 1;
  return {
    user: {
      findUnique: async ({ where }) => users.find((u) => u.email === where.email) || null,
      create: async ({ data }) => {
        const user = { id: nextUser++, ...data };
        users.push(user);
        return user;
      },
    },
    school: {
      findMany: async ({ where = {} } = {}) =>
        schools.filter(
          (s) =>
            (where.offersOnlineCs === undefined || s.offersOnlineCs === where.offersOnlineCs) &&
            (where.state === undefined || s.state === where.state) &&
            (!where.name || s.name.toLowerCase().includes(where.name.contains.toLowerCase()))
        ),
      findUnique: async ({ where }) => schools.find((s) => s.id === where.id) || null,
    },
    savedSchool: {
      findMany: async ({ where }) =>
        saved
          .filter((s) => s.userId === where.userId)
          .map((s) => ({ ...s, school: schools.find((x) => x.id === s.schoolId) })),
      upsert: async ({ where, update, create }) => {
        const key = where.userId_schoolId;
        const found = saved.find((s) => s.userId === key.userId && s.schoolId === key.schoolId);
        if (found) return Object.assign(found, update);
        const row = { id: nextSaved++, ...create };
        saved.push(row);
        return row;
      },
      deleteMany: async ({ where }) => {
        saved = saved.filter((s) => !(s.userId === where.userId && s.schoolId === where.schoolId));
      },
    },
  };
}

// Starts the app on a random free port and gives back a tiny helper for making requests.
async function startTestServer(schools, { authLimit = 1000 } = {}) {
  const app = createApp({ prisma: fakePrisma(schools), jwtSecret: 'test-secret-for-tests-only', authLimit });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { body, token } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { call, base, close: () => server.close() };
}

module.exports = { startTestServer, fakePrisma };
