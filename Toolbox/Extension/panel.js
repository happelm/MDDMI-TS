const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const send = async (cmd, arg) => {
  const r = await chrome.runtime.sendMessage({ cmd, arg });
  if (r && !r.ok) { $('status').textContent = r.error; $('status').className = 'error'; }
  return r || { ok: false };
};
const clock = (t) => {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};
const TITLES = { high: 'Important', normal: 'Normal', quiet: 'List only', done: 'Dismissed or fixed' };
const MAX = 100;   // rows per section, the CSV export has all
let shown = {};

function row(f) {
  const li = el('li'), box = el('div'), title = el('div', 't'), time = el('time', '', clock(f.time));
  time.title = new Date(f.time).toLocaleString();
  if (/^https:\/\/(intune|entra)\.microsoft\.com\//.test(f.link || '')) { const a = el('a', '', f.title); a.href = f.link; a.target = '_blank'; a.rel = 'noopener'; title.append(a); } else title.textContent = f.title;
  box.append(title, el('div', 'd', f.text + (f.state === 'resolved' ? ` Fixed ${clock(f.resolvedAt)}.` : '')));
  li.append(time, box);
  if (f.state === 'open') { const b = el('button', '', '\u00d7'); b.title = 'Dismiss'; b.setAttribute('aria-label', 'Dismiss: ' + f.title); b.addEventListener('click', () => send('dismiss', [f.id])); li.append(b); }
  return li;
}

async function draw() {
  const [{ data: s = {} }, { findings = [], status = {} }, { token }] = await Promise.all([send('info'), chrome.storage.local.get(['findings', 'status']), chrome.storage.session.get('token')]);
  const ready = !!(s.tenantId && s.clientId), signedOut = ready && !s.demo && (!token || !!status.signIn);
  $('name').textContent = document.title = chrome.runtime.getManifest().short_name || chrome.runtime.getManifest().name;
  $('status').className = status.error || status.signIn ? 'error' : 'muted';
  $('status').textContent = s.demo ? 'Demo data, no connection to a tenant'
    : !ready ? 'Not connected'
    : s.paused ? 'Paused, nothing is checked'
    : status.signIn ? 'Signed out. ' + status.signIn
    : status.error ? 'The last check had errors. ' + status.error
    : status.lastOk ? `Last check ${clock(status.lastOk)}${token && token.account ? ', ' + token.account : ''}` : 'Not checked yet';
  $('start').hidden = !s.demo && ready && (!signedOut || s.paused);
  $('startText').textContent = s.demo ? 'Users, devices and findings are made up. The rules are the real ones.' : ready ? 'Sign in to start the checks.' : 'Connect the monitor to your tenant, or look at it with demo data first.';
  $('signin').hidden = s.demo || !ready; $('setup').hidden = ready && !s.demo; $('demo').hidden = s.demo || ready; $('endDemo').hidden = !s.demo;
  $('check').disabled = !!s.paused || !(ready || s.demo);
  $('pause').hidden = !ready && !s.demo;
  $('pause').textContent = s.paused ? 'Resume' : 'Pause';

  const words = $('filter').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = findings.filter((f) => f.state !== 'known');
  const hits = visible.filter((f) => words.every((w) => `${f.title} ${f.text}`.toLowerCase().includes(w)));
  $('filter').hidden = !visible.length;
  shown = { done: hits.filter((f) => f.state !== 'open') };
  for (const level of ['high', 'normal', 'quiet']) shown[level] = hits.filter((f) => f.state === 'open' && f.level === level);
  for (const [id, items] of Object.entries(shown)) {
    $(id).hidden = !items.length;
    $(id).querySelector('h2, summary').textContent = `${TITLES[id]} (${items.length})`;
    $(id).querySelector('ul').replaceChildren(...items.slice(0, MAX).map(row));
  }
  $('none').hidden = shown.high.length + shown.normal.length > 0 || (!ready && !s.demo);
  $('none').textContent = words.length ? 'No open finding matches the filter.' : 'No open findings.';
}
for (const id of ['high', 'normal']) $(id).querySelector('button').addEventListener('click', () => send('dismiss', shown[id].map((f) => f.id)));
$('filter').addEventListener('input', draw);
$('signin').addEventListener('click', () => send('signIn'));
$('demo').addEventListener('click', () => send('demo', true));
$('endDemo').addEventListener('click', () => send('demo', false));
$('check').addEventListener('click', async () => { $('check').disabled = true; $('status').className = 'muted'; $('status').textContent = 'Checking…'; if ((await send('poll')).ok) await draw(); $('check').disabled = false; });
$('pause').addEventListener('click', async () => send('pause', !(await send('info')).data.paused));
for (const id of ['settings', 'setup']) $(id).addEventListener('click', () => chrome.runtime.openOptionsPage());
chrome.storage.onChanged.addListener(draw);
draw();
