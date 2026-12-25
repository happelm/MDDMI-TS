import { toCsv, describe, scopesFor, LEVELS, NOTIFY } from './engine.js';
const $ = (id) => document.getElementById(id);
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'error' : 'muted'; };
const ask = async (cmd, arg) => { const r = await chrome.runtime.sendMessage({ cmd, arg }); if (!r.ok) throw new Error(r.error); return r.data; };
const run = async (cmd, arg, done) => { try { await ask(cmd, arg); say(done); await draw(); } catch (e) { say(e.message, true); } };

async function draw(fields) {
  const s = await ask('info');
  if (fields) { $('tenantId').value = s.tenantId; $('clientId').value = s.clientId; }
  $('rules').replaceChildren(...s.config.rules.map((r) => {
    const li = document.createElement('li');
    li.className = r.on ? '' : 'off';
    li.textContent = `${describe(r)} ${r.on ? LEVELS[r.level] : 'Off'}.`;
    return li;
  }));
  $('notify').value = s.notify;
  $('autoOpen').checked = s.autoOpen;
  demo = s.demo;
  $('demo').textContent = demo ? 'End demo' : 'Show demo data';
  $('scopes').textContent = scopesFor(s.config).join(', ');
}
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
  run('rules', j, 'Rules loaded.');
});
$('packaged').addEventListener('click', () => run('rules', null, 'The built-in rules are active.'));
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
draw(true).catch((e) => say(e.message, true));
