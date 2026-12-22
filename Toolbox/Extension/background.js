import { checkAudit, checkGroups, checkAssignments, checkDevices, checkConnectors, checkRequests, connectorRows, mergeFindings, CONNECTORS, NOTIFY, STATES, groupPattern, problems, scopesFor, shortUser } from './engine.js';
import { getToken, signIn, SignInNeeded } from './auth.js';

const ASSIGNMENT_EVERY_MS = 5 * 60 * 1000;
const CONNECTORS_EVERY_MS = 60 * 60 * 1000;
const PRESENT_MS = 4 * 60 * 60 * 1000;
const MAX_GROUPS = 200;
const local = chrome.storage.local;
let running = false;

// settings = { tenantId, clientId, paused, presentUntil, notify }; config = rules. Both start with the values that the builder wrote into config.json.
let shipped;
const packaged = async () => (shipped ||= await (await fetch(chrome.runtime.getURL('config.json'))).json());
async function settings() {
  const s = await local.get(['settings', 'config']), p = await packaged();
  const config = s.config && !problems(s.config).length ? s.config : p.config;
  return { tenantId: p.tenantId || '', clientId: p.clientId || '', paused: false, presentUntil: 0, notify: config.notify || 'off', ...(s.settings || {}), config };
}

async function graph(cfg, path, options = {}, retried = false) {
  const url = path.startsWith('https://') ? path : 'https://graph.microsoft.com/beta/' + path;
  if (!url.startsWith('https://graph.microsoft.com/')) throw new Error('Unexpected address in a Graph answer.');
  const headers = { Authorization: 'Bearer ' + await getToken(cfg, retried) };
  if (options.body) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { ...options, headers });
  if (r.status === 401 && !retried) return graph(cfg, path, options, true);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const err = new Error(`Graph ${r.status} for ${new URL(url).pathname.replace('/beta/', '')}: ${(j.error && j.error.message || '').slice(0, 200)}`);
    err.status = r.status;
    if (r.status === 429) err.retryAfter = Number(r.headers.get('Retry-After')) || 60;
    throw err;
  }
  return r.json();
}

async function graphAll(cfg, path) {
  const items = [];
  let next = path;
  for (let page = 0; next && page < 30; page++) {
    const j = await graph(cfg, next);
    items.push(...(j.value || []));
    next = j['@odata.nextLink'];
  }
  return items;
}

async function readGroups(cfg, rules) {
  const found = new Map();
  for (const r of rules) {
    const p = groupPattern(r.groups);
    const list = await graphAll(cfg, `groups?$filter=startswith(displayName,'${encodeURIComponent(p.start.replace(/'/g, "''"))}')&$select=id,displayName&$top=999`);
    for (const g of list) if (p.match(g.displayName)) found.set(g.id, g);
  }
  const groups = [...found.values()];
  if (groups.length > MAX_GROUPS) throw new Error(`${groups.length} groups match the rules, the limit is ${MAX_GROUPS}. Use a narrower group name.`);
  for (let i = 0; i < groups.length; i += 20) {
    const part = groups.slice(i, i + 20);
    // $batch is a POST, but it contains only GET requests
    const j = await graph(cfg, '$batch', { method: 'POST', body: JSON.stringify({ requests: part.map((g, n) => ({ id: String(n), method: 'GET', url: `/groups/${g.id}/members?$select=id,deviceId,displayName&$top=999` })) }) });
    for (const r of j.responses) {
      const g = part[Number(r.id)];
      if (r.status !== 200) throw new Error(`Graph ${r.status} for the members of ${g.displayName}`);
      const members = [...r.body.value, ...(r.body['@odata.nextLink'] ? await graphAll(cfg, r.body['@odata.nextLink']) : [])];
      g.members = members.filter((m) => /device$/i.test(m['@odata.type'] || ''));
      // Without Device.Read.All, Graph returns members without these properties. Report it instead of showing "all fine".
      if (g.members.some((m) => !m.deviceId)) throw new Error('Device details of the group members are missing. Check the permission Device.Read.All.');
    }
  }
  return groups;
}

async function readAssignments(cfg, rules) {
  const need = new Set(rules.flatMap((r) => r.objects)), out = [];
  const add = (list, kind) => { for (const o of list) out.push({ id: o.id, name: o.displayName || o.name || '', kind: kind(o), assignments: o.assignments }); };
  if (need.has('policy') || need.has('ring')) add(await graphAll(cfg, 'deviceManagement/deviceConfigurations?$expand=assignments'), (o) => (/windowsUpdateForBusinessConfiguration/i.test(o['@odata.type'] || '') ? 'ring' : 'policy'));
  if (need.has('policy')) add(await graphAll(cfg, 'deviceManagement/configurationPolicies?$select=id,name&$expand=assignments&$top=100'), () => 'policy');
  if (need.has('compliance')) add(await graphAll(cfg, 'deviceManagement/deviceCompliancePolicies?$expand=assignments'), () => 'compliance');
  if (need.has('app')) add(await graphAll(cfg, 'deviceAppManagement/mobileApps?$filter=isAssigned eq true&$expand=assignments&$top=100'), () => 'app');
  return out;
}

const CONNECTOR_PATHS = {
  apns: 'deviceManagement/applePushNotificationCertificate', vpp: 'deviceAppManagement/vppTokens', ade: 'deviceManagement/depOnboardingSettings',
  play: 'deviceManagement/androidManagedStoreAccountEnterpriseSettings', mtd: 'deviceManagement/mobileThreatDefenseConnectors', autopilot: 'deviceManagement/windowsAutopilotSettings',
  appCreds: 'applications?$select=id,displayName,passwordCredentials,keyCredentials&$top=999'
};
const SINGLE = ['apns', 'play', 'autopilot'];   // one object per tenant, 404 when it is not set up
async function readConnector(cfg, kind) {
  if (!SINGLE.includes(kind)) return connectorRows(kind, { value: await graphAll(cfg, CONNECTOR_PATHS[kind]) });
  try { return connectorRows(kind, await graph(cfg, CONNECTOR_PATHS[kind])); }
  catch (e) { if (e.status === 404) return []; throw e; }
}
const REQUEST_PATHS = {
  approval: "deviceManagement/operationApprovalRequests?$filter=status eq 'needsApproval'",
  elevation: "deviceManagement/elevationRequests?$filter=status eq 'pending'",
  health: "admin/serviceAnnouncement/issues?$filter=service eq 'Microsoft Intune' and isResolved eq false"
};

// Who added the device? Needs the Entra audit log, which can lag behind. Without an answer the finding stays as it is.
async function addAuthors(cfg, list) {
  const wanted = new Set(cfg.config.rules.filter((r) => r.type === 'group' && r.author).map((r) => r.id));
  const open = list.filter((f) => f.source === 'group' && wanted.has(f.rule) && f.state === 'open' && !f.by && (f.tries || 0) < 15);
  if (!open.length) return;
  const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19) + 'Z';
  let log;
  try { log = await graphAll(cfg, `auditLogs/directoryAudits?$filter=activityDisplayName eq 'Add member to group' and activityDateTime ge ${since}&$top=500`); }
  catch { log = []; }
  for (const f of open) {
    f.tries = (f.tries || 0) + 1;
    const hit = log.filter((e) => JSON.stringify(e.targetResources).includes(f.memberId) && JSON.stringify(e.targetResources).includes(f.groupId))
      .sort((a, b) => b.activityDateTime.localeCompare(a.activityDateTime))[0];
    const who = hit && hit.initiatedBy && ((hit.initiatedBy.user && hit.initiatedBy.user.userPrincipalName) || (hit.initiatedBy.app && hit.initiatedBy.app.displayName));
    if (who) { f.by = `Added by ${shortUser(who)}.`; f.text += ' ' + f.by; }
  }
}

function note(id, title, message, high) {
  chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message, priority: high ? 2 : 0, requireInteraction: !!high });
}

const clearNotes = async () => { for (const id of Object.keys(await chrome.notifications.getAll())) chrome.notifications.clear(id); };

async function showFresh(cfg, all) {
  const fresh = cfg.notify === 'off' || presenting(cfg) ? [] : all.filter((f) => cfg.notify === 'all' || f.level === 'high');
  if (fresh.length > 3) {
    const high = fresh.filter((f) => f.level === 'high').length;
    note('summary:' + Date.now(), `${fresh.length} new findings`, (high ? high + ' important. ' : '') + fresh.slice(0, 3).map((f) => f.title).join(' | '), high > 0);
  } else fresh.forEach((f) => note(f.id, f.title, f.text, f.level === 'high'));
}

// Presentation mode: no notification and no bar in the portal. The number on the icon stays.
const presenting = (s) => (s.presentUntil || 0) > Date.now();

async function badge() {
  const { findings = [], status = {} } = await local.get(['findings', 'status']);
  const open = findings.filter((f) => f.state === 'open' && f.level !== 'quiet');
  const problem = status.error || status.signIn;
  await chrome.action.setBadgeText({ text: problem ? '!' : open.length ? String(open.length) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: problem ? '#8a6100' : open.some((f) => f.level === 'high') ? '#b10e1c' : '#0f6cbd' });
}

// force = "Check now": reads everything, also what normally runs less often
async function poll(force) {
  if (running) return;
  const cfg = await settings();
  if (cfg.presentUntil && !presenting(cfg)) await store({ presentUntil: 0 });
  if (cfg.paused || !cfg.tenantId || !cfg.clientId) return;
  const saved = await local.get(['memory', 'findings', 'processed', 'since', 'status', 'lastAssign', 'lastConnect', 'waitUntil', 'baselined']);
  if (saved.waitUntil && saved.waitUntil > Date.now()) return;
  running = true;
  const { config } = cfg, now = new Date().toISOString();
  const rules = (type) => config.rules.filter((r) => r.on && r.type === type);
  const memory = { names: {}, creators: {}, devices: {}, ...(saved.memory || {}) };
  const status = { lastTry: now, lastOk: (saved.status || {}).lastOk || '' };
  let { findings = [], processed = [], baselined = [], since } = saved;
  let lastAssign = saved.lastAssign || 0, lastConnect = saved.lastConnect || 0, waitUntil = 0, devices = null;
  // Sources without an active rule count as checked: their old findings disappear.
  const found = [], errors = [], checked = STATES.filter((t) => !rules(t).length);
  try {
    await getToken(cfg);
    const step = async (name, fn) => {
      try { await fn(); } catch (e) {
        if (e instanceof SignInNeeded) throw e;
        if (e.retryAfter) waitUntil = Math.max(waitUntil, Date.now() + e.retryAfter * 1000);
        errors.push(name + ': ' + e.message);
      }
    };
    if (scopesFor(config).includes('DeviceManagementManagedDevices.Read.All')) await step('Devices', async () => {
      devices = await graphAll(cfg, 'deviceManagement/managedDevices?$select=id,deviceName,azureADDeviceId,userPrincipalName,lastSyncDateTime,enrolledDateTime,complianceState,isEncrypted,freeStorageSpaceInBytes,operatingSystem&$top=500');
      for (const d of devices) memory.devices[d.id] = { name: d.deviceName, upn: d.userPrincipalName || '' };   // kept after a wipe or delete
      if (rules('device').length) { found.push(...checkDevices(devices, config, Date.now())); checked.push('device'); }
    });
    if (rules('group').length && devices) await step('Groups', async () => { found.push(...checkGroups(await readGroups(cfg, rules('group')), devices, config)); checked.push('group'); });
    if (rules('audit').length) await step('Intune audit log', async () => {
      // 30 minutes overlap: entries can arrive late. Known entries are skipped by ID.
      const from = since ? new Date(Date.parse(since) - 30 * 60000) : new Date(Date.now() - (config.lookbackHours || 4) * 36e5);
      const events = await graphAll(cfg, `deviceManagement/auditEvents?$filter=activityDateTime ge ${from.toISOString().slice(0, 19)}Z&$select=id,activityDateTime,activityType,activityOperationType,activityResult,actor,resources&$top=100`);
      const known = new Set(processed), fresh = events.filter((e) => !known.has(e.id));
      found.push(...checkAudit(fresh, memory, config));
      processed = [...processed, ...fresh.map((e) => e.id)].slice(-5000);
      since = now;
    });
    if (rules('assignment').length && (force || Date.now() - lastAssign >= ASSIGNMENT_EVERY_MS - 5000)) await step('Assignments', async () => {
      const objects = await readAssignments(cfg, rules('assignment'));
      const groups = await graphAll(cfg, 'groups?$select=id,displayName&$top=999');
      found.push(...checkAssignments(objects, Object.fromEntries(groups.map((g) => [g.id, g.displayName])), memory.creators, config));
      checked.push('assignment');
      lastAssign = Date.now();
    });
    // One step per source: a missing permission for one of them must not hide the others
    if (rules('connector').length && (force || Date.now() - lastConnect >= CONNECTORS_EVERY_MS - 5000)) {
      const kinds = new Set(rules('connector').flatMap((r) => r.connectors)), before = errors.length, rows = [];
      for (const k of kinds) await step(CONNECTORS[k].label, async () => { rows.push(...await readConnector(cfg, k)); checked.push('connector:' + k); });
      found.push(...checkConnectors(rows, config, Date.now()));
      if (errors.length === before) { checked.push('connector'); lastConnect = Date.now(); }
    }
    if (rules('request').length) {
      const kinds = new Set(rules('request').flatMap((r) => r.requests)), before = errors.length, data = {};
      for (const k of kinds) await step({ approval: 'Approval requests', elevation: 'Elevation requests', health: 'Service health' }[k], async () => { data[k] = await graphAll(cfg, REQUEST_PATHS[k]); checked.push('request:' + k); });
      found.push(...checkRequests(data, config));
      if (errors.length === before) checked.push('request');
    }
    // Read the list again: something may have been dismissed in the meantime
    const current = (await local.get('findings')).findings || findings;
    const merged = mergeFindings(current, found, checked, config, baselined, now);
    await step('Entra audit log', () => addAuthors(cfg, merged.list));
    status.error = errors.join(' ');
    if (!errors.length) status.lastOk = now;
    await local.set({ findings: merged.list, baselined: merged.baselined, memory, processed, lastAssign, lastConnect, waitUntil, status, ...(since ? { since } : {}) });
    await showFresh(cfg, merged.fresh.map((f) => merged.list.find((x) => x.id === f.id) || f));
  } catch (e) {
    if (e instanceof SignInNeeded) {
      status.signIn = e.message || 'Sign in again.';
      if (!(saved.status || {}).signIn && cfg.notify !== 'off' && !presenting(cfg)) note('signin', 'The monitor is not signed in', 'Click the extension icon and sign in. Nothing is checked until then.', true);
    } else status.error = e.message;
    await local.set({ status });
  } finally { running = false; await badge(); }
}

async function setAlarm() {
  const minutes = Math.max(1, Number((await settings()).config.interval) || 1), old = await chrome.alarms.get('poll');
  if (!old || old.periodInMinutes !== minutes) await chrome.alarms.create('poll', { periodInMinutes: minutes, delayInMinutes: 0.5 });
}
chrome.runtime.onInstalled.addListener(async (d) => { await setAlarm(); await badge(); if (d.reason === 'install') chrome.runtime.openOptionsPage(); });
chrome.runtime.onStartup.addListener(async () => { await setAlarm(); await badge(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'poll') poll(); });

const isOwnLink = (u) => /^https:\/\/(intune|entra)\.microsoft\.com\//.test(u || '');
chrome.notifications.onClicked.addListener(async (id) => {
  const { findings = [] } = await local.get('findings');
  const f = findings.find((x) => x.id === id);
  await chrome.tabs.create({ url: f && isOwnLink(f.link) ? f.link : 'https://intune.microsoft.com/' });
  chrome.notifications.clear(id);
});

const store = async (change) => local.set({ settings: { ...((await local.get('settings')).settings || {}), ...change } });
const COMMANDS = {
  async poll() { await setAlarm(); await poll(true); },
  async signIn() {
    const cfg = await settings();
    if (!cfg.tenantId || !cfg.clientId) throw new Error('Enter tenant ID and client ID in the settings first.');
    await signIn(cfg, true);
    chrome.notifications.clear('signin');
    await setAlarm();
    await poll();
  },
  async signOut() { await chrome.storage.session.remove('token'); await store({ paused: true }); await local.set({ status: {} }); await badge(); },
  async pause(on) { await store({ paused: !!on }); if (!on) await poll(); },
  async present(on) { await store({ presentUntil: on ? Date.now() + PRESENT_MS : 0 }); if (on) await clearNotes(); },
  async notify(value) { if (!Object.hasOwn(NOTIFY, value)) throw new Error('Unknown value.'); await store({ notify: value }); if (value === 'off') await clearNotes(); },
  async info() { const { config, ...s } = await settings(); return { ...s, config }; },
  async connect(v) {
    const old = await settings();
    if (old.tenantId && old.tenantId !== v.tenantId) { await COMMANDS.reset(); await local.remove('memory'); }
    await chrome.storage.session.remove('token');
    await store({ tenantId: v.tenantId, clientId: v.clientId, paused: false });
    await COMMANDS.signIn();
  },
  async rules(config) {   // new rule file from the builder, or null for the rules in the package
    if (config) { const p = problems(config); if (p.length) throw new Error(p.join(' ')); }
    const before = scopesFor((await settings()).config).join();
    await (config ? local.set({ config }) : local.remove('config'));
    await local.set({ lastAssign: 0, lastConnect: 0 });
    // Other rules can need other permissions: the token must be requested again
    if (scopesFor((await settings()).config).join() !== before) await chrome.storage.session.remove('token');
    await setAlarm();
    await poll();
  },
  async dismiss(id) {
    const { findings = [] } = await local.get('findings');
    await local.set({ findings: findings.map((f) => (id === '*' || f.id === id) && f.state === 'open' ? { ...f, state: 'dismissed' } : f) });
    await badge();
  },
  async sample() {
    const { findings = [] } = await local.get('findings');
    const now = new Date().toISOString();
    const items = [
      { id: 'sample:1:' + now, level: 'high', title: 'alex wiped KIOSK-01', text: 'Sample. Primary user none.' },
      { id: 'sample:2:' + now, level: 'normal', title: 'alex changed the assignment of "Win Edge Settings"', text: 'Sample.' }].map((f) => ({ ...f, source: 'sample', state: 'open', time: now, link: '' }));
    await local.set({ findings: [...items, ...findings] });
    await showFresh(await settings(), items);
    await badge();
  },
  // Device names and owners stay: Graph no longer returns them after a wipe
  async reset() { await local.remove(['findings', 'processed', 'since', 'status', 'lastAssign', 'lastConnect', 'waitUntil', 'baselined']); await badge(); }
};
const PAGE_COMMANDS = ['dismiss'];   // the only command the bar in the portal may send
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const fromExtension = (sender.url || '').startsWith(chrome.runtime.getURL(''));
  if (!m || !Object.hasOwn(COMMANDS, m.cmd) || (!fromExtension && !PAGE_COMMANDS.includes(m.cmd))) return false;
  COMMANDS[m.cmd](m.arg).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true;
});
