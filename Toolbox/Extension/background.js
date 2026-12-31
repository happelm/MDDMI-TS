import { current, checkAudit, checkGroups, checkAssignments, checkDevices, checkConnectors, checkRequests, checkFailures, changeRows, addChanges, checkPatterns, CHANGE_DAYS, KEEP_DAYS, connectorRows, table, CHECKS, mergeFindings, CONNECTORS, NOTIFY, STATES, groupPattern, problems, scopesFor, usable, withLevel, checkOf, stillChecked, touched, putBack, checkName, LEVELS, BANNER, shortUser, conflictOf, compareValues } from './engine.js';
import { getToken, signIn, recheck, missingScopes, SignInNeeded } from './auth.js';
import { demoGraph } from './demo.js';

const ASSIGNMENT_EVERY_MS = 5 * 60 * 1000;
const CONNECTORS_EVERY_MS = 60 * 60 * 1000;
const FAILURES_EVERY_MS = 60 * 60 * 1000;
const TRAIL_EVERY_MS = 15 * 60 * 1000;
const MAX_GROUPS = 200;
const local = chrome.storage.local;
let running = false;
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });   // a click on the icon opens and closes the panel

// settings = { tenantId, clientId, paused, demo, notify, banner, autoOpen }; config = rules. Both start with the values that the builder wrote into config.json.
let shipped;
const packaged = async () => (shipped ||= await (await fetch(chrome.runtime.getURL('config.json'))).json());
async function settings() {
  const s = await local.get(['settings', 'config']), p = await packaged();
  const own = current(s.config), config = own && !problems(own).length ? own : p.config;
  return { tenantId: p.tenantId || '', clientId: p.clientId || '', paused: false, demo: false, autoOpen: false, notify: config.notify || 'off', banner: config.banner || p.config.banner || 'off', ...(s.settings || {}), config };
}

async function graph(cfg, path, options = {}, retried = false) {
  if (cfg.demo) return demoGraph(path, options);
  const url = path.startsWith('https://') ? path : 'https://graph.microsoft.com/beta/' + path;
  if (!url.startsWith('https://graph.microsoft.com/')) throw new Error('Unexpected address in a Graph answer.');
  const headers = { Authorization: 'Bearer ' + await getToken(cfg, retried) };
  if (options.body) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { ...options, headers });
  if (r.status === 401 && !retried) return graph(cfg, path, options, true);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    // Intune wraps its message in JSON and adds IDs of the request
    let text = (j.error && j.error.message) || '';
    try { text = JSON.parse(text).Message || text; } catch { /* plain text */ }
    const err = new Error(`Graph ${r.status} for ${new URL(url).pathname.replace('/beta/', '')}: ${text.split(' - Operation ID')[0].slice(0, 300)}`);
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
  if (need.has('script')) for (const p of ['deviceManagementScripts', 'deviceHealthScripts']) add(await graphAll(cfg, `deviceManagement/${p}?$select=id,displayName&$expand=assignments`), () => 'script');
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
  security: 'deviceAppManagement/deviceAppManagementTasks',   // the engine keeps the open ones
  health: "admin/serviceAnnouncement/issues?$filter=service eq 'Microsoft Intune' and isResolved eq false"
};

// Reports are POST requests, but they only read. Pages of 50 like in the admin center.
const ask = (filter, orderBy, skip) => ({ top: 50, skip, select: [], filter: filter || '', orderBy: orderBy || [] });
async function report(cfg, name, orderBy, more = () => true) {
  const rows = [];
  for (let page = 0; page < 40; page++) {
    const part = table(await graph(cfg, 'deviceManagement/reports/' + name, { method: 'POST', body: JSON.stringify(ask('', orderBy, page * 50)) }));
    rows.push(...part);
    if (part.length < 50 || !more(part[49])) break;
  }
  return rows;
}
// Several requests in one call. Every request is a GET or a report. optional: a refused request leaves a gap instead of an error.
async function batch(cfg, requests, optional) {
  const out = [];
  for (let i = 0; i < requests.length; i += 20) {
    const part = requests.slice(i, i + 20);
    const j = await graph(cfg, '$batch', { method: 'POST', body: JSON.stringify({ requests: part.map((r, n) => ({ id: String(n), ...r })) }) });
    for (const a of j.responses) {
      if (a.status !== 200) {
        if (optional && a.status !== 429) continue;
        const e = new Error(`Graph ${a.status} for ${part[Number(a.id)].url.split('?')[0].slice(1)}`);
        if (a.status === 429) e.retryAfter = Number((a.headers || {})['Retry-After']) || 60;
        throw e;
      }
      out[i + Number(a.id)] = a.body;
    }
  }
  return out;
}
const reportCall = (name, filter) => ({ method: 'POST', url: '/deviceManagement/reports/' + name, headers: { 'Content-Type': 'application/json' }, body: ask(filter, [], 0) });
const DETAILS = 100;   // affected devices are read for this many apps or policies, most devices first
async function withDevices(cfg, rows, name, column) {
  const bodies = await batch(cfg, rows.slice(0, DETAILS).map((r) => reportCall(name, `(${column} eq '${r[column]}')`)));
  return rows.map((row, i) => ({ row, rows: bodies[i] ? table(bodies[i]) : [] }));
}
async function withRuns(cfg, rows, type) {
  const bodies = await batch(cfg, rows.map((r) => ({ method: 'GET', url: `/deviceManagement/${type}/${r.id}/deviceRunStates?$expand=managedDevice($select=id,deviceName,userPrincipalName)` })));
  return Promise.all(rows.map(async (row, i) => ({ row, rows: [...bodies[i].value, ...(bodies[i]['@odata.nextLink'] ? await graphAll(cfg, bodies[i]['@odata.nextLink']) : [])] })));
}
const most = (column) => (a, b) => b[column] - a[column];
const configuration = async (cfg, column) => withDevices(cfg, (await report(cfg, 'getConfigurationPolicyNonComplianceSummaryReport')).filter((r) => r[column] > 0).sort(most(column)), 'getConfigurationPolicyNonComplianceReport', 'PolicyId');
// Which setting is in conflict? Intune answers per policy, device and user. Three devices per policy are enough to name it.
// Sorted by ID, so that policies with the same devices ask for the same ones.
async function conflicts(cfg) {
  const data = await configuration(cfg, 'NumberOfConflictDevices');
  const wanted = data.slice(0, 40).flatMap((d) => d.rows.filter((r) => /conflict/i.test(r.ReportStatus || '') && r.UserId).sort((a, b) => a.IntuneDeviceId.localeCompare(b.IntuneDeviceId)).slice(0, 3).map((r) => ({ d, r })));
  const bodies = await batch(cfg, wanted.map(({ d, r }) => reportCall('getConfigurationSettingNonComplianceReport', `(PolicyId eq '${d.row.PolicyId}') and (DeviceId eq '${r.IntuneDeviceId}') and (UserId eq '${r.UserId}')`)), true);
  wanted.forEach(({ d }, i) => { d.settings = [...(d.settings || []), ...(bodies[i] ? table(bodies[i]) : [])]; });
  return data;
}
// The audit log has no names of scripts
const keepNames = (names, rows) => { for (const r of rows) names[r.id] = r.displayName; return rows; };
const FAILURE_SOURCES = {
  apps: async (cfg) => withDevices(cfg, (await report(cfg, 'getFailedMobileAppsReport', ['FailedDeviceCount desc'], (last) => last.FailedDeviceCount > 0)).filter((r) => r.FailedDeviceCount > 0), 'retrieveDeviceAppInstallationStatusReport', 'ApplicationId'),
  policies: (cfg) => configuration(cfg, 'NumberOfNonCompliantOrErrorDevices'),
  conflicts,
  compliance: async (cfg) => withDevices(cfg, (await report(cfg, 'getCompliancePolicyNonComplianceSummaryReport')).sort(most('NumberOfNonCompliantOrErrorDevices')), 'getCompliancePolicyNonComplianceReport', 'PolicyId'),
  autopilot: (cfg) => graphAll(cfg, "deviceManagement/autopilotEvents?$filter=deploymentState eq 'failure'"),
  remediations: async (cfg, names) => withRuns(cfg, keepNames(names, await graphAll(cfg, 'deviceManagement/deviceHealthScripts?$expand=runSummary&$select=id,displayName,runSummary')).filter(({ runSummary: s }) => s && (s.issueReoccurredDeviceCount || s.remediationScriptErrorDeviceCount || s.detectionScriptErrorDeviceCount)), 'deviceHealthScripts'),
  scripts: async (cfg, names) => withRuns(cfg, keepNames(names, await graphAll(cfg, 'deviceManagement/deviceManagementScripts?$select=id,displayName')), 'deviceManagementScripts'),
  actions: async (cfg) => { const out = []; for (const s of ['pending', 'active', 'failed']) out.push(...await graphAll(cfg, `deviceManagement/remoteActionAudits?$filter=actionState eq '${s}'`)); return out; },
  stale: async () => [],   // the device list is enough
  defender: (cfg) => report(cfg, 'getUnhealthyDefenderAgentsReport'),
  malware: (cfg) => report(cfg, 'getActiveMalwareReport'),
  laps: (cfg) => graphAll(cfg, 'directory/deviceLocalCredentials?$select=id,refreshDateTime'),   // no passwords
  bitlocker: (cfg) => graphAll(cfg, 'informationProtection/bitlocker/recoveryKeys')   // IDs only, no keys
};
const NEED_DEVICES = ['actions', 'stale', 'defender', 'malware', 'laps', 'bitlocker'];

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
    if (who) { f.who = shortUser(who); f.by = `Added by ${f.who}.`; f.text += ' ' + f.by; }
  }
}

function note(id, title, message, high) {
  chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message, priority: high ? 2 : 0, requireInteraction: !!high });
}

const clearNotes = async () => { for (const id of Object.keys(await chrome.notifications.getAll())) chrome.notifications.clear(id); };

async function showFresh(cfg, all) {
  const fresh = cfg.notify === 'off' ? [] : all.filter((f) => cfg.notify === 'all' || f.level === 'high');
  if (fresh.length > 3) {
    const high = fresh.filter((f) => f.level === 'high').length;
    note('summary:' + Date.now(), `${fresh.length} new findings`, (high ? high + ' important. ' : '') + fresh.slice(0, 3).map((f) => f.title).join(' | '), high > 0);
  } else fresh.forEach((f) => note(f.id, f.title, f.text, f.level === 'high'));
}

// The number shows what came in the last 24 hours. Older findings stay in the panel, without a permanent number on the icon.
async function badge() {
  const { findings = [], status = {} } = await local.get(['findings', 'status']);
  const open = findings.filter((f) => f.state === 'open' && f.level !== 'quiet' && Date.now() - Date.parse(f.time) < 864e5);
  const problem = status.error || status.signIn;
  await chrome.action.setBadgeText({ text: problem ? '!' : open.length ? String(open.length) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: problem ? '#8a6100' : open.some((f) => f.level === 'high') ? '#b10e1c' : '#0f6cbd' });
}

// force = "Check now": reads everything, also what normally runs less often
async function poll(force) {
  if (running) return;
  const cfg = await settings();
  if (cfg.paused || (!cfg.demo && (!cfg.tenantId || !cfg.clientId))) return;
  const saved = await local.get(['memory', 'findings', 'processed', 'since', 'status', 'lastAssign', 'lastConnect', 'lastFailure', 'waitUntil', 'baselined', 'trail', 'lastTrail']);
  if (saved.waitUntil && saved.waitUntil > Date.now()) return;
  running = true;
  const now = new Date().toISOString();
  let { config } = cfg;
  const rules = (type) => config.rules.filter((r) => r.on && r.type === type);
  const memory = { names: {}, creators: {}, devices: {}, ...(saved.memory || {}) };
  const status = { lastTry: now, lastOk: (saved.status || {}).lastOk || '' };
  let { findings = [], processed = [], baselined = [], since } = saved;
  if (cfg.demo) baselined = config.rules.filter((r) => r.onlyNew).map((r) => r.id);   // the demo also shows what "Only new findings" would skip
  let lastAssign = saved.lastAssign || 0, lastConnect = saved.lastConnect || 0, lastFailure = saved.lastFailure || 0, waitUntil = 0, devices = null, { trail = [], lastTrail } = saved;
  // Sources without an active rule count as checked: their old findings disappear.
  const found = [], errors = [], checked = [];
  try {
    if (!cfg.demo) { await getToken(cfg); config = usable(config, await missingScopes(cfg)); }
    checked.push(...STATES.filter((t) => !rules(t).length));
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
    if (rules('failure').length && (force || Date.now() - lastFailure >= FAILURES_EVERY_MS - 5000)) {
      const kinds = new Set(rules('failure').flatMap((r) => r.checks)), before = errors.length, data = {};
      for (const k of kinds) if (devices || !NEED_DEVICES.includes(k)) await step(CHECKS[k].label, async () => { data[k] = await FAILURE_SOURCES[k](cfg, memory.names); checked.push('failure:' + k); });
      found.push(...checkFailures(data, devices || [], config, Date.now()));
      if (errors.length === before && (devices || !NEED_DEVICES.some((k) => kinds.has(k)))) checked.push('failure');
      if (!waitUntil) lastFailure = Date.now();   // also after an error: a missing permission must not cause a full read every minute
    }
    // One copy of the audit log for two things: who changed an app or policy before it failed, and patterns over several entries.
    // Only if the rules already need the permission for the audit log.
    if ((rules('failure').length || rules('pattern').length) && scopesFor(config).includes('DeviceManagementApps.Read.All')) {
      if (force || !lastTrail || Date.now() - Date.parse(lastTrail) >= TRAIL_EVERY_MS - 5000) await step('Recent changes', async () => {
        const day = 864e5, from = new Date(lastTrail ? Math.max(Date.now() - CHANGE_DAYS * day, Date.parse(lastTrail) - 30 * 60000) : Date.now() - CHANGE_DAYS * day);
        const rows = changeRows(await graphAll(cfg, `deviceManagement/auditEvents?$filter=activityDateTime ge ${from.toISOString().slice(0, 19)}Z&$orderby=activityDateTime desc&$select=id,activityDateTime,activityType,activityResult,actor,resources&$top=100`));
        trail = [...new Map([...trail, ...rows].map((c) => [c.id, c])).values()].filter((c) => Date.parse(c.time) > Date.now() - KEEP_DAYS * day).sort((a, b) => Date.parse(a.time) - Date.parse(b.time)).slice(-5000);
        lastTrail = now;
      });
      if (rules('pattern').length && lastTrail) { found.push(...checkPatterns(trail, memory, config, Date.now())); checked.push('pattern'); }
    }
    if (rules('request').length) {
      const kinds = new Set(rules('request').flatMap((r) => r.requests)), before = errors.length, data = {};
      for (const k of kinds) await step({ approval: 'Approval requests', elevation: 'Elevation requests', security: 'Defender security tasks', health: 'Service health' }[k], async () => { data[k] = await graphAll(cfg, REQUEST_PATHS[k]); checked.push('request:' + k); });
      found.push(...checkRequests(data, config));
      if (errors.length === before) checked.push('request');
    }
    // Read the list again: something may have been dismissed in the meantime
    const current = (await local.get('findings')).findings || findings;
    const merged = mergeFindings(current, found, checked, config, baselined, now);
    addChanges(merged.list, trail);
    await step('Entra audit log', () => addAuthors(cfg, merged.list));
    status.error = errors.join(' ');
    if (!errors.length) status.lastOk = now;
    await local.set({ findings: merged.list, baselined: merged.baselined, memory, processed, lastAssign, lastConnect, lastFailure, waitUntil, trail, status, ...(lastTrail ? { lastTrail } : {}), ...(since ? { since } : {}) });
    await showFresh(cfg, merged.fresh.map((f) => merged.list.find((x) => x.id === f.id) || f));
  } catch (e) {
    if (e instanceof SignInNeeded) {
      status.signIn = e.message || 'Sign in again.';
      if (!(saved.status || {}).signIn && cfg.notify !== 'off') note('signin', 'The monitor is not signed in', 'Open the monitor and sign in. Nothing is checked until then.', true);
    } else status.error = e.message;
    await local.set({ status });
  } finally { running = false; await badge(); }
}

async function setAlarm() {
  const minutes = Math.max(1, Number((await settings()).config.interval) || 1), old = await chrome.alarms.get('poll');
  if (!old || old.periodInMinutes !== minutes) await chrome.alarms.create('poll', { periodInMinutes: minutes, delayInMinutes: 0.5 });
}
chrome.runtime.onInstalled.addListener(async (d) => { chrome.storage.local.remove(['changes', 'lastChange']); addMenu(); await setAlarm(); await badge(); if (d.reason === 'install') chrome.runtime.openOptionsPage(); });
chrome.runtime.onStartup.addListener(async () => { await setAlarm(); await badge(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'poll') poll(); });

// Right-click on selected text in the admin center, for example a device name. The extension sees only this text, and only after the click.
function addMenu() {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: 'find', title: 'Show findings for "%s"', contexts: ['selection'],
    // Many pages of the admin center are frames from portal.azure.net
    documentUrlPatterns: ['https://intune.microsoft.com/*', 'https://entra.microsoft.com/*', 'https://*.portal.azure.net/*'] }));
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'find' || !tab) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});   // first, directly after the click
  chrome.storage.session.set({ find: (info.selectionText || '').trim().slice(0, 100) });
});

const isOwnLink = (u) => /^https:\/\/(intune|entra)\.microsoft\.com\//.test(u || '');
// Uses the open admin center: the current tab first, then another one in the window. A new tab only if there is none.
async function openLink(url) {
  if (!isOwnLink(url)) return;
  const { origin, hash } = new URL(url);
  if (origin === 'https://intune.microsoft.com' && hash) {
    const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
    for (const t of tabs.sort((a, b) => b.active - a.active)) {
      // Only open.js answers, and it runs only in the admin center
      if (await chrome.tabs.sendMessage(t.id, { cmd: 'go', hash }, { frameId: 0 }).catch(() => false)) { await chrome.tabs.update(t.id, { active: true }); return; }
    }
  }
  await chrome.tabs.create({ url });
}
chrome.notifications.onClicked.addListener(async (id) => {
  const { findings = [] } = await local.get('findings');
  const f = findings.find((x) => x.id === id);
  await openLink(f && isOwnLink(f.link) ? f.link : 'https://intune.microsoft.com/');
  chrome.notifications.clear(id);
});

// The policies of a conflict side by side. Reads again, stores nothing.
async function compare(id) {
  const cfg = await settings(), found = conflictOf(await conflicts(cfg), id);
  if (!found) return null;
  const names = {};
  for (const p of found.policies) {
    try { p.body = p.catalog ? await graphAll(cfg, `deviceManagement/configurationPolicies/${p.id}/settings`) : await graph(cfg, `deviceManagement/deviceConfigurations/${p.id}`); }
    catch (e) { if (e.status === 429) throw e; p.error = e.status === 404 ? 'This policy type has no readable values in Graph here.' : e.message; }
  }
  const rows = compareValues(found.settings, found.policies), ids = rows.filter((r) => r.catalog).slice(0, 60).map((r) => r.setting);
  // The admin center shows names, the policy only has IDs
  for (const d of await batch(cfg, ids.map((x) => ({ method: 'GET', url: '/deviceManagement/configurationSettings/' + encodeURIComponent(x) })), true)) if (d) names[d.id] = { name: d.displayName, options: Object.fromEntries((d.options || []).map((o) => [o.itemId, o.displayName])) };
  return { ...found, policies: found.policies.map(({ body, ...p }) => p), time: new Date().toISOString(),
    rows: rows.map((r) => { const n = names[r.setting]; return n ? { ...r, name: n.name, values: r.values.map((v) => (v === null ? v : n.options[v] || v)) } : r; }) };
}

// New important findings for the message in the admin center (open.js shows it). Seen = closed there, or the side panel was open.
const bannerKey = (f) => f.id + '@' + f.time;   // a finding that is reported again has a new time
async function bannerList() {
  const { findings = [], bannerSeen = [] } = await local.get(['findings', 'bannerSeen']);
  return findings.filter((f) => f.state === 'open' && f.level === 'high' && Date.now() - Date.parse(f.time) < 864e5 && !bannerSeen.includes(bannerKey(f))).sort((a, b) => b.time.localeCompare(a.time));
}
async function bannerSeen() {
  const list = await bannerList();
  if (list.length) await local.set({ bannerSeen: [...((await local.get('bannerSeen')).bannerSeen || []), ...list.map(bannerKey)].slice(-500) });
}
const FROM_PORTAL = {
  async banner(arg, tab) {   // Chromium can report -1 as the window of a side panel
    const { banner, paused } = await settings(), list = banner === 'off' || paused ? [] : await bannerList();
    if (!list.length) return null;
    if ((await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).some((c) => c.windowId === tab.windowId || c.windowId < 0)) { await bannerSeen(); return null; }
    return { style: banner, id: list[0].id, title: list[0].title, text: list[0].text.slice(0, 200), more: list.length - 1 };
  },
  bannerClose: () => bannerSeen(),
  bannerDismiss: (id) => COMMANDS.dismiss([String(id)]),
  bannerRestore: (id) => COMMANDS.restore([String(id)])
};

const store = async (change) => local.set({ settings: { ...((await local.get('settings')).settings || {}), ...change } });
// The rules before each change, newest first. config null = the rules of the package.
const HISTORY = 10;
const history = async () => (await local.get('history')).history || [];
async function remember(text, findings, all) {
  const { config = null, baselined = [] } = await local.get(['config', 'baselined']);
  await local.set({ history: [{ text, time: new Date().toISOString(), config, findings, baselined, ...(all && { all }) }, ...await history()].slice(0, HISTORY) });
}
// chrome.storage sorts the keys of an object
const same = (a, b) => { const sort = (x) => (Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x); return JSON.stringify(sort(a)) === JSON.stringify(sort(b)); };

const COMMANDS = {
  async poll() { await recheck(); await setAlarm(); await poll(true); },
  async signIn() {
    const cfg = await settings();
    if (!cfg.tenantId || !cfg.clientId) throw new Error('Enter tenant ID and client ID in the settings first.');
    await signIn(cfg);
    chrome.notifications.clear('signin');
    await setAlarm();
    await poll();
  },
  async signOut() { await chrome.storage.session.remove('token'); await local.remove('account'); await local.set({ pickAccount: true }); await store({ paused: true }); await local.set({ status: {} }); await badge(); },
  // The panel or the admin center was opened: try the session of the browser again instead of waiting for the next check
  async wake() {
    const cfg = await settings(), { token } = await chrome.storage.session.get('token');
    if (!cfg.demo && !token && !(await local.get('pickAccount')).pickAccount) await poll();
  },
  async pause(on) { await store({ paused: !!on }); if (!on) await poll(); },
  async notify(value) { if (!Object.hasOwn(NOTIFY, value)) throw new Error('Unknown value.'); await store({ notify: value }); if (value === 'off') await clearNotes(); },
  async banner(value) { if (!Object.hasOwn(BANNER, value)) throw new Error('Unknown value.'); await store({ banner: value }); },
  async seen() { await bannerSeen(); },   // the side panel was opened
  async open(url) { await openLink(url); },
  async compare(id) { return compare(id); },
  async autoOpen(on) { await store({ autoOpen: !!on }); },
  async info() {
    const { config, ...s } = await settings(), { granted } = await local.get('granted');
    const [last] = await history();
    return { ...s, config: { ...config, banner: config.banner || s.banner }, undo: last ? { text: last.text, time: last.time } : null, missing: s.demo ? [] : await missingScopes({ config }), granted: granted || null, own: !!(await local.get('config')).config };
  },
  // The script ran, or an admin accepts the new permissions in the sign-in window
  async permit() { await recheck(); await signIn(await settings(), true); await local.set({ lastAssign: 0, lastConnect: 0, lastFailure: 0 }); await poll(); },
  // From the right-click menu. The list changes at once, without reading the tenant again.
  async level({ rule, key, level }) {
    while (running) await new Promise((r) => setTimeout(r, 200));
    const old = (await settings()).config, config = withLevel(old, rule, key, level), { findings = [], baselined = [] } = await local.get(['findings', 'baselined']);
    const p = problems(config);
    if (p.length) throw new Error(p.join(' '));
    const now = config.rules.find((r) => !old.rules.some((x) => x.id === r.id)) || config.rules.find((r) => r.id === rule);
    const type = old.rules.find((r) => r.id === rule).type, was = old.rules.find((r) => r.id === rule).level;
    if (was === level) return;
    const next = findings.filter((f) => stillChecked(f, config)).map((f) => { const c = checkOf(f, old); return c && c.key === key && c.rule.id === rule && now ? { ...f, level, rule: now.id } : f; });
    await remember(`${checkName(type, key)}: ${LEVELS[was]} to ${LEVELS[level] || 'Off'}`, touched(findings, next));
    await local.set({ config, findings: next, baselined: baselined.includes(rule) && now ? [...new Set([...baselined, now.id])] : baselined });
    await badge();
  },
  // Takes back the last change of the rules, up to HISTORY times. Without a read of the tenant for a single check.
  async undo() {
    while (running) await new Promise((r) => setTimeout(r, 200));
    const [last, ...rest] = await history(), { findings = [], baselined = [] } = await local.get(['findings', 'baselined']);
    if (!last) throw new Error('There is nothing to undo.');
    await (last.config ? local.set({ config: last.config }) : local.remove('config'));
    const { config } = await settings();
    await local.set({ history: rest, findings: putBack(findings, last.findings).filter((f) => stillChecked(f, config)), baselined: [...new Set([...baselined, ...last.baselined])], lastAssign: 0, lastConnect: 0, lastFailure: 0 });
    await setAlarm();
    if (last.all) await poll(); else await badge();
  },
  async connect(v) {
    const old = await settings();
    if (old.demo || (old.tenantId && old.tenantId !== v.tenantId)) { await COMMANDS.reset(); await local.remove(['memory', 'account']); }
    if (old.tenantId !== v.tenantId || old.clientId !== v.clientId) await local.remove(['granted', 'missing']);
    await recheck();
    await chrome.storage.session.remove('token');
    await store({ tenantId: v.tenantId, clientId: v.clientId, paused: false, demo: false });
    await COMMANDS.signIn();
  },
  async rules(config) {   // from the settings or a rule file, or null for the rules in the package
    config = current(config);
    if (config) { const p = problems(config); if (p.length) throw new Error(p.join(' ')); }
    while (running) await new Promise((r) => setTimeout(r, 200));   // a running check would write its times afterwards
    const { config: old = null, findings = [] } = await local.get(['config', 'findings']), now = config || (await packaged()).config, next = findings.filter((f) => stillChecked(f, now));
    if (!same(old, config)) await remember(config ? 'Rules saved in the settings' : 'Built-in rules', touched(findings, next), true);
    await (config ? local.set({ config }) : local.remove('config'));
    await local.set({ findings: next, lastAssign: 0, lastConnect: 0, lastFailure: 0 });
    await setAlarm();
    await poll();
  },
  async restore(ids) {
    const { findings = [] } = await local.get('findings');
    await local.set({ findings: findings.map((f) => ids.includes(f.id) && f.state === 'dismissed' ? { ...f, state: 'open' } : f) });
    await badge();
  },
  async dismiss(ids) {
    const { findings = [] } = await local.get('findings');
    await local.set({ findings: findings.map((f) => ids.includes(f.id) && f.state === 'open' ? { ...f, state: 'dismissed' } : f) });
    await badge();
  },
  // Demo and tenant never mix: findings and device names are cleared on every change
  async demo(on) {
    await COMMANDS.reset();
    await local.remove('memory');
    await store({ demo: !!on, paused: false });
    await setAlarm();
    await poll(true);
  },
  // Device names and owners stay: Graph no longer returns them after a wipe
  async reset() {
    while (running) await new Promise((r) => setTimeout(r, 200));   // a running check would write its result afterwards
    await local.remove(['findings', 'processed', 'since', 'status', 'lastAssign', 'lastConnect', 'lastFailure', 'waitUntil', 'baselined', 'trail', 'lastTrail']);
    await local.set({ history: (await history()).map((h) => ({ ...h, findings: [], baselined: [] })) });   // demo and tenant never mix
    await badge();
  }
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  // From open.js in the portal. No await before open(): the browser accepts it only directly after the click.
  if (m && m.cmd === 'openPanel' && sender.tab) { chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {}); return false; }
  if (m && m.cmd === 'portal' && sender.tab) { COMMANDS.wake(); return false; }
  if (m && Object.hasOwn(FROM_PORTAL, m.cmd) && sender.tab && sender.frameId === 0 && (sender.url || '').startsWith('https://intune.microsoft.com/')) {
    FROM_PORTAL[m.cmd](m.arg, sender.tab).then((data) => reply({ data }), () => reply({}));
    return true;
  }
  const fromExtension = (sender.url || '').startsWith(chrome.runtime.getURL(''));
  if (!m || !Object.hasOwn(COMMANDS, m.cmd) || !fromExtension) return false;
  COMMANDS[m.cmd](m.arg).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true;
});
