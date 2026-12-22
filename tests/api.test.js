// Run everything with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { startTestServer } = require('./helpers');

const SCHOOLS = [
  { id: 1, name: 'Budget Online College', state: 'FL', offersOnlineCs: true, avgNetPrice: 6000, graduationRate: 0.4, retentionRate: 0.6 },
  { id: 2, name: 'Prestige State University', state: 'AZ', offersOnlineCs: false, avgNetPrice: 30000, graduationRate: 0.9, retentionRate: 0.95, medianEarnings: 90000 },
  { id: 3, name: 'Middle Ground Online', state: 'FL', offersOnlineCs: true, avgNetPrice: 12000, graduationRate: 0.7, retentionRate: 0.8 },
];

async function withServer(fn) {
  const server = await startTestServer(SCHOOLS);
  try {
    await fn(server.call);
  } finally {
    server.close();
  }
}

const signUp = async (call, email = 'a@example.com') =>
  (await call('POST', '/api/auth/register', { body: { email, password: 'password123' } })).body.token;

test('health check answers ok', () =>
  withServer(async (call) => {
    const res = await call('GET', '/health');
    assert.deepStrictEqual([res.status, res.body], [200, { status: 'ok' }]);
  }));

test('register, then log in, and duplicates are refused', () =>
  withServer(async (call) => {
    const creds = { email: 'Me@Example.com', password: 'password123' };
    assert.strictEqual((await call('POST', '/api/auth/register', { body: creds })).status, 201);
    // The same email in different capitals is still the same email.
    assert.strictEqual((await call('POST', '/api/auth/register', { body: { ...creds, email: 'me@example.com' } })).status, 409);
    const login = await call('POST', '/api/auth/login', { body: creds });
    assert.strictEqual(login.status, 200);
    assert.ok(login.body.token);
    assert.strictEqual((await call('POST', '/api/auth/login', { body: { ...creds, password: 'wrongwrong' } })).status, 401);
    assert.strictEqual((await call('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'password123' } })).status, 401);
  }));

test('bad sign-ups are rejected', () =>
  withServer(async (call) => {
    for (const body of [{}, { email: 'nope', password: 'password123' }, { email: 'a@b.co', password: 'short' }]) {
      assert.strictEqual((await call('POST', '/api/auth/register', { body })).status, 400);
    }
  }));

test('searching ranks by the weights you choose', () =>
  withServer(async (call) => {
    const cheap = await call('GET', '/api/schools?costWeight=95&reputationWeight=5');
    assert.strictEqual(cheap.body[0].name, 'Budget Online College');
    const prestige = await call('GET', '/api/schools?costWeight=5&reputationWeight=95');
    assert.strictEqual(prestige.body[0].name, 'Prestige State University');
  }));

test('filters narrow the results', () =>
  withServer(async (call) => {
    const online = await call('GET', '/api/schools?online=true');
    assert.deepStrictEqual(online.body.map((s) => s.id).sort(), [1, 3]);
    const capped = await call('GET', '/api/schools?maxPrice=10000');
    assert.deepStrictEqual(capped.body.map((s) => s.id), [1]);
    assert.strictEqual((await call('GET', '/api/schools?q=prestige')).body.length, 1);
    assert.strictEqual((await call('GET', '/api/schools/999')).status, 404);
    assert.strictEqual((await call('GET', '/api/schools/abc')).status, 400);
  }));

test('the shortlist needs a login', () =>
  withServer(async (call) => {
    assert.strictEqual((await call('GET', '/api/saved')).status, 401);
    assert.strictEqual((await call('GET', '/api/saved', { token: 'junk' })).status, 401);
  }));

test('save, update a note, list and remove a school', () =>
  withServer(async (call) => {
    const token = await signUp(call);
    assert.strictEqual((await call('POST', '/api/saved', { token, body: { schoolId: 1, note: 'cheapest' } })).status, 201);
    await call('POST', '/api/saved', { token, body: { schoolId: 1, note: 'still cheapest' } });
    const list = await call('GET', '/api/saved', { token });
    assert.strictEqual(list.body.length, 1);
    assert.strictEqual(list.body[0].note, 'still cheapest');
    assert.strictEqual(list.body[0].school.name, 'Budget Online College');
    assert.strictEqual((await call('POST', '/api/saved', { token, body: { schoolId: 999 } })).status, 404);
    assert.strictEqual((await call('POST', '/api/saved', { token, body: { schoolId: 'x' } })).status, 400);
    assert.strictEqual((await call('DELETE', '/api/saved/1', { token })).status, 204);
    assert.strictEqual((await call('GET', '/api/saved', { token })).body.length, 0);
  }));

test('people never see each other\'s shortlists', () =>
  withServer(async (call) => {
    const alice = await signUp(call, 'alice@example.com');
    const bob = await signUp(call, 'bob@example.com');
    await call('POST', '/api/saved', { token: alice, body: { schoolId: 2 } });
    assert.strictEqual((await call('GET', '/api/saved', { token: bob })).body.length, 0);
    await call('DELETE', '/api/saved/2', { token: bob }); // Bob tries to delete Alice's entry.
    assert.strictEqual((await call('GET', '/api/saved', { token: alice })).body.length, 1);
  }));

test('broken JSON and unknown API paths get clean answers', async () => {
  const server = await startTestServer(SCHOOLS);
  try {
    assert.strictEqual((await server.call('GET', '/api/nothing-here')).status, 404);
    const res = await fetch(server.base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ this is not json',
    });
    assert.strictEqual(res.status, 400);
  } finally {
    server.close();
  }
});

test('too many login attempts get blocked', async () => {
  const server = await startTestServer(SCHOOLS, { authLimit: 3 });
  try {
    const attempt = () => server.call('POST', '/api/auth/login', { body: { email: 'x@example.com', password: 'wrongwrong' } });
    for (let i = 0; i < 3; i++) assert.strictEqual((await attempt()).status, 401);
    assert.strictEqual((await attempt()).status, 429);
  } finally {
    server.close();
  }
});

test('security headers are on', async () => {
  const server = await startTestServer(SCHOOLS);
  try {
    const res = await fetch(server.base + '/health');
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('content-security-policy'));
  } finally {
    server.close();
  }
});
