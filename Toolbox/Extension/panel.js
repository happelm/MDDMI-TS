import { TABS, tabOf, checkOf, changeText, asText, syncScript, errorCode, deviceId, deviceLink, shortUser } from './engine.js';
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
const TITLES = { fresh: 'New in the last 24 hours', older: 'Open for longer', quiet: 'List only', done: 'Dismissed or fixed' };
const MAX = 100;   // rows per section, the CSV export has all
const DAY = 864e5, RANK = { high: 0, normal: 1 };
const unfolded = new Set();   // findings whose device list is open; the list is drawn again after every check
let rules = { rules: [] }, lastChange = null;   // for the menu
let shown = {}, person = '', tab = '', known = null;

// Line icons, 20 x 20
const ICONS = {
  devices: 'M3 4h14v9H3zM7 16.5h6M10 13v3.5', policies: 'M5 2.5h7l3.5 3.5v11.5H5zM12 2.5V6h3.5M7.5 10h5M7.5 13.5h5', apps: 'M3 3h5.5v5.5H3zM11.5 3H17v5.5h-5.5zM3 11.5h5.5V17H3zM11.5 11.5H17V17h-5.5z',
  security: 'M10 2.5l6.5 2.5v4.5c0 4-2.7 6.7-6.5 8-3.8-1.3-6.5-4-6.5-8V5z', scripts: 'M3 4h14v12H3zM6 8l2.5 2L6 12M10.5 12.5H14', tenant: 'M10 2.5l6.5 2.5v4.5c0 4-2.7 6.7-6.5 8-3.8-1.3-6.5-4-6.5-8V5z', group: 'M7.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 16.5c0-3 2.3-4.5 5.5-4.5s5.5 1.5 5.5 4.5M13.5 4a2.8 2.8 0 0 1 0 5.3M15 12.3c1.9.6 3 2 3 4.2',
  assignment: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', connector: 'M7 3v4M13 3v4M5 7h10v3a5 5 0 0 1-10 0zM10 15v3', request: 'M5 3h10M5 17h10M6 3c0 4 8 5.5 8 14M14 3c0 4-8 5.5-8 14',
  more: 'M4.5 10h1M9.5 10h1M14.5 10h1', check: 'M4 10.5l4 4 8-9', close: 'M5 5l10 10M15 5L5 15', refresh: 'M16.5 10a6.5 6.5 0 1 1-2-4.7M16.5 3v3.5H13', pause: 'M7 4v12M13 4v12', play: 'M6 4l10 6-10 6z',
  settings: 'M3 6h7M14 6h3M12 4v4M3 14h3M10 14h7M8 12v4'
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 20 20'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
};
const kindOf = (f) => (ICONS[f.area] ? f.area : { device: 'devices', group: 'group', assignment: 'assignment', connector: 'connector', request: 'request' }[f.source] || 'policies');

// Up to three names, the rest after a click
function deviceList(f) {
  const box = el('details', 'devs'), names = f.devices.slice(0, 3).map((d) => d.name).join(', '), more = Math.max(f.count || 0, f.devices.length) - 3;
  box.append(el('summary', '', names + (more > 0 ? ` and ${more} more` : '')), el('ul'));
  box.lastChild.append(...f.devices.map((d, n) => {
    const li = el('li'); li.dataset.n = n;
    if (isOwnLink(d.link)) { const a = el('a', '', d.name); a.href = d.link; a.target = '_blank'; a.rel = 'noopener'; li.append(a); } else li.append(d.name);
    const info = [d.user, d.detail !== f.text && d.detail].filter(Boolean).join(', ');
    if (info) li.append(el('span', '', ' ' + info));
    return li;
  }));
  if ((f.count || 0) > f.devices.length) box.lastChild.append(el('li', 'muted', `${f.count - f.devices.length} more in the admin center`));
  box.open = unfolded.has(f.id);
  box.addEventListener('toggle', () => (box.open ? unfolded.add(f.id) : unfolded.delete(f.id)));
  return box;
}
const isOwnLink = (u) => /^https:\/\/(intune|entra)\.microsoft\.com\//.test(u || '');

/* ---------- right-click menu: copy, open, dismiss. Nothing here changes the tenant. ---------- */
const copy = (text, what) => async () => { try { await navigator.clipboard.writeText(text); say(what + ' copied'); } catch { say('The browser did not allow copying'); } };
let sayTimer;
function say(text, action) {
  $('toast').replaceChildren(el('span', '', text));
  if (action) { const b = el('button', '', action[0]); b.addEventListener('click', () => { $('toast').hidden = true; action[1](); }); $('toast').append(b); }
  $('toast').hidden = false; clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 10000 : 2500);
}
const dismiss = async (ids) => { if ((await send('dismiss', ids)).ok) say(ids.length === 1 ? 'Finding dismissed' : `${ids.length} findings dismissed`, ['Undo', () => send('restore', ids)]); };
const undo = async () => { if ((await send('undo')).ok) say('Change taken back'); };
function deviceActions(d) {
  const out = [];
  if (isOwnLink(d.link)) out.push(['Open device in Intune', () => send('open', d.link)]);
  if (d.user) out.push(['Copy user', copy(d.user, 'User')]);
  out.push(['Show all findings for this device', () => find(d.name)]);
  if (deviceId(d)) out.push(['Copy PowerShell to sync this device', copy(syncScript([d]), 'Script')]);
  return out;
}
function actionsFor(f) {
  const out = [], code = errorCode(f), script = syncScript(f.devices || []), conflict = /^failure:conflicts:(.+)$/.exec(f.id);
  if (isOwnLink(f.link)) out.push([`Open in ${f.link.startsWith('https://entra.') ? 'Entra' : 'Intune'}`, () => send('open', f.link)]);
  if (conflict) out.push(['Compare the policies', () => chrome.windows.create({ url: 'compare.html?policy=' + encodeURIComponent(conflict[1]), type: 'popup', width: 900, height: 560 })]);
  out.push(['Copy finding as text', copy(asText(f), 'Finding')]);
  if (code) out.push([`Search ${code} on Microsoft Learn`, () => chrome.tabs.create({ url: 'https://learn.microsoft.com/search/?terms=' + encodeURIComponent(code) })]);
  if (script) out.push(['Copy PowerShell to sync the devices', copy(script, 'Script')]);
  if (f.state === 'open') out.push(['Dismiss', () => dismiss([f.id])]);
  if (f.state === 'dismissed') out.push(['Show again', () => send('restore', [f.id])]);
  const check = checkOf(f, rules);
  if (check) out.push(['Change this check…', () => { openMenu(levelActions(check), at.x, at.y, menuFrom); }]);
  return out;
}
// Second menu: the level of the check behind the finding. This changes only the rules in this browser.
function levelActions({ key, rule, name }) {
  const set = (level, text) => async () => { if ((await send('level', { rule: rule.id, key, level })).ok) say(text, ['Undo', undo]); };
  return [...[['high', 'Important'], ['normal', 'Normal'], ['quiet', 'List only']].map(([level, label]) => (rule.level === level ? [`${label} (now)`, () => {}] : [label, set(level, 'This check is now: ' + label)])),
    ['Turn this check off', set('off', 'Check turned off')],
    ['Open the settings of this check', () => chrome.tabs.create({ url: chrome.runtime.getURL('options.html#' + name) })],
    ...(lastChange ? [['Undo last change (' + lastChange.text + ')', undo]] : [])];
}
let menuFrom = null, at = { x: 0, y: 0 };
function closeMenu(back) { if ($('menu').hidden) return; $('menu').hidden = true; if (back && menuFrom && menuFrom.isConnected) menuFrom.focus(); }
function openMenu(actions, x, y, from) {
  const menu = $('menu');
  menuFrom = from; at = { x, y };
  menu.replaceChildren(...actions.map(([label, run]) => { const b = el('button', '', label); b.setAttribute('role', 'menuitem'); b.addEventListener('click', () => { closeMenu(true); run(); }); return b; }));
  menu.hidden = false;
  menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.firstChild.focus();
}
$('menu').addEventListener('keydown', (e) => {
  const all = [...$('menu').children], i = all.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length].focus(); }
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); }
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#menu')) closeMenu(); });
window.addEventListener('scroll', () => closeMenu(), { passive: true });
window.addEventListener('blur', () => closeMenu());

function find(text) { tab = ''; person = ''; $('filter').value = text; draw(); }
// Text that was right-clicked in the admin center
async function findSelected() {
  const { find: text } = await chrome.storage.session.get('find');
  if (text) { await chrome.storage.session.remove('find'); find(text); }
}

function row(f) {
  const li = el('li', [f.level === 'high' && f.state === 'open' && 'high', known && !known.has(f.id) && 'new'].filter(Boolean).join(' ')), kind = el('div', 'kind'), box = el('div'), title = el('div', 't'), side = el('div', 'side'), time = el('time', '', clock(f.time));
  kind.append(icon(kindOf(f)));
  time.title = new Date(f.time).toLocaleString();
  if (isOwnLink(f.link)) { const a = el('a', '', f.title); a.href = f.link; a.target = '_blank'; a.rel = 'noopener'; title.append(a); } else title.textContent = f.title;
  box.append(title, el('div', 'd', f.text + (f.was ? ` Before: ${f.was}.` : '') + (f.state === 'resolved' ? ` Fixed ${clock(f.resolvedAt)}.` : '')));
  if (f.changes && f.changes.length) {
    const ul = el('ul', 'chg');
    ul.title = 'From the Intune audit log. Only the order in time, not proof of the cause.';
    ul.append(...f.changes.map((c) => { const c1 = el('li', '', changeText(c, f.time)); c1.title = new Date(c.time).toLocaleString(); return c1; }));
    box.append(ul);
  }
  if (f.devices && f.devices.length) box.append(deviceList(f));
  side.append(time);
  if (f.state === 'open') { const b = el('button'); b.append(icon('close')); b.title = 'Dismiss'; b.setAttribute('aria-label', 'Dismiss: ' + f.title); b.addEventListener('click', () => dismiss([f.id])); side.append(b); }
  const more = el('button', 'more'); more.append(icon('more')); more.title = 'Actions'; more.setAttribute('aria-label', 'Actions: ' + f.title); more.setAttribute('aria-haspopup', 'menu');
  more.addEventListener('click', () => { const r = more.getBoundingClientRect(); openMenu(actionsFor(f), r.right, r.bottom, more); });
  side.append(more);
  li.addEventListener('contextmenu', (e) => {
    if (String(getSelection())) return;   // selected text: the menu of the browser
    e.preventDefault();
    const at = e.target.closest('.devs li[data-n]'), r = e.target.getBoundingClientRect(), key = !e.clientX && !e.clientY;
    openMenu(at ? deviceActions(f.devices[at.dataset.n]) : actionsFor(f), key ? r.left : e.clientX, key ? r.bottom : e.clientY, e.target.closest('a, button, summary') || more);
  });
  li.append(kind, box, side);
  return li;
}

// One button per user with open findings, most findings first
function drawPeople(open) {
  const count = new Map();
  for (const f of open) if (f.who) { const c = count.get(f.who) || { all: 0, high: 0 }; c.all++; if (f.level === 'high') c.high++; count.set(f.who, c); }
  if (!count.has(person)) person = '';
  $('people').hidden = count.size < 2;
  const top = [...count].sort((a, b) => (b[0] === person) - (a[0] === person) || b[1].high - a[1].high || b[1].all - a[1].all || a[0].localeCompare(b[0], undefined, { numeric: true })).slice(0, 12);
  $('people').replaceChildren(...top.map(([who, c]) => {
    const b = el('button', c.high ? 'hot' : '', who);
    b.append(el('b', '', String(c.all)));
    b.setAttribute('aria-pressed', String(who === person));
    b.addEventListener('click', () => { person = who === person ? '' : who; draw(); });
    return b;
  }));
}

// All areas stay visible, so an area without a number is a good sign and not a missing check
function drawTabs(open) {
  $('tabs').replaceChildren(...[['', 'All'], ...Object.entries(TABS)].map(([id, label]) => {
    const items = open.filter((f) => !id || tabOf(f) === id), b = el('button', items.some((f) => f.level === 'high') ? 'hot' : '', label);
    if (items.length) b.append(el('b', '', String(items.length)));
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(id === tab));
    b.addEventListener('click', () => { tab = id; draw(); });
    return b;
  }));
}

async function draw() {
  const [{ data: s = {} }, { findings = [], status = {}, memory = {} }, { token }] = await Promise.all([send('info'), chrome.storage.local.get(['findings', 'status', 'memory']), chrome.storage.session.get('token')]);
  const ready = !!(s.tenantId && s.clientId), signedOut = ready && !s.demo && (!token || !!status.signIn);
  rules = s.config || rules;
  lastChange = s.undo || null;
  $('name').textContent = document.title = chrome.runtime.getManifest().short_name || chrome.runtime.getManifest().name;
  $('status').className = s.demo ? 'demo' : status.error || status.signIn ? 'error' : ready && !s.paused && status.lastOk ? 'ok' : '';
  $('status').textContent = s.demo ? 'Demo data'
    : !ready ? 'Not connected'
    : s.paused ? 'Paused, nothing is checked'
    : status.signIn ? 'Signed out. ' + status.signIn
    : status.error ? 'The last check had errors. ' + status.error
    : status.lastOk ? `Last check ${clock(status.lastOk)}${(s.missing || []).length ? '. Some checks need another permission, see the settings' : ''}` : 'Not checked yet';
  $('status').title = token && token.account ? 'Signed in as ' + token.account : '';
  $('start').hidden = !s.demo && ready && (!signedOut || s.paused);
  $('startText').textContent = s.demo ? 'Users, devices and findings are made up. The rules are the real ones.' : ready ? 'Sign in to start the checks.' : 'Connect the monitor to your tenant, or look at it with demo data first.';
  $('signin').hidden = s.demo || !ready; $('setup').hidden = ready && !s.demo; $('demo').hidden = s.demo || ready; $('endDemo').hidden = !s.demo;
  $('check').disabled = !!s.paused || !(ready || s.demo);
  $('pause').hidden = !ready && !s.demo;
  $('pause').replaceChildren(icon(s.paused ? 'play' : 'pause'));
  $('pause').title = s.paused ? 'Resume' : 'Pause';
  $('pause').setAttribute('aria-label', $('pause').title);

  const words = $('filter').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = findings.filter((f) => f.state !== 'known');
  const open = visible.filter((f) => f.state === 'open' && f.level !== 'quiet');
  drawPeople(open);
  drawTabs(open);
  $('tabs').hidden = !ready && !s.demo;
  const hits = visible.filter((f) => (!person || f.who === person) && (!tab || tabOf(f) === tab) && words.every((w) => `${f.title} ${f.text} ${(f.devices || []).map((d) => `${d.name} ${d.user} ${d.detail}`).join(' ')}`.toLowerCase().includes(w)));
  $('filter').hidden = !visible.length && !words.length;
  // The filter is exactly the name of a device, for example after a right-click in the admin center: its actions, also without a finding
  const name = $('filter').value.trim().toLowerCase(), same = name ? Object.entries(memory.devices || {}).filter(([, d]) => (d.name || '').toLowerCase() === name).slice(0, 3) : [];
  $('found').hidden = !same.length;
  $('found').replaceChildren(...same.map(([id, d]) => {
    const box = el('div'), title = el('b', '', d.name), item = { name: d.name, user: d.upn ? shortUser(d.upn) : '', link: deviceLink(id) };
    if (item.user) title.append(el('span', '', ' ' + item.user));
    box.append(title, ...deviceActions(item).filter(([label]) => !/^Show all/.test(label)).map(([label, run]) => { const b = el('button', '', label); b.addEventListener('click', run); return b; }));
    return box;
  }));
  shown = { done: hits.filter((f) => f.state !== 'open') };
  const listed = hits.filter((f) => f.state === 'open' && f.level !== 'quiet').sort((a, b) => RANK[a.level] - RANK[b.level] || b.time.localeCompare(a.time));
  shown.fresh = listed.filter((f) => Date.now() - Date.parse(f.time) < DAY);
  shown.older = listed.filter((f) => !shown.fresh.includes(f));
  shown.quiet = hits.filter((f) => f.state === 'open' && f.level === 'quiet');
  for (const [id, items] of Object.entries(shown)) {
    $(id).hidden = !items.length;
    $(id).querySelector('h2, summary').textContent = `${TITLES[id]} (${items.length})`;
    $(id).querySelector('ul').replaceChildren(...items.slice(0, MAX).map(row));
  }
  $('none').hidden = listed.length > 0 || (!ready && !s.demo);
  $('none').querySelector('p').textContent = words.length ? 'No open finding matches the filter' : tab ? `No open findings in ${TABS[tab]}` : 'No open findings';
  known = new Set(findings.map((f) => f.id));
}
for (const id of ['fresh', 'older']) $(id).querySelector('button').addEventListener('click', () => dismiss(shown[id].map((f) => f.id)));
$('filter').addEventListener('input', draw);
// Opens in the tab with the admin center. Ctrl, Shift or the middle button still open a new tab.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || !isOwnLink(a.href) || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  send('open', a.href);
});
send('wake');
send('seen');
$('signin').addEventListener('click', () => send('signIn'));
$('demo').addEventListener('click', () => send('demo', true));
$('endDemo').addEventListener('click', () => send('demo', false));
$('check').addEventListener('click', async () => { $('check').disabled = true; $('check').classList.add('spin'); if ((await send('poll')).ok) await draw(); $('check').disabled = false; $('check').classList.remove('spin'); });
$('pause').addEventListener('click', async () => send('pause', !(await send('info')).data.paused));
$('check').append(icon('refresh'));
$('settings').append(icon('settings'));
$('none').firstChild.append(icon('check'));
window.addEventListener('scroll', () => document.querySelector('header').classList.toggle('line', scrollY > 0), { passive: true });
for (const id of ['settings', 'setup']) $(id).addEventListener('click', () => chrome.runtime.openOptionsPage());
chrome.storage.onChanged.addListener((c) => (c.find ? findSelected() : draw()));
findSelected();
draw();
