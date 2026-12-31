import * as E from './engine.js';
import { createChecks } from './checks.js';
import * as T from './templates.js';
const { toCsv, scopesFor, NOTIFY, BANNER } = E;
const $ = (id) => document.getElementById(id);
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'error' : 'muted'; };
const ask = async (cmd, arg) => { const r = await chrome.runtime.sendMessage({ cmd, arg }); if (!r.ok) throw new Error(r.error); return r.data; };
const run = async (cmd, arg, done) => { try { await ask(cmd, arg); say(done); await draw(); } catch (e) { say(e.message, true); } };

let stored = '', info = null;
const bar = () => { const now = JSON.stringify(ui.config), bad = E.problems(ui.config).length > 0; $('saveBar').hidden = now === stored; $('undoLast').disabled = now !== stored; $('saveRules').disabled = bad; };
const ui = createChecks(E, { host: $('host'), settingsHost: $('checkSettings'), errors: $('errors'), onChange: ({ config, scopes }) => {
  if (stored) bar();
  $('scopes').textContent = scopesFor(config).join(', ') || 'none';
  const names = new Set(((info && info.missing) || []).flatMap((s) => scopes.get(s) || []));
  $('missingFor').textContent = [...names].join(', ') + '.';
} });
// Fills the list. The rules become active with Save. The name stays.
ui.startWith($('start'), T);
$('start').addEventListener('click', (e) => { if (e.target.closest('button')) say(JSON.stringify(ui.config) === stored ? 'These rules are already active.' : 'Save to use these rules.'); });
// Shows the stored rules. Without force, changes that are not saved stay.
function showRules(force) {
  if (!force && stored && JSON.stringify(ui.config) !== stored) return;
  ui.load(info.config); stored = JSON.stringify(ui.config); bar();
}
async function draw(fields) {
  const s = await ask('info');
  if (fields) { $('tenantId').value = s.tenantId; $('clientId').value = s.clientId; }
  info = s;
  showRules(fields);
  ui.setGranted(s.demo ? null : s.granted);
  $('permission').hidden = !s.missing.length;
  $('missing').textContent = s.missing.join(', ');
  $('update').textContent = `.\\New-MonitorApp.ps1 -TenantId ${s.tenantId || '<tenant ID>'} -RedirectUri ${chrome.identity.getRedirectURL()} -Update`;
  $('packaged').disabled = !s.own;
  $('undoBar').hidden = !s.undo;
  $('undoText').textContent = s.undo ? `${s.undo.text} (${new Date(s.undo.time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })})` : '';
  $('notify').value = s.notify;
  $('banner').value = s.banner;
  $('autoOpen').checked = s.autoOpen;
  demo = s.demo;
  $('demo').textContent = demo ? 'End demo' : 'Show demo data';
}
$('banner').append(...Object.entries(BANNER).map(([v, t]) => new Option(t, v)));
$('banner').addEventListener('change', () => run('banner', $('banner').value, 'Saved.'));
$('notify').append(...Object.entries(NOTIFY).map(([v, t]) => new Option(t, v)));
$('notify').addEventListener('change', () => run('notify', $('notify').value, 'Saved.'));
$('autoOpen').addEventListener('change', () => run('autoOpen', $('autoOpen').checked, 'Saved. It works after the next reload of the admin center.'));
$('name').textContent = document.title = chrome.runtime.getManifest().name;
// The ZIP of the builder has a fixed ID. Without it the browser makes an ID from the folder, and the redirect URI changes with it.
chrome.management.getSelf().then((me) => { $('looseId').hidden = me.installType !== 'development' || !!chrome.runtime.getManifest().key; });
$('command').textContent = `.\\New-MonitorApp.ps1 -TenantId <tenant ID> -RedirectUri ${chrome.identity.getRedirectURL()}`;
$('save').addEventListener('click', () => {
  const v = { tenantId: $('tenantId').value.trim(), clientId: $('clientId').value.trim() };
  if (!GUID.test(v.tenantId) || !GUID.test(v.clientId)) return say('Tenant ID and client ID must be GUIDs.', true);
  say('Saved. Signing in…');
  run('connect', v, 'Saved. The monitor is running.');
});
$('load').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  let j;
  try { j = JSON.parse(await f.text()); } catch { return say('The file is not valid JSON.', true); }
  const p = E.problems(E.current(j));
  if (p.length) return say(f.name + ' was not loaded. ' + p.join(' '), true);
  ui.load(j, f.name + ' opened.');
  say(JSON.stringify(ui.config) === stored ? 'These rules are already active.' : 'Save to use these rules.');
});
// Only fills the list. The rules of the package become active with Save, like every other change.
let builtIn = '';
$('packaged').addEventListener('click', async () => {
  const { config } = await (await fetch(chrome.runtime.getURL('config.json'))).json();
  ui.load(config, 'Built-in rules loaded.');
  builtIn = JSON.stringify(ui.config);
  if (builtIn === stored) return apply(null, 'These rules are already active.');
  say('Save to use these rules.');
});
async function apply(config, done) {
  $('saveRules').disabled = true; say('Saved. Checking…');
  try { await ask('rules', config); stored = ''; await draw(); say(done); } catch (e) { say(e.message, true); bar(); }
}
$('saveRules').addEventListener('click', () => apply(JSON.stringify(ui.config) === builtIn ? null : ui.config, 'Saved and checked.'));
$('undoLast').addEventListener('click', async () => { $('undoLast').disabled = true; say('Taking back the last change…'); await run('undo', undefined, 'The last change was taken back.'); bar(); });
$('discard').addEventListener('click', () => { showRules(true); say('Changes discarded.'); });
window.addEventListener('beforeunload', (e) => { if (!$('saveBar').hidden) e.preventDefault(); });
const download = (text, type, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
$('exportRules').addEventListener('click', () => { download(JSON.stringify(ui.config, null, 2), 'application/json', 'monitor-rules.json'); say('monitor-rules.json saved. It contains your rules and notes, no tenant data.'); });
// The script of the package, with the permissions of the current rules. The store version has none.
const script = fetch(chrome.runtime.getURL('New-MonitorApp.ps1')).then((r) => (r.ok ? r.text() : ''), () => '');
script.then((t) => { $('ps1').hidden = !t; });
$('ps1').addEventListener('click', async () => download((await script).replace(/\$scopes = @\([\s\S]*?\n\)/, () => `$scopes = @(\n${scopesFor(info.config).map((s) => `    '${s}',\n`).join('')}    'openid', 'profile', 'offline_access'\n)`), 'text/plain', 'New-MonitorApp.ps1'));
$('permit').addEventListener('click', () => { say('Signing in…'); run('permit', undefined, 'The permission is there. All checks run.'); });
$('again').addEventListener('click', async () => { say('Checking…'); await run('poll', undefined, ''); if (info.missing.length) say('The permission is still missing.', true); else say('All checks run.'); });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.config || c.missing || c.history)) draw().catch(() => {}); });
let demo = false;
$('demo').addEventListener('click', () => run('demo', !demo, demo ? 'Demo ended.' : 'Demo data is active. Click the icon of the extension to open the side panel.'));
$('csv').addEventListener('click', async () => {
  const { findings = [] } = await chrome.storage.local.get('findings');
  // Excel expects a semicolon where the comma is the decimal separator
  const text = toCsv(findings, (1.5).toLocaleString().includes(',') ? ';' : ','), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = `intune-findings-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  say(findings.length ? 'Exported. The file contains names of users and devices.' : 'Exported. There are no findings yet.');
});
$('signout').addEventListener('click', () => run('signOut', undefined, 'Signed out and paused.'));
$('reset').addEventListener('click', async () => { await run('reset', undefined, 'Findings cleared. Checking again…'); await run('poll', undefined, 'Findings cleared and checked again.'); });
const toCheck = () => { if (location.hash) ui.goTo(decodeURIComponent(location.hash.slice(1))); };
window.addEventListener('hashchange', toCheck);
draw(true).then(toCheck).catch((e) => say(e.message, true));
