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

function stat(label, value, note) {
  // The note is the small gray text after the value, like "in-state tuition".
  const kids = value === null ? ['not reported'] : [value, ...(note ? [el('small', { class: 'basis' }, ` ${note}`)] : [])];
  return el('div', {}, el('dt', {}, label), el('dd', value === null ? { class: 'empty' } : {}, ...kids));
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
  // The server picks the lowest price a school reports and says which kind it is (net price, in-state tuition...).
  const rows = [
    stat('Yearly price', money(s.price ?? null), s.priceBasis),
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
  if (data.get('onlineOnly')) params.set('onlineOnly', 'true');
  if (data.get('sort') !== 'best') params.set('sort', data.get('sort'));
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
    const order = form.sort.selectedOptions[0].textContent.split(' (')[0].toLowerCase(); // Drops the "(uses the slider)" part.
    $('status').textContent = schools.length ? `Showing the top ${schools.length}. Sorted by: ${order}.` : 'No schools match. Try loosening a filter.';
    $('results').replaceChildren(...schools.map((s, i) => resultCard(s, i + 1)));
  } catch (err) {
    if (mine === searchCounter) $('status').textContent = err.message;
  }
}

// Which schools are on my shortlist, so the stars on the search cards can show it.
const savedIds = new Set();

function starIcon() {
  // Built with createElementNS so I never need innerHTML. The CSS fills it in when it's saved.
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M12 2.5l2.95 5.98 6.6.96-4.78 4.65 1.13 6.57L12 17.56l-5.9 3.1 1.13-6.57L2.45 9.44l6.6-.96L12 2.5z');
  svg.append(path);
  return svg;
}

function setStar(button, saved) {
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', `${saved ? 'Remove from' : 'Save to'} shortlist: ${button.dataset.name}`);
  button.title = saved ? 'On your shortlist. Click to remove.' : 'Save to shortlist';
}

function syncStars() {
  for (const button of document.querySelectorAll('.star')) setStar(button, savedIds.has(Number(button.dataset.schoolId)));
}

async function refreshSavedIds() {
  savedIds.clear();
  if (session) {
    try { for (const item of await api('/api/saved')) savedIds.add(item.schoolId); } catch {}
  }
  syncStars();
}

function resultCard(s, rank) {
  const star = el('button', { class: 'star', type: 'button', 'aria-pressed': 'false' }, starIcon());
  star.dataset.schoolId = String(s.id);
  star.dataset.name = s.name;
  setStar(star, savedIds.has(s.id));
  star.addEventListener('click', async () => {
    if (!session) return openAuth('login');
    star.disabled = true;
    try {
      if (savedIds.has(s.id)) {
        await api(`/api/saved/${s.id}`, { method: 'DELETE' });
        savedIds.delete(s.id);
      } else {
        await api('/api/saved', { method: 'POST', body: { schoolId: s.id } });
        savedIds.add(s.id);
      }
      syncStars();
    } catch (err) { $('status').textContent = err.message; }
    finally { star.disabled = false; }
  });
  return el('li', { class: 'card' },
    el('div', { class: 'headrow' }, star, schoolHeading(s, rank)),
    el('div', { class: 'score', title: `Cost ${s.costScore ?? '?'}/100 · Reputation ${s.reputationScore ?? '?'}/100` }, el('b', {}, String(s.score)), el('small', {}, 'of 100')),
    schoolStats(s));
}

/* ---------- Shortlist ---------- */

async function loadSaved() {
  if (!session) {
    $('saved-status').textContent = 'Log in to keep a shortlist.';
    $('saved-list').replaceChildren();
    resetCompare(0);
    return;
  }
  $('saved-status').textContent = 'Loading...';
  try {
    const items = await api('/api/saved');
    $('saved-status').textContent = items.length ? '' : 'Nothing saved yet. Find a school you like and press "Save to shortlist."';
    $('saved-list').replaceChildren(...items.map(savedCard));
    savedIds.clear();
    for (const item of items) savedIds.add(item.schoolId);
    resetCompare(items.length);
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
    try {
      await api(`/api/saved/${item.schoolId}`, { method: 'DELETE' });
      card.remove();
      picked.delete(item.schoolId);
      savedIds.delete(item.schoolId);
      savedCount -= 1;
      closeCompare(); // The table might include the school that just left.
      updateCompareBar();
    } catch (err) { state.textContent = err.message; }
  });
  const tick = el('input', { type: 'checkbox', 'aria-label': `Compare ${item.school.name}` });
  tick.dataset.schoolId = String(item.schoolId);
  tick.addEventListener('change', () => {
    if (tick.checked) picked.add(item.schoolId); else picked.delete(item.schoolId);
    updateCompareBar();
  });
  const pick = el('label', { class: 'pick' }, tick, 'Compare');
  const card = el('li', { class: 'card' }, schoolHeading(item.school), el('div'), schoolStats(item.school), el('div', { class: 'actions' }, note, pick, remove, state));
  return card;
}

/* ---------- Compare ---------- */

// Tick 2 or 3 saved schools and see them side by side. The numbers come from /api/schools/compare.
const picked = new Set(); // The ids of the schools that are ticked, in the order they were ticked.
let savedCount = 0;

function resetCompare(total) {
  picked.clear();
  savedCount = total;
  closeCompare();
  updateCompareBar();
}

function closeCompare() { $('compare-result').hidden = true; }

function updateCompareBar() {
  // There's nothing to compare until at least two schools are saved.
  $('compare-bar').hidden = savedCount < 2;
  const n = picked.size;
  $('compare-hint').textContent = n === 0 ? 'Tick 2 or 3 schools below to compare them side by side.'
    : n === 1 ? 'Tick one or two more.'
    : n === 3 ? '3 picked, which is the most you can compare at once.'
    : `${n} picked. You can add one more.`;
  $('compare-go').disabled = n < 2 || n > 3;
  // At three, the other boxes lock so you can't tick a fourth. Untick one to swap.
  for (const box of $('saved-list').querySelectorAll('.pick input')) {
    box.disabled = n >= 3 && !box.checked;
  }
}

// "best" is the lowest number for price and the highest for everything else.
const COMPARE_ROWS = [
  { label: 'Yearly price', get: (s) => s.price, show: money, best: 'low', note: (s) => s.priceBasis },
  { label: 'Graduate', get: (s) => s.graduationRate, show: percent, best: 'high' },
  { label: 'Return for year 2', get: (s) => s.retentionRate, show: percent, best: 'high' },
  { label: 'Earnings after 10 yrs', get: (s) => s.medianEarnings, show: money, best: 'high' },
];

function compareTable(schools) {
  const head = el('tr', {}, el('td', {}), ...schools.map((s) => el('th', { scope: 'col' }, s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.name) : s.name)));
  const body = [];

  // Plain facts first. These aren't "better" or "worse", so nothing gets marked.
  body.push(el('tr', {}, el('th', { scope: 'row' }, 'Where'), ...schools.map((s) => el('td', {}, [s.city, s.state].filter(Boolean).join(', ') || 'not reported'))));
  body.push(el('tr', {}, el('th', { scope: 'row' }, 'Type'), ...schools.map((s) => el('td', {}, s.isPublic ? 'Public' : 'Private'))));
  body.push(el('tr', {}, el('th', { scope: 'row' }, 'Format'), ...schools.map((s) => el('td', {}, s.onlineOnly ? '100% online' : 'Online option + campus'))));

  for (const row of COMPARE_ROWS) {
    const values = schools.map((s) => { const v = row.get(s); return typeof v === 'number' ? v : null; });
    const real = values.filter((v) => v !== null);
    const top = real.length ? (row.best === 'low' ? Math.min(...real) : Math.max(...real)) : null;
    const allSame = real.length > 0 && real.every((v) => v === real[0]);
    body.push(el('tr', {}, el('th', { scope: 'row' }, row.label), ...values.map((v, i) => {
      if (v === null) return el('td', { class: 'empty' }, 'not reported');
      const isBest = v === top && !allSame && real.length > 1;
      const note = row.note ? row.note(schools[i]) : null; // For the price row: "net price", "in-state tuition"...
      const kids = [row.show(v), ...(note ? [el('small', { class: 'basis' }, ` ${note}`)] : []), ...(isBest ? [el('small', {}, 'best')] : [])];
      return el('td', isBest ? { class: 'best' } : {}, ...kids);
    })));
  }

  // The ABET row only shows up if at least one of the schools is verified.
  // The rest say "not checked", because I haven't looked, which isn't the same as "not accredited".
  if (schools.some((s) => s.abetAccredited)) {
    body.push(el('tr', {}, el('th', { scope: 'row' }, 'ABET'), ...schools.map((s) => el('td', {}, s.abetAccredited ? 'accredited' : 'not checked'))));
  }
  return el('table', {}, el('thead', {}, head), el('tbody', {}, ...body));
}

$('compare-go').addEventListener('click', async () => {
  const ids = [...picked];
  $('compare-go').disabled = true;
  try {
    const schools = await api(`/api/schools/compare?ids=${ids.join(',')}`);
    $('compare-table').replaceChildren(compareTable(schools));
    $('compare-result').hidden = false;
    $('compare-title').tabIndex = -1;
    $('compare-title').focus(); // Moves a keyboard or screen reader user to the table.
    $('compare-title').scrollIntoView({ block: 'start' });
  } catch (err) { $('compare-hint').textContent = err.message; }
  finally { updateCompareBar(); }
});
$('compare-close').addEventListener('click', closeCompare);

/* ---------- Tabs ---------- */

function showTab(name) {
  const saved = name === 'saved';
  $('view-search').hidden = saved;
  $('view-saved').hidden = !saved;
  $('tab-search').setAttribute('aria-selected', String(!saved));
  $('tab-saved').setAttribute('aria-selected', String(saved));
  if (saved) loadSaved(); else syncStars(); // The stars may be out of date if I just removed something.
}
$('tab-search').addEventListener('click', () => showTab('search'));
$('tab-saved').addEventListener('click', () => showTab('saved'));

/* ---------- Account ---------- */

function renderAccount() {
  const box = $('account');
  if (session) {
    const out = el('button', { type: 'button' }, 'Log out');
    out.addEventListener('click', () => { saveSession(null); renderAccount(); refreshSavedIds(); showTab('search'); });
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
    refreshSavedIds();
    if (!$('view-saved').hidden) loadSaved();
  } catch (err) { $('auth-error').textContent = err.message; }
  finally { $('auth-submit').disabled = false; }
});

/* ---------- Start ---------- */

for (const abbr of STATES) form.state.append(el('option', { value: abbr }, abbr));
form.addEventListener('input', scheduleSearch);
form.addEventListener('submit', (e) => e.preventDefault());
renderAccount();
refreshSavedIds();
scheduleSearch();
