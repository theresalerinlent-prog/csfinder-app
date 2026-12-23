// The whole frontend lives in this one file. No framework, just plain JavaScript.
// Rule I'm following everywhere: anything that came from the server goes in with textContent,
// never innerHTML. That way a weird school name or a sneaky note can't run as code.

const $ = (id) => document.getElementById(id);
const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

// Keeping the login token in localStorage means you stay signed in after a refresh.
// It's a fine tradeoff for a project like this, though a bigger app would use cookies.
let session = readSession();
function readSession() {
  try { return JSON.parse(localStorage.getItem('csfinder-session')) || null; } catch { return null; }
}
function saveSession(value) {
  session = value;
  try { value ? localStorage.setItem('csfinder-session', JSON.stringify(value)) : localStorage.removeItem('csfinder-session'); } catch {}
}

// One helper for every request, so the login header and error handling live in one place.
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401 && session) { saveSession(null); renderAccount(); } // The token expired. Back to logged out.
  if (!res.ok) throw new Error((data && data.error) || 'Something went wrong. Please try again.');
  return data;
}

// Small helper for building elements safely.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

const money = (n) => (typeof n === 'number' ? `$${n.toLocaleString('en-US')}` : null);
const percent = (n) => (typeof n === 'number' ? `${Math.round(n * 100)}%` : null);

function stat(label, value) {
  return el('div', {}, el('dt', {}, label), el('dd', value === null ? { class: 'empty' } : {}, value === null ? 'not reported' : value));
}

function schoolHeading(s, rank) {
  const title = s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.name) : document.createTextNode(s.name);
  const kind = s.isPublic ? 'Public' : 'Private';
  const where = [s.city, s.state].filter(Boolean).join(', ');
  return el('div', {},
    el('h2', {}, rank ? `${rank}. ` : '', title),
    el('div', { class: 'meta' }, [where, kind, s.onlineOnly ? '100% online' : 'Online option + campus'].filter(Boolean).join(' · ')));
}

function schoolStats(s) {
  const price = typeof s.price === 'number' ? s.price : [s.avgNetPrice, s.tuitionInState].find((p) => typeof p === 'number');
  const rows = [
    stat('Yearly price', money(price ?? null)),
    stat('Graduate', percent(s.graduationRate)),
    stat('Return for year 2', percent(s.retentionRate)),
    stat('Earnings after 10 yrs', money(s.medianEarnings)),
  ];
  // Only show ABET when I've checked it by hand and it's accredited. "Unchecked" isn't the same as
  // "not accredited", so an unchecked school just doesn't get the line.
  if (s.abetAccredited) rows.push(stat('ABET', 'accredited'));
  return el('dl', { class: 'stats' }, ...rows);
}

/* ---------- Search ---------- */

const form = $('filters');
const priorityText = $('priority-text');

function currentQuery() {
  const data = new FormData(form);
  const priority = Number(data.get('priority'));
  const params = new URLSearchParams({ online: 'true', costWeight: String(100 - priority), reputationWeight: String(priority), limit: '50' });
  for (const key of ['q', 'state', 'maxPrice']) if (data.get(key)) params.set(key, data.get(key));
  return params;
}

let searchTimer;
let searchCounter = 0;
function scheduleSearch() {
  const p = Number(form.priority.value);
  priorityText.textContent = p === 50 ? 'Balanced: 50% cost, 50% reputation' : `${100 - p}% cost, ${p}% reputation`;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 250); // Waits for a pause in typing so we're not hammering the server.
}

async function runSearch() {
  const mine = ++searchCounter; // If a newer search starts, this one's answer gets thrown away.
  $('status').textContent = 'Searching...';
  try {
    const schools = await api(`/api/schools?${currentQuery()}`);
    if (mine !== searchCounter) return;
    $('status').textContent = schools.length ? `Showing the top ${schools.length}, best match first.` : 'No schools match. Try loosening a filter.';
    $('results').replaceChildren(...schools.map((s, i) => resultCard(s, i + 1)));
  } catch (err) {
    if (mine === searchCounter) $('status').textContent = err.message;
  }
}

function resultCard(s, rank) {
  const save = el('button', { class: 'primary', type: 'button' }, 'Save to shortlist');
  save.addEventListener('click', async () => {
    if (!session) return openAuth('login');
    save.disabled = true;
    try {
      await api('/api/saved', { method: 'POST', body: { schoolId: s.id } });
      save.textContent = 'Saved';
    } catch (err) { save.textContent = err.message; save.disabled = false; }
  });
  return el('li', { class: 'card' },
    schoolHeading(s, rank),
    el('div', { class: 'score', title: `Cost ${s.costScore ?? '?'}/100 · Reputation ${s.reputationScore ?? '?'}/100` }, el('b', {}, String(s.score)), el('small', {}, 'of 100')),
    schoolStats(s),
    el('div', { class: 'actions' }, save));
}

/* ---------- Shortlist ---------- */

async function loadSaved() {
  if (!session) {
    $('saved-status').textContent = 'Log in to keep a shortlist.';
    $('saved-list').replaceChildren();
    return;
  }
  $('saved-status').textContent = 'Loading...';
  try {
    const items = await api('/api/saved');
    $('saved-status').textContent = items.length ? '' : 'Nothing saved yet. Find a school you like and press "Save to shortlist."';
    $('saved-list').replaceChildren(...items.map(savedCard));
  } catch (err) { $('saved-status').textContent = err.message; }
}

function savedCard(item) {
  const note = el('textarea', { maxlength: '500', 'aria-label': `Notes about ${item.school.name}`, placeholder: 'Notes: transfer credits, deadlines, questions to ask...' });
  note.value = item.note || '';
  const state = el('small', { class: 'meta', role: 'status' });
  // The note saves itself when you click away, so there's no extra button to forget about.
  note.addEventListener('change', async () => {
    try { await api('/api/saved', { method: 'POST', body: { schoolId: item.schoolId, note: note.value } }); state.textContent = 'Note saved.'; }
    catch (err) { state.textContent = err.message; }
  });
  const remove = el('button', { type: 'button' }, 'Remove');
  remove.addEventListener('click', async () => {
    try { await api(`/api/saved/${item.schoolId}`, { method: 'DELETE' }); card.remove(); }
    catch (err) { state.textContent = err.message; }
  });
  const card = el('li', { class: 'card' }, schoolHeading(item.school), el('div'), schoolStats(item.school), el('div', { class: 'actions' }, note, remove, state));
  return card;
}

/* ---------- Tabs ---------- */

function showTab(name) {
  const saved = name === 'saved';
  $('view-search').hidden = saved;
  $('view-saved').hidden = !saved;
  $('tab-search').setAttribute('aria-selected', String(!saved));
  $('tab-saved').setAttribute('aria-selected', String(saved));
  if (saved) loadSaved();
}
$('tab-search').addEventListener('click', () => showTab('search'));
$('tab-saved').addEventListener('click', () => showTab('saved'));

/* ---------- Account ---------- */

function renderAccount() {
  const box = $('account');
  if (session) {
    const out = el('button', { type: 'button' }, 'Log out');
    out.addEventListener('click', () => { saveSession(null); renderAccount(); showTab('search'); });
    box.replaceChildren(el('span', {}, session.email), out);
  } else {
    const login = el('button', { type: 'button' }, 'Log in');
    const signup = el('button', { type: 'button', class: 'primary' }, 'Sign up');
    login.addEventListener('click', () => openAuth('login'));
    signup.addEventListener('click', () => openAuth('register'));
    box.replaceChildren(login, signup);
  }
}

const dialog = $('auth-dialog');
let mode = 'login';
function openAuth(next) {
  mode = next;
  const login = mode === 'login';
  $('auth-title').textContent = login ? 'Log in' : 'Create an account';
  $('auth-submit').textContent = login ? 'Log in' : 'Sign up';
  $('auth-switch-text').textContent = login ? 'New here?' : 'Already have an account?';
  $('auth-switch').textContent = login ? 'Create an account' : 'Log in';
  $('auth-form').password.autocomplete = login ? 'current-password' : 'new-password';
  $('auth-error').textContent = '';
  if (!dialog.open) dialog.showModal();
}
$('auth-switch').addEventListener('click', () => openAuth(mode === 'login' ? 'register' : 'login'));
$('auth-cancel').addEventListener('click', () => dialog.close());
$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  $('auth-submit').disabled = true;
  try {
    const result = await api(`/api/auth/${mode}`, { method: 'POST', body: { email: data.get('email'), password: data.get('password') } });
    saveSession({ token: result.token, email: result.email });
    e.target.reset();
    dialog.close();
    renderAccount();
    if (!$('view-saved').hidden) loadSaved();
  } catch (err) { $('auth-error').textContent = err.message; }
  finally { $('auth-submit').disabled = false; }
});

/* ---------- Start ---------- */

for (const abbr of STATES) form.state.append(el('option', { value: abbr }, abbr));
form.addEventListener('input', scheduleSearch);
form.addEventListener('submit', (e) => e.preventDefault());
renderAccount();
scheduleSearch();
