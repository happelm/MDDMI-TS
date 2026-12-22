const $ = (id) => document.getElementById(id);
const send = async (cmd, arg) => {
  const r = await chrome.runtime.sendMessage({ cmd, arg });
  if (r && !r.ok) { $('status').textContent = r.error; $('status').className = 'error'; }
  return r;
};
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const clock = (t) => {
  if (!t) return '';
  const d = new Date(t), time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + time;
};

async function draw() {
  $('name').textContent = chrome.runtime.getManifest().name;
  const { findings = [], status = {} } = await chrome.storage.local.get(['findings', 'status']);
  const r = await chrome.runtime.sendMessage({ cmd: 'info' });
  const settings = r.data || {};
  const { token } = await chrome.storage.session.get('token');
  const presenting = (settings.presentUntil || 0) > Date.now();
  const ready = settings.tenantId && settings.clientId;
  const s = $('status');
  s.className = status.error || status.signIn ? 'error' : 'muted';
  s.textContent = !ready ? 'Not set up. Enter tenant ID and client ID in the settings.'
    : settings.paused ? 'Paused. Nothing is checked.'
    : status.signIn ? 'Signed out: ' + status.signIn
    : status.error ? 'Last check had errors. ' + status.error
    : status.lastOk ? `Last check ${clock(status.lastOk)}${token && token.account ? ', signed in as ' + token.account : ''}.` : 'Not signed in yet.';
  if (ready && presenting) s.textContent += ` Presentation mode until ${clock(settings.presentUntil)}: no notifications, no bar.`;
  $('present').textContent = presenting ? 'End presentation mode' : 'Presentation mode';
  $('signin').hidden = !ready || (!!token && !status.signIn);
  $('check').disabled = !ready || !!settings.paused;
  $('pause').textContent = settings.paused ? 'Resume' : 'Pause';
  const level = { high: 0, normal: 1, quiet: 2 }, order = { open: 0, dismissed: 1, resolved: 1 };
  const items = findings.filter((f) => f.state !== 'known').sort((a, b) => order[a.state] - order[b.state] || (a.state === 'open' ? level[a.level] - level[b.level] : 0)).slice(0, 100);
  $('list').replaceChildren(...(items.length ? items.map((f) => {
    const li = el('li', f.level + (f.state === 'open' ? '' : ' done'));
    const d = el('div');
    d.append(el('div', 't', f.title), el('div', 'muted', `${clock(f.time)}${f.level === 'quiet' ? ' · List only' : ''} · ${f.text}${f.state === 'resolved' ? ' Fixed ' + clock(f.resolvedAt) + '.' : ''}`));
    li.append(d);
    if (/^https:\/\/(intune|entra)\.microsoft\.com\//.test(f.link || '')) { const a = el('a', '', 'Open'); a.href = f.link; a.target = '_blank'; li.append(a); }
    if (f.state === 'open') { const b = el('button', '', 'Dismiss'); b.addEventListener('click', () => send('dismiss', f.id)); li.append(b); }
    return li;
  }) : [el('li', 'muted', 'No findings.')]));
}
$('signin').addEventListener('click', () => send('signIn'));
$('check').addEventListener('click', async () => { $('check').disabled = true; $('status').textContent = 'Checking…'; const r = await send('poll'); if (r && r.ok) draw(); $('check').disabled = false; });
$('pause').addEventListener('click', async () => { const r = await send('info'); send('pause', !r.data.paused); });
$('present').addEventListener('click', async () => { const r = await send('info'); send('present', !((r.data.presentUntil || 0) > Date.now())); });
$('clear').addEventListener('click', () => send('dismiss', '*'));
$('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
chrome.storage.onChanged.addListener(draw);
draw();
