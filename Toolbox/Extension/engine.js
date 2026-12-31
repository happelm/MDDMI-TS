// Rule engine: data in, findings out. No browser API and no network here. The builder page uses the same file for its preview.

export const LEVELS = { high: 'Important', normal: 'Normal', quiet: 'List only' };
// Notifications of the operating system. The side panel and the number on the icon don't depend on it.
export const NOTIFY = { off: 'Off', high: 'Important only', all: 'Important and Normal' };
// Message in the Intune admin center for new findings with the level Important
export const BANNER = { bar: 'Bar at the top', card: 'Card at the bottom right', off: 'Off' };
export const RANK = { quiet: 0, normal: 1, high: 2 };

// Audit log activities. test = pattern on activityType ("Delete MobileApp", "assignDeviceHealthScript DeviceHealthScript").
const POLICY = '(DeviceConfiguration|DeviceManagementConfigurationPolicy|GroupPolicyConfiguration|DeviceManagementIntent|DeviceCompliancePolicy|DeviceManagementCompliancePolicy|WindowsQualityUpdateProfile|WindowsFeatureUpdateProfile|WindowsQualityUpdatePolicy|WindowsDriverUpdateProfile)';
const SCRIPT = '(DeviceManagementScript|DeviceShellScript|DeviceHealthScript|DeviceComplianceScript|DeviceCustomAttributeShellScript)';
const rx = (s) => new RegExp(s, 'i');
export const ACTIONS = {
  wipe: { group: 'Devices', label: 'Wipe', device: 'wiped', test: rx('^wipe ManagedDevice$') },
  retire: { group: 'Devices', label: 'Retire', device: 'retired', test: rx('^retire ManagedDevice$') },
  deleteDevice: { group: 'Devices', label: 'Delete device', device: 'deleted', test: rx('^delete ManagedDevice$') },
  freshStart: { group: 'Devices', label: 'Fresh Start', device: 'reset (Fresh Start)', test: rx('^cleanWindowsDevice ManagedDevice$') },
  runRemediation: { group: 'Devices', label: 'Run remediation', device: 'ran a remediation on', test: rx('^initiateOnDemandProactiveRemediation ManagedDevice$') },
  deleteAutopilot: { group: 'Devices', label: 'Delete Autopilot device', verb: 'deleted the Autopilot device', test: rx('^DeleteWindowsAutopilotDeviceIdentity ') },
  createPolicy: { group: 'Policies', label: 'Create policy', verb: 'created', test: rx(`^create ${POLICY}$`) },
  changePolicy: { group: 'Policies', label: 'Change policy', verb: 'changed', test: rx(`^(patch|update) ${POLICY}$`) },
  deletePolicy: { group: 'Policies', label: 'Delete policy', verb: 'deleted', test: rx(`^(delete ${POLICY}|DeleteAppProtection ManagedAppPolicy)$`) },
  createApp: { group: 'Apps', label: 'Create app', verb: 'created the app', test: rx('^create MobileApp$') },
  changeApp: { group: 'Apps', label: 'Change app', verb: 'changed the app', test: rx('^(patch|update) MobileApp$') },
  deleteApp: { group: 'Apps', label: 'Delete app', verb: 'deleted the app', test: rx('^delete MobileApp$') },
  createScript: { group: 'Scripts', label: 'Create script', verb: 'created the script', test: rx(`^create${SCRIPT} `) },
  changeScript: { group: 'Scripts', label: 'Change script', verb: 'changed the script', test: rx(`^patch${SCRIPT} `) },
  deleteScript: { group: 'Scripts', label: 'Delete script', verb: 'deleted the script', test: rx(`^delete${SCRIPT} `) },
  assignment: { group: 'Tenant', label: 'Change an assignment', verb: 'changed the assignment of', test: rx(`(Assignment(sAsync)?\\b|^assign${SCRIPT} )`) , not: rx('RoleAssignment|OperationApprovalPolicy') },
  roles: { group: 'Tenant', label: 'Change roles or scope tags', verb: 'changed the role object', test: rx('(RoleAssignment|RoleDefinition|RoleScopeTag)') },
  approval: { group: 'Tenant', label: 'Change an access policy (Multi Admin Approval)', verb: 'changed the access policy', test: rx('OperationApprovalPolicy') }
};
export const isAction = (key, type) => ACTIONS[key].test.test(type) && !(ACTIONS[key].not && ACTIONS[key].not.test(type));

export const CONDITIONS = {
  noncompliant: { label: 'is noncompliant', text: () => 'Compliance state: noncompliant.', test: (d) => d.complianceState === 'noncompliant' },
  noSync: { label: 'has not synced for … hours', unit: 'hours', value: 72, text: (d) => `Last sync: ${(d.lastSyncDateTime || '').slice(0, 16).replace('T', ' ')} UTC.`, test: (d, v, now) => now - Date.parse(d.lastSyncDateTime) > v * 36e5 },
  notEncrypted: { label: 'is not encrypted', text: () => 'Intune reports the device as not encrypted.', test: (d) => d.isEncrypted === false },
  lowDisk: { label: 'has less than … GB free', unit: 'GB', value: 10, text: (d) => `Free: ${(d.freeStorageSpaceInBytes / 2 ** 30).toFixed(1)} GB.`,
    // 0 = no inventory value (Android and others), so it is not a finding
    test: (d, v) => d.freeStorageSpaceInBytes > 0 && d.freeStorageSpaceInBytes < v * 2 ** 30 },
  noUser: { label: 'has no primary user', text: () => 'No primary user in Intune.', test: (d) => !d.userPrincipalName },
  enrolled: { label: 'is newly enrolled (last 24 hours)', text: (d) => `Enrolled: ${(d.enrolledDateTime || '').slice(0, 16).replace('T', ' ')} UTC.`, test: (d, v, now) => now - Date.parse(d.enrolledDateTime) < 864e5 }
};
export const OBJECTS = { policy: 'configuration policies', ring: 'update rings', compliance: 'compliance policies', app: 'apps', script: 'scripts and remediations' };
export const TARGETS = { allDevices: 'All devices', allUsers: 'All users', foreign: 'a group with another number', other: 'a group without a number', any: 'anything', group: 'a group named' };
// scope = delegated permission from the Graph reference
const SERVICE = 'DeviceManagementServiceConfig.Read.All', CONFIGURATION = 'DeviceManagementConfiguration.Read.All';
export const CONNECTORS = {
  apns: { label: 'Apple MDM push certificate', scope: SERVICE },
  vpp: { label: 'Apple VPP tokens', scope: SERVICE },
  ade: { label: 'Apple ADE tokens', scope: SERVICE },
  play: { label: 'Managed Google Play', scope: CONFIGURATION },
  mtd: { label: 'Mobile Threat Defense', scope: SERVICE },
  autopilot: { label: 'Windows Autopilot sync', scope: SERVICE },
  appCreds: { label: 'Secrets and certificates of app registrations', scope: 'Application.Read.All' }
};
export const REQUESTS = {
  approval: { label: 'Multi Admin Approval request is waiting', scope: CONFIGURATION },
  elevation: { label: 'EPM elevation request is waiting', scope: CONFIGURATION },
  security: { label: 'Defender security task is open', scope: 'DeviceManagementApps.Read.All' },
  health: { label: 'Microsoft reports an open Intune issue', scope: 'ServiceHealth.Read.All' }
};
// Failures that Intune only shows in reports. Each check has a tab in the side panel.
const DEVICES = 'DeviceManagementManagedDevices.Read.All', SCRIPTS = 'DeviceManagementScripts.Read.All';
export const CHECKS = {
  apps: { group: 'Apps', tab: 'apps', label: 'App installation failed', scopes: ['DeviceManagementApps.Read.All', CONFIGURATION] },
  policies: { group: 'Policies', tab: 'policies', label: 'Configuration policy with errors', scopes: [CONFIGURATION] },
  conflicts: { group: 'Policies', tab: 'policies', label: 'Configuration policy in conflict', scopes: [CONFIGURATION] },
  compliance: { group: 'Policies', tab: 'policies', label: 'Compliance policy not met', scopes: [CONFIGURATION] },
  autopilot: { group: 'Devices', tab: 'devices', label: 'Autopilot deployment failed', scopes: [DEVICES] },
  remediations: { group: 'Devices', tab: 'devices', label: 'Remediation does not help', scopes: [SCRIPTS] },
  scripts: { group: 'Devices', tab: 'devices', label: 'Platform script failed', scopes: [SCRIPTS] },
  actions: { group: 'Devices', tab: 'devices', label: 'Remote action failed or waits for more than a day', scopes: [DEVICES] },
  stale: { group: 'Devices', tab: 'devices', label: 'Device without contact', scopes: [DEVICES] },
  defender: { group: 'Security', tab: 'security', label: 'Defender is off or outdated', scopes: [DEVICES, CONFIGURATION] },
  malware: { group: 'Security', tab: 'security', label: 'Active malware', scopes: [DEVICES, CONFIGURATION] },
  laps: { group: 'Security', tab: 'security', label: 'LAPS password is overdue', scopes: [DEVICES, 'DeviceLocalCredential.ReadBasic.All'] },
  bitlocker: { group: 'Security', tab: 'security', label: 'BitLocker recovery key is missing in Entra ID', scopes: [DEVICES, 'BitlockerKey.ReadBasic.All'] }
};
// Conclusions from several audit log entries: things that a single line does not show
export const PATTERNS = {
  burst: { label: 'One account wipes or deletes many things in a short time' },
  fleet: { label: 'Something new goes to All devices or All users without a group first' },
  short: { label: 'Something was assigned and removed again within a day' },
  unassigned: { label: 'Something new is still not assigned after a day' },
  overwrite: { label: 'Two accounts change the same object within a day' },
  repeat: { label: 'One account repeats the same action on one device' }
};
export const TABS = { apps: 'Apps', policies: 'Policies', devices: 'Devices', security: 'Security', service: 'Service', changes: 'Changes' };
export function tabOf(f) {
  if (f.source === 'failure') return CHECKS[f.id.split(':')[1]]?.tab || 'devices';
  if (f.source === 'connector' || f.source === 'request') return 'service';
  if (f.source === 'assignment') return 'policies';
  if (f.source === 'pattern') return 'changes';
  if (f.source === 'audit') return { devices: 'devices', scripts: 'devices', policies: 'policies', apps: 'apps' }[f.area] || 'service';
  return 'devices';
}
// Every rule type except audit describes a state: a finding is resolved when the problem is gone.
export const STATES = ['group', 'assignment', 'device', 'connector', 'request', 'failure', 'pattern'];
export const PLATFORMS = ['Windows', 'iOS', 'Android', 'macOS', 'Linux'];

/* ---------- names and numbers ---------- */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const list = (text) => String(text || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
// "CL3*, KIOSK-*" -> test function. Case is ignored, * stands for any text.
export function wildcard(text) {
  const all = list(text).map((p) => new RegExp('^' + p.split('*').map(esc).join('.*') + '$', 'i'));
  return (s) => all.some((r) => r.test(s || ''));
}
export function numbering(config) {
  const p = list(config.prefixes).map(esc).join('|');
  if (!p) return { of: () => null, user: () => null };
  const any = new RegExp(`(?:^|[^a-z])(?:${p})[\\s_-]*0*(\\d+)`, 'i');
  const upn = new RegExp(`^(?:[0-9a-f]{32})?(?:${p})0*(\\d+)@`, 'i');   // Intune puts 32 hex characters in front of the UPN of a deleted user
  const get = (r) => (s) => { const m = r.exec(s || ''); return m ? Number(m[1]) : null; };
  return { of: get(any), user: get(upn) };
}
// "Student{N}Devices" -> matcher with number. Text before the first {N} or * is the filter for Graph.
export function groupPattern(text) {
  const t = (text || '').trim();
  const r = new RegExp('^' + t.split(/(\{N\}|\*)/i).map((x) => (/^\{N\}$/i.test(x) ? '0*(\\d+)' : x === '*' ? '.*' : esc(x))).join('') + '$', 'i');
  return { start: t.split(/\{N\}|\*/i)[0], numbered: /\{N\}/i.test(t), match: (s) => { const m = r.exec(s || ''); return m ? { number: m[1] === undefined ? null : Number(m[1]) } : null; } };
}
export const shortUser = (upn) => (upn || '').split('@')[0].replace(/^[0-9a-f]{32}(?=.)/i, '') || 'unknown user';
const real = (v) => (v && v !== '<null>' ? v : '');
const groupLink = (id) => 'https://entra.microsoft.com/#view/Microsoft_AAD_IAM/GroupDetailsMenuBlade/~/Members/groupId/' + encodeURIComponent(id);
export const deviceLink = (id) => 'https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/overview/mdmDeviceId/' + encodeURIComponent(id);
const appLink = (id) => 'https://intune.microsoft.com/#view/Microsoft_Intune_Apps/SettingsMenu/~/0/appId/' + encodeURIComponent(id);
const active = (config, type) => config.rules.filter((r) => r.on && r.type === type);
const note = (rule) => (rule.note ? ' ' + rule.note.trim() : '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const usesNumbers = (r) => r.actor === 'numbered' || r.object === 'foreign' || r.object === 'unnumbered' || r.owner === 'numbered' || r.condition === 'number' || (r.targets || []).includes('foreign');

// Several rules can hit the same thing: one finding, the highest level wins.
function collect(items) {
  const byId = new Map();
  for (const f of items) { const old = byId.get(f.id); if (!old || RANK[f.level] > RANK[old.level]) byId.set(f.id, f); }
  return [...byId.values()];
}

/* ---------- audit log ---------- */
// Deleted settings catalog policies carry the name only as old value of "Name".
export function objectName(res, names) {
  const shown = real(res.displayName);
  if (shown) return shown;
  const p = (res.modifiedProperties || []).find((x) => /^(Name|DisplayName)$/i.test(x.displayName || '') && real(x.oldValue));
  return p ? p.oldValue : (names[res.resourceId] || '');
}
/* memory = { names: {resourceId: name}, creators: {resourceId: number}, devices: {intuneId: {name, upn}} }; names and creators are updated. */
export function checkAudit(events, memory, config) {
  const num = numbering(config), ignored = wildcard(config.ignoreActors), out = [], rules = active(config, 'audit');
  for (const e of [...events].sort((a, b) => a.activityDateTime.localeCompare(b.activityDateTime))) {
    const res = (e.resources || [])[0];
    if (!res) continue;
    const type = e.activityType || '';
    const actor = (e.actor && (e.actor.userPrincipalName || e.actor.applicationDisplayName)) || '';
    const who = num.user(actor);
    const key = Object.keys(ACTIONS).find((k) => isAction(k, type));
    const isDevice = / ManagedDevice$/i.test(type);
    let name;
    if (isDevice) {
      const dev = memory.devices[res.resourceId];
      const shown = real(res.displayName);   // wipe and retire write only the action here
      name = dev ? dev.name : shown && !type.toLowerCase().startsWith(shown.toLowerCase() + ' ') ? shown : '';
    } else {
      name = objectName(res, memory.names);
      if (name && res.resourceId) memory.names[res.resourceId] = name;
      if (/^create/.test(key || '') && who !== null && res.resourceId) memory.creators[res.resourceId] = who;
    }
    if (!key || ignored(actor) || (e.activityResult && !/^success$/i.test(e.activityResult))) continue;
    const dev = isDevice ? memory.devices[res.resourceId] : null;
    const owner = dev ? num.user(dev.upn) : num.of(name);
    const mine = who !== null && (owner === who || (!isDevice && memory.creators[res.resourceId] === who && !/^create/.test(key)));
    for (const r of rules) {
      if (!r.actions.includes(key)) continue;
      if (r.actor === 'numbered' && who === null) continue;
      if (r.actor === 'named' && !wildcard(r.actorValue)(actor)) continue;
      if (r.actor === 'notNamed' && wildcard(r.actorValue)(actor)) continue;
      if (r.object === 'foreign' && (who === null || mine)) continue;
      if (r.object === 'unnumbered' && (!name || owner !== null)) continue;
      if (r.object === 'named' && !wildcard(r.objectValue)(name)) continue;
      const a = ACTIONS[key];
      // A device the extension never saw: whose it was is unknown, so it is not called important
      const unsure = r.object === 'foreign' && isDevice && !dev;
      const detail = unsure ? `Owner unknown: the device was gone before the first check. The audit log has only the ID ${res.resourceId}.`
        : dev ? `Primary user ${dev.upn ? shortUser(dev.upn) : 'none'}.`
        : !name ? `The audit log carries no name, only the ID ${res.resourceId}.`
        : r.object === 'foreign' ? (owner !== null ? `It belongs to number ${owner}.` : 'It carries no number, maybe an object of the admin.')
        : `${type}.`;
      out.push({ id: 'audit:' + e.id, source: 'audit', rule: r.id, level: unsure && r.level === 'high' ? 'normal' : r.level, time: e.activityDateTime, link: '', who: shortUser(actor), area: a.group.toLowerCase(),
        title: `${shortUser(actor)} ${a.device || a.verb} ${isDevice ? name || 'an unknown device' : name ? `"${name}"` : 'an object without a name'}`, text: detail + note(r) });
    }
  }
  return collect(out);
}

/* ---------- group members ---------- */
/* groups = [{id, displayName, members: [{id, deviceId, displayName}]}], devices = managedDevices */
export function checkGroups(groups, devices, config) {
  const num = numbering(config), out = [];
  const byEntraId = {};
  for (const d of [...devices].sort((a, b) => (a.lastSyncDateTime || '').localeCompare(b.lastSyncDateTime || ''))) if (d.azureADDeviceId) byEntraId[d.azureADDeviceId.toLowerCase()] = d;
  for (const r of active(config, 'group')) {
    const pattern = groupPattern(r.groups);
    for (const g of groups) {
      const hit = pattern.match(g.displayName);
      if (!hit) continue;
      const number = hit.number ?? num.of(g.displayName);
      for (const m of g.members || []) {
        const dev = byEntraId[(m.deviceId || '').toLowerCase()];
        const name = (dev && dev.deviceName) || m.displayName || 'device without a name';
        let title, text;
        if (r.condition === 'number') {
          if (!dev || !dev.userPrincipalName || num.user(dev.userPrincipalName) === number) continue;   // no Intune device or no primary user yet: unknown, not wrong
          title = `Foreign device ${name} in ${g.displayName}`;
          text = `Primary user ${shortUser(dev.userPrincipalName)}. The device gets all policies and apps of this group.`;
        } else if (r.condition === 'named') {
          if (!wildcard(r.value)(name)) continue;
          title = `${name} is in ${g.displayName}`; text = 'This device must not be in the group.';
        } else if (r.condition === 'notNamed') {
          if (wildcard(r.value)(name)) continue;
          title = `${name} is in ${g.displayName}`; text = `The name does not match ${r.value}.`;
        } else {
          if (dev) continue;
          title = `${name} in ${g.displayName} is not in Intune`; text = 'The Entra device has no Intune device.';
        }
        out.push({ id: `group:${g.id}:${m.id}`, source: 'group', rule: r.id, level: r.level, title, text: text + note(r), link: groupLink(g.id), who: dev && dev.userPrincipalName ? shortUser(dev.userPrincipalName) : '', groupId: g.id, memberId: m.id });
      }
    }
  }
  return collect(out);
}

/* ---------- assignments ---------- */
/* objects = [{id, name, kind: policy|ring|compliance|app|script, assignments}], groupNames = {groupId: displayName} */
export function checkAssignments(objects, groupNames, creators, config) {
  const num = numbering(config), out = [];
  const KIND = { policy: 'Configuration policy', ring: 'Update ring', compliance: 'Compliance policy', app: 'App', script: 'Script' };
  for (const r of active(config, 'assignment')) {
    for (const o of objects) {
      if (!r.objects.includes(o.kind)) continue;
      const number = num.of(o.name) ?? creators[o.id] ?? null;
      if (r.owner === 'numbered' && number === null) continue;
      if (r.owner === 'named' && !wildcard(r.ownerValue)(o.name)) continue;
      const add = (key, where, why) => out.push({ id: `assign:${o.id}:${key}`, source: 'assignment', rule: r.id, level: r.level, title: `"${o.name}" is assigned to ${where}`, text: `${KIND[o.kind]}. ${why}`.trim() + note(r), link: '' });
      for (const a of o.assignments || []) {
        const t = a.target || {}, type = t['@odata.type'] || '';
        if (/exclusion/i.test(type)) continue;
        const isDevices = /allDevicesAssignmentTarget/i.test(type), isUsers = /allLicensedUsersAssignmentTarget/i.test(type);
        const gName = isDevices || isUsers ? '' : groupNames[t.groupId] || '';
        const where = isDevices ? 'All devices' : isUsers ? 'All users' : gName || 'the group ' + t.groupId;
        const key = isDevices ? 'allDevices' : isUsers ? 'allUsers' : t.groupId;
        if (isDevices && r.targets.includes('allDevices')) add(key, where, 'It reaches every device in the tenant.');
        else if (isUsers && r.targets.includes('allUsers')) add(key, where, 'It reaches every user in the tenant.');
        else if (gName && r.targets.includes('foreign') && number !== null && num.of(gName) !== null && num.of(gName) !== number) add(key, where, `The object belongs to number ${number}, the group to number ${num.of(gName)}.`);
        else if (gName && r.targets.includes('other') && number !== null && num.of(gName) === null) add(key, where, `The object belongs to number ${number}, the group has no number.`);
        else if (gName && r.targets.includes('group') && wildcard(r.targetValue)(gName)) add(key, where, '');
        else if (r.targets.includes('any')) add(key, where, '');
      }
    }
  }
  return collect(out);
}

/* ---------- device state ---------- */
export function checkDevices(devices, config, now) {
  const out = [];
  for (const r of active(config, 'device')) {
    const c = CONDITIONS[r.condition], name = wildcard(r.names || '*');
    for (const d of devices) {
      if (r.platforms.length && !r.platforms.some((p) => (d.operatingSystem || '').toLowerCase().startsWith(p.toLowerCase()))) continue;
      if (!name(d.deviceName) || !c.test(d, Number(r.value) || 0, now)) continue;
      out.push({ id: `device:${r.condition}:${d.id}`, source: 'device', rule: r.id, level: r.level, title: `${d.deviceName} ${c.label.replace('…', r.value)}`,
        text: `${c.text(d)} Primary user ${d.userPrincipalName ? shortUser(d.userPrincipalName) : 'none'}.` + note(r), link: deviceLink(d.id), who: d.userPrincipalName ? shortUser(d.userPrincipalName) : '' });
    }
  }
  return collect(out);
}

/* ---------- connectors, tokens, certificates ---------- */
const DAY = 864e5;
const MDE = 'fc780465-2017-40d4-a0c5-307022471b92';   // Microsoft Defender for Endpoint; Graph returns only the partner ID
// Graph answer -> rows {kind, id, name, info, expires, sync, bad: [...]}. A date before 2000 means "never".
export function connectorRows(kind, body) {
  const date = (v) => (v && Date.parse(v) > Date.UTC(2000, 0, 1) ? v : '');
  const items = body ? (Array.isArray(body.value) ? body.value : [body.value || body]) : [], rows = [];
  const add = (o, name, more) => rows.push({ kind, id: o.id || kind, name, info: '', expires: '', sync: '', bad: [], ...more });
  for (const o of items) {
    if (kind === 'apns' && date(o.expirationDateTime)) add(o, CONNECTORS.apns.label, { expires: o.expirationDateTime, info: `${o.appleIdentifier ? `Apple Account ${o.appleIdentifier}. ` : ''}Renew it with the same Apple Account.` });
    if (kind === 'vpp') add(o, `VPP token "${o.displayName || o.organizationName || o.id}"`, { expires: date(o.expirationDateTime), sync: date(o.lastSyncDateTime),
      bad: [o.state && !['valid', 'expired'].includes(o.state) && 'state ' + o.state, o.lastSyncStatus === 'failed' && 'the last sync failed'] });
    if (kind === 'ade') add(o, `ADE token "${o.tokenName || o.id}"`, { expires: date(o.tokenExpirationDateTime), sync: date(o.lastSuccessfulSyncDateTime), failed: o.lastSyncErrorCode ? `Error code ${o.lastSyncErrorCode} of the last sync with Apple. Check in Apple Business Manager if new terms and conditions wait for an administrator and if the token is still valid.` : '' });
    // No sync age here: a healthy binding can show an app sync that is more than a week old
    if (kind === 'play' && o.bindStatus && o.bindStatus !== 'notBound') add(o, CONNECTORS.play.label, { bad: [o.bindStatus !== 'boundAndValidated' && 'binding ' + o.bindStatus, o.lastAppSyncStatus && !['success', 'none'].includes(o.lastAppSyncStatus) && 'app sync ' + o.lastAppSyncStatus] });
    if (kind === 'mtd' && !['unavailable', 'available', 'notSetUp'].includes(o.partnerState)) add(o, o.id === MDE ? 'Connector for Microsoft Defender for Endpoint' : `Mobile Threat Defense connector ${o.partnerDisplayName || o.id}`, { sync: date(o.lastHeartbeatDateTime), bad: [o.partnerState !== 'enabled' && 'state ' + o.partnerState] });
    if (kind === 'autopilot') add(o, 'Windows Autopilot', { sync: date(o.lastSyncDateTime), bad: [o.syncStatus === 'failed' && 'the last sync failed'] });
    if (kind === 'appCreds') {
      const all = [...(o.passwordCredentials || []).map((c) => ['secret', c]), ...(o.keyCredentials || []).map((c) => ['certificate', c])].filter(([, c]) => date(c.endDateTime));
      const last = all.map(([, c]) => c.endDateTime).sort((a, b) => Date.parse(a) - Date.parse(b)).pop();
      for (const [what, c] of all) add({ id: `${o.id}:${c.keyId}` }, `The ${what}${c.displayName ? ` "${c.displayName}"` : ''} of the app "${o.displayName}"`, { app: o.displayName, expires: c.endDateTime, newer: Date.parse(last) > Date.parse(c.endDateTime) ? last : '' });
    }
  }
  return rows.map((r) => ({ ...r, bad: r.bad.filter(Boolean) }));
}
const days = (n) => (n === 1 ? '1 day' : n + ' days');
export function checkConnectors(rows, config, now) {
  const out = [];
  for (const r of active(config, 'connector')) {
    for (const c of rows) {
      if (!r.connectors.includes(c.kind) || (c.kind === 'appCreds' && !wildcard(r.names || '*')(c.app))) continue;
      const add = (key, title, text, stage) => out.push({ id: `connector:${c.kind}:${c.id}:${key}`, source: 'connector', rule: r.id, level: r.level, title: `${c.name} ${title}`, text: [text, c.info].filter(Boolean).join(' ') + note(r), link: '', ...(stage ? { stage } : {}) });
      if (c.expires) {
        const left = (Date.parse(c.expires) - now) / DAY, on = `Expiry date ${c.expires.slice(0, 10)}.`;
        // App credentials: an old one is not a problem when a newer one is valid, or when it has been dead for a month
        const old = c.kind === 'appCreds' && (left < -30 || (c.newer && Date.parse(c.newer) > now));
        if (left <= 0) { if (!old) add('expiry', 'has expired', on, 3); }
        else if (left <= Number(r.expireDays)) add('expiry', `expires in ${left < 1 ? 'less than 1 day' : days(Math.floor(left))}`, on + (c.newer ? ` The app has another one that is valid until ${c.newer.slice(0, 10)}.` : ''), left <= 7 ? 2 : left <= 30 ? 1.5 : 1);
      }
      const age = c.sync ? (now - Date.parse(c.sync)) / DAY : 0;
      if (Number(r.syncDays) > 0 && age >= Number(r.syncDays)) add('sync', `had no contact for ${days(Math.floor(age))}`, `Last successful contact ${c.sync.slice(0, 16).replace('T', ' ')} UTC.`);
      // A failed sync and the expiry date belong together: both are often solved with a new token
      const facts = [c.sync && `Last successful sync ${c.sync.slice(0, 16).replace('T', ' ')} UTC.`, c.expires && Date.parse(c.expires) > now && `Expires in ${days(Math.floor((Date.parse(c.expires) - now) / DAY))} (${c.expires.slice(0, 10)}).`].filter(Boolean).join(' ');
      if (c.failed) add('state', 'failed to sync', [c.failed, facts].filter(Boolean).join(' '));
      else if (c.bad.length) add('state', 'has a problem', [cap(c.bad.join(', ')) + '.', facts].filter(Boolean).join(' '));
    }
  }
  return collect(out);
}

/* ---------- waiting requests and service health ---------- */
/* data = {approval: [...], elevation: [...], security: [...], health: [...]} as returned by Graph */
export function checkRequests(data, config, now = Date.now()) {
  const out = [], until = (t) => (t ? ` It ends ${t.slice(0, 16).replace('T', ' ')} UTC.` : ''), why = (t) => (t ? `Reason: ${t.trim()}.` : 'No reason given.');
  for (const r of active(config, 'request')) {
    const add = (kind, o, time, title, text, who) => out.push({ id: `request:${kind}:${o.id}`, source: 'request', rule: r.id, level: r.level, time, title, text: text + note(r), link: '', who: who ? shortUser(who) : '' });
    if (r.requests.includes('approval')) for (const o of data.approval || []) {
      const u = (o.requestor && o.requestor.user) || {}, app = (o.requestor && o.requestor.application) || {};
      if (o.status === 'needsApproval') add('approval', o, o.requestDateTime, `${u.Upn || u.displayName ? shortUser(u.Upn || u.displayName) : app.displayName || 'Someone'} waits for approval: ${(o.payloadOperation || 'change').toLowerCase()} "${o.payloadName || o.id}"`, why(o.requestJustification) + until(o.expirationDateTime), u.Upn || u.displayName);
    }
    if (r.requests.includes('elevation')) for (const o of data.elevation || []) {
      if (o.status === 'pending') add('elevation', o, o.requestCreatedDateTime, `${shortUser(o.requestedByUserPrincipalName)} asks to run ${(o.applicationDetail && o.applicationDetail.fileName) || 'a file'} elevated`, why(o.requestJustification) + until(o.requestExpiryDateTime), o.requestedByUserPrincipalName);
    }
    if (r.requests.includes('security')) for (const o of data.security || []) {
      if (o.status !== 'pending' && o.status !== 'active') continue;
      const n = o.managedDeviceCount, text = [o.status === 'pending' ? 'Not accepted yet.' : 'Accepted, but not completed.'];
      if (o.priority === 'high') text.push('High priority.');
      if (n > 0) text.push(`${n} vulnerable device${n === 1 ? '' : 's'}.`);
      if (o.dueDateTime && !o.dueDateTime.startsWith('0001')) text.push(`${Date.parse(o.dueDateTime) < now ? 'Overdue since' : 'Due'} ${o.dueDateTime.slice(0, 10)}.`);
      if (o.creatorNotes && o.creatorNotes.trim()) text.push(`Note: ${o.creatorNotes.trim()}`);
      add('security', o, o.createdDateTime, `Defender security task: ${o.displayName || o.appName || o.id}`, text.join(' '), o.creator);
    }
    if (r.requests.includes('health')) for (const o of data.health || []) {
      if (!o.isResolved) add('health', o, o.startDateTime, `Intune ${o.classification === 'incident' ? 'incident' : 'advisory'} ${o.id}: ${o.title}`, (o.impactDescription || '').trim());
    }
  }
  return collect(out);
}

/* ---------- failures from the Intune reports ---------- */
// Report answer {Schema: [{Column}], Values: [[...]]} -> [{column: value}]. Inside $batch the answer is Base64.
export function table(body) {
  const b = typeof body === 'string' ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)))) : body || {};
  const names = (b.Schema || []).map((c) => c.Column);
  return (b.Values || []).map((v) => Object.fromEntries(names.map((n, i) => [n, v[i]])));
}
const utc = (t) => (!t || t.startsWith('0001') ? '' : /(Z|[+-]\d\d:\d\d)$/.test(t) ? t : t + 'Z');   // report times are UTC without a suffix
const firstLine = (t) => { const s = (t || '').trim().split(/\r?\n/)[0].trim(); return s.length > 160 ? s.slice(0, 159) + '…' : s; };
const dot = (t) => (!t || /[.!?…]$/.test(t) ? t : t + '.');
const on = (n) => (n === 1 ? '1 device' : n + ' devices');
// A device has one row per user and one for the system: the newest one counts
function perDevice(rows) {
  const m = new Map();
  for (const r of rows) { const old = m.get(r.id); if (!old || r.time > old.time) m.set(r.id, { ...r, user: r.user || (old && old.user) || '' }); else if (!old.user) old.user = r.user; }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
// "0x…: reason." of most devices; the others keep their own reason in the device list
function commonReason(devices) {
  const n = new Map();
  for (const d of devices) if (d.detail) n.set(d.detail, (n.get(d.detail) || 0) + 1);
  const [top] = [...n].sort((a, b) => b[1] - a[1]);
  return top ? dot(top[0]) + (n.size > 1 ? ` ${top[1]} of ${devices.length} devices, the others have another reason.` : '') : '';
}
const IN_CONFLICT = 6;   // complianceStatus in Graph
const newest = (devices) => devices.reduce((t, d) => (d.time > t ? d.time : t), '');
const REMOTE = { factoryReset: 'Wipe', removeCompanyData: 'Retire', delete: 'Delete', automaticRedeployment: 'Autopilot Reset', cleanWindowsDevice: 'Fresh Start', initiateOnDemandProactiveRemediation: 'Run remediation', rebootNow: 'Restart', syncDevice: 'Sync', locateDevice: 'Locate device', rotateLocalAdminPassword: 'Rotate local admin password', rotateBitLockerKeys: 'BitLocker key rotation', resetPasscode: 'Reset passcode', remoteLock: 'Remote lock' };
// Device actions that people repeat when something does not arrive
const REPEATED = { syncdevice: 'Sync', initiateondemandproactiveremediation: 'Run remediation', rebootnow: 'Restart', rotatelocaladminpassword: 'Rotate local admin password', rotatebitlockerkeys: 'BitLocker key rotation' };
const words = (s) => cap(s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
const device = (d, more) => ({ id: d.id, name: d.deviceName || d.id, user: d.userPrincipalName || '', time: '', ...more });

/* One reader per check: Graph answer -> [{key, title, text, count, time, devices, link}].
   ctx = { devices: managedDevices, days, now }. Reports keep devices for a while after a wipe, so security findings need a device that still exists. */
const READ = {
  apps: (data) => data.map(({ row, rows }) => {
    const devices = perDevice(rows.filter((r) => r.InstallState === 2).map((r) => ({ id: r.DeviceId, name: r.DeviceName || r.DeviceId, user: r.UserPrincipalName, time: utc(r.LastModifiedDateTime), detail: [r.HexErrorCode, r.AppInstallStateDetails_loc].filter(Boolean).join(': ') })));
    return { key: row.ApplicationId, title: `"${row.DisplayName}" fails on ${on(row.FailedDeviceCount)}`, text: commonReason(devices) || 'Intune reports no reason.', count: row.FailedDeviceCount, devices, link: appLink(row.ApplicationId) };
  }),
  policies: (data) => policyItems(data, 'NumberOfNonCompliantOrErrorDevices', /^(error|noncompliant)$/i, 'has errors on'),
  conflicts: (data) => conflictItems(data).map(({ mine, partners, near, ...i }) => {
    const quoted = (list) => list.map((o) => `"${o.name}"`).join(', ');
    const lines = mine.slice(0, 3).map((s) => { const others = partners.filter((o) => o.ids.has(s.id)).slice(0, 3); return `${s.name}${s.path ? ` (${s.path})` : ''}${others.length ? `, also in conflict in ${quoted(others)}` : ''}`; });
    const related = (partners.length ? partners : near).slice(0, 3);
    const text = [i.text, lines.length ? `${mine.length === 1 ? 'Setting' : `${mine.length} settings`} in conflict: ${lines.join('; ')}${mine.length > 3 ? ' and more' : ''}.` : 'Another policy sets the same setting to another value.',
      !partners.length && related.length ? `Also in conflict on the same devices: ${quoted(related)}.` : ''].filter(Boolean).join(' ');
    return { ...i, text, ...(related.length ? { related: related.map((o) => ({ id: o.key, name: o.name })) } : {}) };
  }),
  compliance: (data) => policyItems(data, 'NumberOfNonCompliantOrErrorDevices', /^(error|noncompliant)$/i, 'is not met by'),
  autopilot: (data, ctx) => {
    const step = (e) => (e.deviceSetupStatus === 'failure' ? 'Device setup failed' : e.accountSetupStatus === 'failure' ? 'Account setup failed' : 'Deployment failed');
    // Until the device has its final name, Graph shows an ID as name
    const rows = data.filter((e) => ctx.now - Date.parse(e.deploymentEndDateTime || e.eventDateTime) < ctx.days * DAY)
      .map((e) => ({ id: e.deviceId || e.id, name: e.managedDeviceName && e.managedDeviceName !== e.deviceId ? e.managedDeviceName : 'Serial number ' + (e.deviceSerialNumber || 'unknown'), user: e.userPrincipalName, time: utc(e.deploymentEndDateTime || e.eventDateTime), detail: step(e) + (e.windows10EnrollmentCompletionPageConfigurationDisplayName ? `, ESP profile "${e.windows10EnrollmentCompletionPageConfigurationDisplayName}"` : ''), gone: true }));
    return rows.length ? [{ key: 'failed', title: `${rows.length === 1 ? '1 Autopilot deployment' : rows.length + ' Autopilot deployments'} failed`, text: `In the last ${days(ctx.days)}. ${commonReason(rows)}`.trim(), count: rows.length, devices: rows }] : [];
  },
  remediations: (data) => data.map(({ row, rows }) => {
    const s = row.runSummary, count = (s.issueReoccurredDeviceCount || 0) + (s.remediationScriptErrorDeviceCount || 0) + (s.detectionScriptErrorDeviceCount || 0);
    const devices = perDevice(rows.filter((r) => /^(remediationFailed|scriptError)$/.test(r.remediationState) || r.detectionState === 'scriptError').map((r) => ({ ...device(r.managedDevice || { id: r.id }), time: utc(r.lastStateUpdateDateTime), detail: firstLine(r.remediationScriptError || r.postRemediationDetectionScriptOutput || r.postRemediationDetectionScriptError || r.preRemediationDetectionScriptError) })));
    const why = [s.issueReoccurredDeviceCount && `the issue is still there on ${on(s.issueReoccurredDeviceCount)}`, s.remediationScriptErrorDeviceCount && `the remediation script fails on ${on(s.remediationScriptErrorDeviceCount)}`, s.detectionScriptErrorDeviceCount && `the detection script fails on ${on(s.detectionScriptErrorDeviceCount)}`].filter(Boolean);
    return { key: row.id, title: `Remediation "${row.displayName}" does not help on ${on(count)}`, text: `${cap(why.join(', '))}. ${commonReason(devices)}`.trim(), count, devices, time: utc(s.lastScriptRunDateTime) };
  }),
  scripts: (data) => data.map(({ row, rows }) => {
    const all = perDevice(rows.map((r) => ({ ...device(r.managedDevice || { id: r.id }), time: utc(r.lastStateUpdateDateTime), failed: /^(fail|scriptError)$/.test(r.runState), detail: firstLine(r.errorDescription || r.resultMessage) })));
    const devices = all.filter((d) => d.failed);   // a later run that worked ends the failure
    return { key: row.id, title: `Script "${row.displayName}" fails on ${on(devices.length)}`, text: commonReason(devices) || 'Intune reports no output.', count: devices.length, devices };
  }),
  actions: (data, ctx) => {
    const exists = new Map(ctx.devices.map((d) => [d.id, d])), groups = new Map();
    for (const a of data) {
      const age = ctx.now - Date.parse(a.requestDateTime), waits = a.actionState !== 'failed';
      if (!exists.has(a.managedDeviceId) || age > 30 * DAY || (waits && age < DAY)) continue;
      const key = a.action + (waits ? ':waits' : ':failed');
      groups.set(key, [...(groups.get(key) || []), { ...device(exists.get(a.managedDeviceId)), time: utc(a.requestDateTime), detail: `Started by ${shortUser(a.initiatedByUserPrincipalName)}` }]);
    }
    return [...groups].map(([key, rows]) => { const [action, state] = key.split(':'), devices = perDevice(rows); return { key, title: `${REMOTE[action] || words(action)} ${state === 'failed' ? 'failed on' : 'still waits on'} ${on(devices.length)}`, text: `${state === 'failed' ? 'In the last 30 days.' : 'For more than a day.'} ${commonReason(devices)}`, count: devices.length, devices }; });
  },
  stale: (data, ctx) => list1(ctx.devices.filter((d) => utc(d.lastSyncDateTime) && ctx.now - Date.parse(d.lastSyncDateTime) > ctx.days * DAY).map((d) => device(d, { time: d.lastSyncDateTime, detail: `Last sync ${d.lastSyncDateTime.slice(0, 10)}` })), 'stale',
    (n) => `${on(n)} without contact for ${days(ctx.days)}`, (l) => { const o = l.reduce((a, b) => (b.time < a.time ? b : a)); return `Oldest: ${o.name}, ${days(Math.floor((ctx.now - Date.parse(o.time)) / DAY))}.`; }, (t) => new Date(Date.parse(t) + ctx.days * DAY).toISOString()),
  defender: (data, ctx) => {
    const exists = new Map(ctx.devices.map((d) => [d.id, d])), rows = data.filter((r) => exists.has(r.DeviceId)), off = (v) => v === false || v === 0;
    const part = (key, test, title, detail) => list1(rows.filter(test).map((r) => device(exists.get(r.DeviceId), { time: utc(r.LastReportedDateTime), detail: detail ? detail(r) : '' })), key, title, (l) => commonReason(l) || 'Reported by the device.');
    return [...part('off', (r) => off(r.MalwareProtectionEnabled), (n) => `Defender is off on ${on(n)}`),
      ...part('realtime', (r) => !off(r.MalwareProtectionEnabled) && off(r.RealTimeProtectionEnabled), (n) => `Real-time protection is off on ${on(n)}`),
      ...part('signatures', (r) => r.SignatureUpdateOverdue === true || r.SignatureUpdateOverdue === 1, (n) => `Defender signatures are overdue on ${on(n)}`),
      ...part('state', (r) => r.DeviceState > 0, (n) => `Defender needs an action on ${on(n)}`, (r) => r.DeviceState_loc)];
  },
  malware: (data, ctx) => {
    const exists = new Map(ctx.devices.map((d) => [d.id, d])), groups = new Map();
    for (const r of data) if (exists.has(r.DeviceId)) groups.set(r.MalwareId, [...(groups.get(r.MalwareId) || []), r]);
    return [...groups].flatMap(([id, rows]) => list1(rows.map((r) => device(exists.get(r.DeviceId), { time: utc(r.LastStateChangeDateTime || r.InitialDetectionDateTime), detail: [r.Severity_loc && 'Severity ' + r.Severity_loc, r.State_loc].filter(Boolean).join(', ') })), id, (n) => `Malware "${rows[0].MalwareName || id}" is active on ${on(n)}`, commonReason));
  },
  laps: (data, ctx) => {
    // A device that was offline can't rotate: only a contact after the due date counts
    const due = new Map(data.map((c) => [c.id.toLowerCase(), c.refreshDateTime]));
    return list1(ctx.devices.filter((d) => { const t = utc(due.get((d.azureADDeviceId || '').toLowerCase())); return t && Date.parse(d.lastSyncDateTime) - Date.parse(t) > 3 * DAY; })
      .map((d) => device(d, { time: utc(due.get(d.azureADDeviceId.toLowerCase())), detail: `Due since ${due.get(d.azureADDeviceId.toLowerCase()).slice(0, 10)}` })), 'overdue', (n) => `LAPS password is overdue on ${on(n)}`, () => 'The device had contact with Intune after the due date, but Entra ID has no newer password.');
  },
  bitlocker: (data, ctx) => {
    const has = new Set(data.map((k) => (k.deviceId || '').toLowerCase()));
    return list1(ctx.devices.filter((d) => /^windows/i.test(d.operatingSystem || '') && d.isEncrypted === true && d.azureADDeviceId && !has.has(d.azureADDeviceId.toLowerCase())).map((d) => device(d, { detail: '' })), 'missing',
      (n) => `No BitLocker recovery key in Entra ID for ${on(n)}`, () => 'Intune reports the devices as encrypted. Keys in Active Directory are not checked.');
  }
};
// One finding for all devices of a check. since = turns the newest device time into the time of the finding
function list1(rows, key, title, text, since = (t) => t) {
  const devices = perDevice(rows);
  return devices.length ? [{ key, title: title(devices.length), text: text(devices), count: devices.length, devices, time: newest(devices) && since(newest(devices)) }] : [];
}
function policyItems(data, column, status, verb, hint) {
  return data.filter(({ row }) => row[column] > 0).map(({ row, rows }) => {
    const devices = perDevice(rows.filter((r) => status.test(r.ReportStatus || '')).map((r) => ({ id: r.IntuneDeviceId, name: r.DeviceName || r.IntuneDeviceId, user: r.UPN, time: utc(r.PspdpuLastModifiedTimeUtc), detail: '' })));
    const type = row.UnifiedPolicyType_loc;
    return { key: row.PolicyId, name: row.PolicyName, title: `"${row.PolicyName}" ${verb} ${on(row[column])}`, text: [type && type !== 'Unknown' ? type + '.' : '', hint].filter(Boolean).join(' '), count: row[column], devices };
  });
}
/* Intune names the setting, but not the other policy. The same setting ID in conflict on the same device is the other policy (partners).
   Without a setting, a policy that conflicts on the same device is only a candidate (near). */
function conflictItems(data) {
  const settings = new Map(data.map((d) => [d.row.PolicyId, new Map((d.settings || []).filter((s) => s.SettingStatus === IN_CONFLICT).map((s) => [s.SettingInstanceId, { id: s.SettingInstanceId, name: s.LocalizedSettingName || s.SettingName, path: s.SettingInstancePath || '' }]))]));
  const items = policyItems(data, 'NumberOfConflictDevices', /conflict/i, 'conflicts on', '').map((i) => ({ ...i, ids: settings.get(i.key) }));
  return items.map((i) => {
    const devices = new Set(i.devices.map((d) => d.id)), near = items.filter((o) => o !== i && o.devices.some((d) => devices.has(d.id)));
    return { ...i, mine: [...i.ids.values()], near, partners: near.filter((o) => [...i.ids.keys()].some((id) => o.ids.has(id))) };
  });
}
/* data = {check: Graph answer}; a check without an entry did not run */
export function checkFailures(data, devices, config, now) {
  const out = [];
  for (const r of active(config, 'failure')) for (const k of r.checks) {
    if (!data[k]) continue;
    for (const i of READ[k](data[k], { devices, days: Number(r.days) || 14, now })) {
      if (!i.count) continue;
      const time = i.time ?? newest(i.devices);
      out.push({ id: `failure:${k}:${i.key}`, source: 'failure', rule: r.id, level: Number(r.highFrom) > 0 && i.count >= Number(r.highFrom) ? 'high' : r.level, title: i.title, text: (i.text + note(r)).trim(), link: i.link || '', who: '', area: k === 'scripts' || k === 'remediations' ? 'scripts' : CHECKS[k].tab,
        count: i.count, devices: i.devices.slice(0, 50).map((d) => ({ name: d.name, user: d.user ? shortUser(d.user) : '', detail: d.detail || '', link: d.gone ? '' : deviceLink(d.id) })), ...(i.related ? { related: i.related } : {}), ...(time ? { time } : {}) });
    }
  }
  return collect(out);
}

/* ---------- changes before a failure ---------- */
export const CHANGE_DAYS = 7;
const CHANGED = ['apps', 'policies', 'conflicts', 'compliance', 'scripts', 'remediations'];   // checks whose key is the ID of the app, policy or script
export const KEEP_DAYS = CHANGE_DAYS + 2;   // a pattern that starts 7 days ago can need an entry from the day before
const KINDS = { Apps: 'app', Policies: 'policy', Scripts: 'script' };
// "Target.Type" and more are in the second resource of an assignment entry; a deleted assignment has them as old values
function targetOf(e) {
  const p = Object.fromEntries((e.resources || []).slice(1).flatMap((r) => r.modifiedProperties || []).map((m) => [m.displayName, real(m.newValue) || real(m.oldValue)]));
  const type = p['Target.Type'] || '', all = /^AllDevices/i.test(type) ? 'All devices' : /^AllLicensedUsers/i.test(type) ? 'All users' : '';
  // Not wide: an offer in the Company Portal, an uninstall, or an assignment with a filter
  return { target: all || (/^Exclusion/i.test(type) ? 'without ' : '') + (p['Target.GroupId'] || ''), wide: !!all && !p['Target.DeviceAndAppManagementAssignmentFilterId'] && (!p.Intent || /^required$/i.test(p.Intent)) };
}
/* Audit log entries -> [{id, object, time, who, upn, what, kind, name}]. The first resource is the object, also for an assignment.
   what = created | changed | assigned | unassigned | deleted, or action for a device action. */
export function changeRows(events) {
  const out = [];
  for (const e of events) {
    const res = (e.resources || [])[0], type = e.activityType || '', key = Object.keys(ACTIONS).find((k) => isAction(k, type)), action = (/^(\w+) ManagedDevice$/i.exec(type) || [])[1];
    const what = action ? 'action' : !key ? '' : key === 'assignment' ? (/^delete/i.test(type) ? 'unassigned' : 'assigned') : (/^(create|change|delete)/.exec(key) || [''])[0].replace(/e?$/, 'ed');
    if (!what || what === 'ed' || !res || !res.resourceId || (e.activityResult && !/^success$/i.test(e.activityResult))) continue;
    const upn = (e.actor && (e.actor.userPrincipalName || e.actor.applicationDisplayName)) || '';
    out.push({ id: e.id, object: res.resourceId, time: e.activityDateTime, who: shortUser(upn), upn, what,
      kind: action || key === 'deleteAutopilot' ? 'device' : key === 'assignment' ? (/MobileApp/i.test(type) ? 'app' : /Script/i.test(type) ? 'script' : 'policy') : KINDS[ACTIONS[key].group],
      name: action ? '' : objectName(res, {}), ...(action ? { action } : {}), ...(/assigned$/.test(what) ? targetOf(e) : {}) });
  }
  return out;
}
/* Puts the changes of an object next to its open failure: the last two before it and the last one after it.
   This is only the order in time. Reports can be hours late, so it is a hint and not a cause. */
export function addChanges(findings, changes) {
  for (const f of findings) {
    const [, check, ...key] = f.id.split(':');
    if (f.source !== 'failure' || f.state !== 'open' || !CHANGED.includes(check)) continue;
    const names = new Map([[key.join(':'), ''], ...(f.related || []).map((r) => [r.id, r.name])]);
    const all = new Map((f.changes || []).map((c) => [c.id, c]));
    for (const c of changes) if (names.has(c.object) && ['created', 'changed', 'assigned'].includes(c.what)) all.set(c.id, { id: c.id, time: c.time, who: c.who, what: c.what, name: names.get(c.object) });
    const at = Date.parse(f.time), seen = new Set();
    // Saving a policy several times in a row is one line
    const rows = [...all.values()].filter((c) => Date.parse(c.time) > at - CHANGE_DAYS * DAY).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
      .filter((c) => { const same = [c.who, c.what, c.name, Date.parse(c.time) > at].join('|'); return !seen.has(same) && seen.add(same); });
    f.changes = [...rows.filter((c) => Date.parse(c.time) > at).slice(0, 1), ...rows.filter((c) => Date.parse(c.time) <= at).slice(0, 2)];
  }
}
export function changeText(c, time) {
  const h = Math.round(Math.abs(Date.parse(time) - Date.parse(c.time)) / 36e5), far = h < 1 ? 'less than 1 hour' : h === 1 ? '1 hour' : h < 48 ? `${h} hours` : days(Math.round(h / 24));
  const object = c.name ? `"${c.name}"` : 'it';
  return `${c.who} ${c.what === 'assigned' ? `changed the assignment${c.name ? ' of ' + object : ''}` : `${c.what} ${object}`}, ${far} ${Date.parse(c.time) > Date.parse(time) ? 'after' : 'before'} this finding`;
}

/* ---------- patterns in the audit log ---------- */
const MIN = 6e4, HOUR = 36e5;
const span = (ms) => (ms < 1.5 * MIN ? '1 minute' : ms < 1.5 * HOUR ? `${Math.round(ms / MIN)} minutes` : ms < 2 * DAY ? `${Math.round(ms / HOUR)} hours` : days(Math.round(ms / DAY)));
const PAST = { wipe: 'wiped', retire: 'retired', delete: 'deleted', cleanwindowsdevice: 'reset' };
const MANY = { policy: 'policies', app: 'apps', script: 'scripts', device: 'Autopilot devices' };
const at = (r) => Date.parse(r.time);
// Entries of one account without a break of more than 30 minutes
function sittings(rows) {
  const out = [], last = new Map();
  for (const r of rows) { const s = last.get(r.upn); if (s && at(r) - at(s[s.length - 1]) <= 30 * MIN) s.push(r); else { const n = [r]; last.set(r.upn, n); out.push(n); } }
  return out;
}
/* rows = changeRows of the last days. memory = { names, devices } fills in what the log leaves out.
   until: a pattern is about something that happened, so it leaves the list after 7 days and is not called fixed. */
export function checkPatterns(rows, memory, config, now) {
  const rules = active(config, 'pattern'), out = [];
  if (!rules.length) return out;
  const ignored = wildcard(config.ignoreActors), all = rows.filter((r) => !ignored(r.upn)).sort((a, b) => at(a) - at(b)), names = { ...memory.names }, objects = new Map();
  for (const r of all) { if (r.name) names[r.object] = r.name; if (r.what !== 'action') objects.set(r.object, [...(objects.get(r.object) || []), r]); }
  const recent = (r) => now - at(r) < CHANGE_DAYS * DAY, until = (r) => new Date(at(r) + CHANGE_DAYS * DAY).toISOString();
  // The audit log has no names of scripts. They are known after the check of scripts and remediations.
  const label = (r) => (names[r.object] ? `"${names[r.object]}"` : { app: 'An app', script: 'A script', policy: 'A policy', device: 'An Autopilot device' }[r.kind] + ' without a name');
  const few = (list) => { const l = unique(list), named = [...new Set(l.filter((r) => names[r.object]).map(label))].slice(0, 5), rest = l.filter((r) => !named.includes(label(r))).length; return named.length ? named.join(', ') + (rest ? ` and ${rest} more` : '') : `${rest} without a name in the audit log`; };
  const kinds = (list) => { const k = [...new Set(list.map((r) => MANY[r.kind]))]; return k.length > 1 ? k.slice(0, -1).join(', ') + ' and ' + k[k.length - 1] : k[0]; };
  const unique = (list) => [...new Map(list.map((r) => [r.object, r])).values()];
  const dev = (r) => { const d = memory.devices[r.object] || {}; return { name: d.name || 'Unknown device, ID ' + r.object, user: d.upn ? shortUser(d.upn) : '', detail: '', link: r.gone ? '' : deviceLink(r.object) }; };
  const FIND = {
    burst: (r, add) => {
      const destroys = (x) => (x.what === 'action' ? Object.hasOwn(PAST, x.action.toLowerCase()) : x.what === 'deleted');
      for (const onDevices of [true, false]) for (const s of sittings(all.filter((x) => destroys(x) && (x.what === 'action') === onDevices))) {
        const hit = unique(s), first = s[0], last = s[s.length - 1], verbs = onDevices ? [...new Set(s.map((x) => PAST[x.action.toLowerCase()]))].join(' or ') : 'deleted';
        if (hit.length < r.min || !recent(first)) continue;
        add(first.id, first, { time: last.time, count: hit.length, title: `${first.who} ${verbs} ${hit.length} ${onDevices ? 'devices' : kinds(hit)} within ${span(at(last) - at(first))}`,
          text: onDevices ? 'Check that this was planned.' : `${few(hit)}.`, ...(onDevices ? { devices: hit.map((x) => dev({ ...x, gone: true })).slice(0, 50) } : {}) });
      }
    },
    fleet: (r, add) => {
      for (const l of objects.values()) {
        const made = l.find((x) => x.what === 'created'), i = l.findIndex((x) => x.wide), wide = l[i];
        if (!made || !wide || !recent(wide) || at(wide) - at(made) > DAY || l.slice(0, i).some((x) => x.what === 'assigned' && x.target && !/^(All|without) /.test(x.target))) continue;
        add(wide.object, wide, { title: `${label(wide)} went to ${wide.target} ${span(at(wide) - at(made))} after it was created`, text: `${wide.who} assigned it without a group first, so a mistake in it reaches everyone at once.` });
      }
    },
    short: (r, add) => {
      const gone = [];
      for (const l of objects.values()) {
        const targets = new Map();
        for (const [i, x] of l.entries()) {
          if (x.what === 'assigned' && !/^without /.test(x.target)) targets.set(x.target || '?', targets.get(x.target || '?') || x);
          if (x.what !== 'deleted' && x.what !== 'unassigned') continue;
          const start = [...targets.values()][0];
          if (x.what === 'deleted') targets.clear(); else targets.delete(x.target);
          // Another group instead of the old one is not a removal
          const again = l.slice(i + 1).some((y) => y.what === 'assigned' && at(y) - at(x) < 5 * MIN), time = start && at(x) - at(start);
          if (start && !targets.size && !again && time >= MIN && time <= DAY) gone.push({ ...x, held: time });
        }
      }
      for (const s of sittings(gone.sort((a, b) => at(a) - at(b)))) {
        const hit = unique(s), x = s[0];
        if (!recent(x)) continue;
        const held = hit.map((y) => y.held), kind = new Set(hit.map((y) => y.kind)).size > 1 ? 'mixed' : x.kind;
        const how = `Devices that synced in between can have ${hit.length > 1 ? 'them' : 'it'}. ${{ app: 'An installed app stays on the device', policy: 'Some settings can stay on the device', script: 'What a script changed stays on the device' }[kind] || 'Installed apps and some settings can stay on the device'}.`;
        add(x.id, x, { time: s[s.length - 1].time, count: hit.length, title: hit.length > 1 ? `${x.who} removed ${hit.length} ${kinds(hit)} within a day after the assignment` : `${label(x)} was assigned for ${span(x.held)}, then ${x.what === 'deleted' ? 'deleted' : 'the assignment was removed'}`,
          text: hit.length > 1 ? `${few(hit)}. Assigned for ${span(Math.min(...held))} to ${span(Math.max(...held))}. ${how}` : how });
      }
    },
    unassigned: (r, add) => {
      const by = new Map();
      for (const l of objects.values()) {
        const made = l.find((x) => x.what === 'created');
        if (made && recent(made) && now - at(made) > DAY && !l.some((x) => ['assigned', 'deleted'].includes(x.what))) by.set(made.upn, [...(by.get(made.upn) || []), made]);
      }
      for (const [upn, l] of by) {
        const last = l[l.length - 1];
        add(upn.toLowerCase(), last, { time: new Date(at(last) + DAY).toISOString(), count: l.length, title: l.length > 1 ? `${last.who} created ${l.length} ${kinds(l)} that are not assigned` : `${label(last)} was created but never assigned`,
          text: (l.length > 1 ? `${few(l)}. ` : `Created by ${last.who}. `) + 'Without an assignment nothing reaches a device.' });
      }
    },
    overwrite: (r, add) => {
      for (const l of objects.values()) {
        const edits = l.filter((x) => x.what === 'created' || x.what === 'changed');
        for (let i = edits.length - 1; i > 0; i--) {
          const [a, b] = [edits[i - 1], edits[i]];
          if (a.upn === b.upn || at(b) - at(a) > DAY || !recent(b)) continue;
          add(b.object, b, { title: `${b.who} changed ${label(b)} ${span(at(b) - at(a))} after ${a.who}`, text: `${a.who} had just ${a.what} it. Check that nothing was overwritten.` });
          break;
        }
      }
    },
    repeat: (r, add) => {
      const by = new Map();
      for (const x of all) if (x.what === 'action' && REPEATED[x.action.toLowerCase()]) { const k = x.object + x.action.toLowerCase(); by.set(k, [...(by.get(k) || []), x]); }
      for (const l of by.values()) for (const s of sittings(l)) {
        const d = dev(s[0]);
        if (s.length < r.min || !recent(s[0])) continue;
        add(s[0].id, s[0], { time: s[s.length - 1].time, title: `${s[0].who} started "${REPEATED[s[0].action.toLowerCase()]}" ${s.length} times on ${d.name}`, text: `Within ${span(at(s[s.length - 1]) - at(s[0]))}. Someone waits for something that does not arrive on this device.`, count: 1, devices: [d] });
      }
    }
  };
  for (const r of rules) for (const c of r.checks) FIND[c]({ ...r, min: Number(r.min) || 5 }, (key, row, f) => out.push({ id: `pattern:${c}:${key}`, source: 'pattern', rule: r.id, level: r.level, time: row.time, link: '', who: row.who, area: row.kind === 'device' ? 'devices' : MANY[row.kind], until: until(row), ...f, text: f.text + note(r) }));
  return collect(out);
}

/* ---------- comparison of the policies in a conflict ---------- */
const CATALOG = 'DeviceManagementConfigurationPolicy';
// What to compare: the policy, up to four others and the settings that Intune reports. null = no longer in conflict
export function conflictOf(data, id) {
  const i = conflictItems(data).find((x) => x.key === id);
  if (!i) return null;
  const kind = new Map(data.map(({ row }) => [row.PolicyId, row.PolicyBaseTypeName || ''])), shared = new Set(i.partners.flatMap((o) => [...o.ids.keys()]));
  return { name: i.name, count: i.count, devices: i.devices.map((d) => d.name), settings: i.mine.filter((s) => !shared.size || shared.has(s.id)), certain: i.partners.length > 0,
    policies: [i, ...(i.partners.length ? i.partners : i.near).slice(0, 4)].map((o) => ({ id: o.key, name: o.name, catalog: kind.get(o.key) === CATALOG })) };
}
const shown = (v) => (Array.isArray(v) ? v.map(shown).join('; ') : v && typeof v === 'object' ? Object.entries(v).filter(([k, x]) => !k.startsWith('@') && x !== null).map(([k, x]) => `${k}: ${shown(x)}`).join(', ') : String(v));
const isSet = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
// Template policy: a flat object. The report name and the property can differ (mediaContentRatingApps, mediaContentRatingGermany), so related properties count too.
const stem = (name) => name.replace(/([a-z][A-Z][a-z]+)[A-Z][a-z]+$/, '$1').toLowerCase();
const META = /^(id|displayName|description|version|createdDateTime|lastModifiedDateTime|roleScopeTagIds|supportsScopeTags|assignments|deviceManagementApplicabilityRule.*|.*@.*)$/;
function propertyValues(policy, settings) {
  const stems = settings.map((s) => stem(s.name));
  return new Map(Object.entries(policy).filter(([k, v]) => !META.test(k) && isSet(v) && (stems.length ? stems.some((s) => k.toLowerCase().startsWith(s)) : v !== false && v !== 'notConfigured')).map(([k, v]) => [k, shown(v)]));
}
// Settings catalog: nested settings, choices, collections
export function catalogValues(node, out = new Map()) {
  if (Array.isArray(node)) node.forEach((n) => catalogValues(n, out));
  else if (node && typeof node === 'object') {
    const id = node.settingDefinitionId, own = ['simpleSettingValue', 'choiceSettingValue', 'simpleSettingCollectionValue', 'choiceSettingCollectionValue'].flatMap((p) => node[p] ?? []);
    if (id && own.length) out.set(id, [...(out.get(id) || []), ...own.map((v) => (/Secret/.test(v['@odata.type'] || '') ? '(secret)' : String(v.value)))]);
    Object.values(node).forEach((n) => catalogValues(n, out));
  }
  return out;
}
/* policies = [{name, catalog, body}], body = policy object or list of catalog settings, null if it could not be read.
   Returns rows [{setting, values: [text or null], differs}], different ones first. */
export function compareValues(settings, policies) {
  const values = policies.map((p) => (!p.body ? new Map() : p.catalog ? new Map([...catalogValues(p.body)].map(([k, v]) => [k, v.join(', ')])) : propertyValues(p.body, settings)));
  const rows = [];
  for (const k of new Set(values.flatMap((m) => [...m.keys()]))) {
    const row = values.map((m) => (m.has(k) ? m.get(k) : null)), given = row.filter((v) => v !== null), catalog = policies[row.findIndex((v) => v !== null)].catalog;
    // Of the catalog only what two policies set differently; of a template also what only one policy sets, if Intune named the setting
    const differs = new Set(given).size > 1 || (!catalog && settings.length > 0 && given.length < policies.filter((p) => p.body && !p.catalog).length);
    if (differs || (!catalog && settings.length)) rows.push({ setting: k, values: row, differs, catalog });
  }
  return rows.sort((a, b) => b.differs - a.differs || a.setting.localeCompare(b.setting));
}

/* ---------- right-click actions: text for the clipboard ---------- */
const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
export const deviceId = (d) => (/\/mdmDeviceId\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(d.link || '') || [])[1] || '';
export const errorCode = (f) => (/\b0x[0-9a-f]{8}\b/i.exec(f.text || '') || [])[0] || '';
export function asText(f) {
  return [f.title, f.text, ...(f.changes || []).map((c) => cap(changeText(c, f.time)) + '.'), ...(f.devices || []).map((d) => '- ' + [d.name, d.user, d.detail !== f.text && d.detail].filter(Boolean).map(clean).join(', ')),
    (f.count || 0) > (f.devices || []).length && f.devices ? `- ${f.count - f.devices.length} more` : ''].filter(Boolean).join('\r\n');
}
// The extension has no write permission. It writes the command, the admin reads it and runs it in their own session.
export function syncScript(devices) {
  const rows = devices.map((d) => [deviceId(d), clean(d.name)]).filter(([id]) => id);
  if (!rows.length) return '';
  return ['# Asks these devices to sync with Intune. Read it before you run it.', "Connect-MgGraph -Scopes 'DeviceManagementManagedDevices.PrivilegedOperations.All'", '$ids = @(',
    ...rows.map(([id, name]) => `    '${id}'   # ${name}`), ')', 'foreach ($id in $ids) {',
    '    Invoke-MgGraphRequest -Method POST -Uri "https://graph.microsoft.com/v1.0/deviceManagement/managedDevices/$id/syncDevice"', '}', ''].join('\r\n');
}
// Reads the same reports as the extension and adds the values in each policy. PolicyId is checked, the name goes into a comment only.
export function conflictScript(f) {
  const id = (/^failure:conflicts:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(f.id || '') || [])[1];
  return id ? [`# ${clean(f.title)}`, ...CONFLICT_SCRIPT.replace('{id}', id).split('\n')].join('\r\n') : '';
}
const CONFLICT_SCRIPT = String.raw`# Which setting, which policies, which values? This script only reads.
Connect-MgGraph -Scopes 'DeviceManagementConfiguration.Read.All' -NoWelcome
$policyId = '{id}'
$graph = 'https://graph.microsoft.com/beta/deviceManagement'

function Get-IntuneReport($Name, $Filter) {
    $file = [IO.Path]::GetTempFileName()
    $skip = 0
    do {
        $body = @{ top = 50; skip = $skip; select = @(); filter = $Filter; orderBy = @() } | ConvertTo-Json
        Invoke-MgGraphRequest -Method POST -Uri "$graph/reports/$Name" -Body $body -ContentType 'application/json' -OutputFilePath $file
        $answer = Get-Content $file -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($values in $answer.Values) {
            $row = [ordered]@{}
            for ($i = 0; $i -lt $answer.Schema.Count; $i++) { $row[$answer.Schema[$i].Column] = $values[$i] }
            [pscustomobject]$row
        }
        $skip += 50
    } while (@($answer.Values).Count -eq 50)
    Remove-Item $file
}

# Settings catalog: every setting with its value, also the nested ones
function Get-CatalogValue($Node) {
    if ($Node -is [array]) { foreach ($n in $Node) { Get-CatalogValue $n }; return }
    if ($Node -isnot [pscustomobject]) { return }
    if ($Node.settingDefinitionId) {
        $value = foreach ($p in 'simpleSettingValue', 'choiceSettingValue', 'simpleSettingCollectionValue', 'choiceSettingCollectionValue') { $Node.$p | Where-Object { $null -ne $_ } | ForEach-Object { $_.value } }
        if ($null -ne $value) { [pscustomobject]@{ Setting = $Node.settingDefinitionId; Value = @($value) -join ', ' } }
    }
    foreach ($p in $Node.PSObject.Properties) { Get-CatalogValue $p.Value }
}

# 1. Policies in conflict on the same devices (the first five)
$devices = @(Get-IntuneReport 'getConfigurationPolicyNonComplianceReport' "(PolicyId eq '$policyId')" | Where-Object ReportStatus -eq 'Conflict' | Select-Object -First 5)
$rows = foreach ($policy in Get-IntuneReport 'getConfigurationPolicyNonComplianceSummaryReport' '' | Where-Object NumberOfConflictDevices -gt 0) {
    Get-IntuneReport 'getConfigurationPolicyNonComplianceReport' "(PolicyId eq '$($policy.PolicyId)')" |
        Where-Object { $_.ReportStatus -eq 'Conflict' -and $_.IntuneDeviceId -in $devices.IntuneDeviceId }
}

# 2. Settings in conflict (status 6)
$settings = foreach ($row in $rows) {
    Get-IntuneReport 'getConfigurationSettingNonComplianceReport' "(PolicyId eq '$($row.PolicyId)') and (DeviceId eq '$($row.IntuneDeviceId)') and (UserId eq '$($row.UserId)')" |
        Where-Object SettingStatus -eq 6 | Select-Object SettingInstanceId, LocalizedSettingName, SettingInstancePath, PolicyId, @{ n = 'Policy'; e = { $row.PolicyName } }, @{ n = 'Device'; e = { $row.DeviceName } }
}
$mine = @($settings | Where-Object PolicyId -eq $policyId)
$settings = @($settings | Where-Object SettingInstanceId -in $mine.SettingInstanceId)
$settings | Sort-Object LocalizedSettingName, Device, Policy | Format-Table LocalizedSettingName, SettingInstancePath, Policy, Device -AutoSize -Wrap

# 3. Values in each policy
$policies = @($rows | Sort-Object PolicyId -Unique)
$values = foreach ($policy in $policies) {
    if ($policy.PolicyBaseTypeName -eq 'DeviceManagementConfigurationPolicy') {
        $uri = "$graph/configurationPolicies/$($policy.PolicyId)/settings"
        while ($uri) {
            $page = Invoke-MgGraphRequest -Uri $uri -OutputType PSObject
            Get-CatalogValue $page.value | Select-Object Setting, Value, @{ n = 'Policy'; e = { $policy.PolicyName } }
            $uri = $page.'@odata.nextLink'
        }
    }
    elseif ($policy.PolicyBaseTypeName -like '*DeviceConfiguration' -and $policy.PolicyId -in $settings.PolicyId) {
        # The report name and the property can differ (mediaContentRatingApps, mediaContentRatingGermany), so related properties are listed too
        $names = @($settings.LocalizedSettingName | Sort-Object -Unique)
        $starts = @($names | ForEach-Object { $_ -creplace '(?<=[a-z][A-Z][a-z]+)[A-Z][a-z]+$', '' })
        (Invoke-MgGraphRequest -Uri "$graph/deviceConfigurations/$($policy.PolicyId)" -OutputType PSObject).PSObject.Properties |
            Where-Object { $p = $_; $null -ne $p.Value -and ($starts | Where-Object { $p.Name -like "$_*" }) } |
            ForEach-Object { [pscustomobject]@{ Setting = $_.Name; Value = $_.Value | ConvertTo-Json -Compress -Depth 5; Policy = $policy.PolicyName } }
    }
}
# Of the settings catalog only what differs between these policies
$catalog = @($policies | Where-Object PolicyBaseTypeName -eq 'DeviceManagementConfigurationPolicy').PolicyName
$values | Group-Object Setting | Where-Object { $_.Group[0].Policy -notin $catalog -or @($_.Group.Value | Sort-Object -Unique).Count -gt 1 } |
    ForEach-Object Group | Sort-Object Setting, Policy | Format-Table Setting, Policy, Value -AutoSize -Wrap
if (-not $mine) { 'Intune names no setting for this policy. The values above are only a comparison.' }
`;

/* ---------- export ---------- */
export function toCsv(findings, separator = ',') {
  // A leading = + - @ would run as a formula in Excel
  const cell = (v) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return `"${(/^[=+\-@\t]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const rows = findings.map((f) => [f.time, LEVELS[f.level], f.state === 'known' ? 'existed at the first check' : f.state, f.source, f.title, f.text, (f.devices || []).map((d) => d.name).join(', '), (f.changes || []).map((c) => changeText(c, f.time)).join('; '), f.resolvedAt]);
  return '\ufeff' + [['Time (UTC)', 'Level', 'State', 'Source', 'Finding', 'Details', 'Devices', 'Changes', 'Fixed (UTC)'], ...rows].map((r) => r.map(cell).join(separator)).join('\r\n') + '\r\n';
}

/* ---------- stored list ---------- */
/* Returns {list, fresh, baselined}. fresh = new findings that are more than "List only".
   State findings are resolved when the problem is gone; checked names the sources that really ran ("connector", or "connector:apns" for a part of it).
   A higher stage (30 days, 7 days, expired) reports a finding again, even if it was dismissed.
   A finding with a count is reported again when it grows by a tenth, at least by 1.
   At the first check of a rule, time is when it happened if Graph knows it; later it is when the extension saw it.
   A rule with onlyNew does not report what already exists at its first check. */
export function mergeFindings(old, found, checked, config, baselined, now) {
  const byId = new Map(old.map((f) => [f.id, { ...f }])), seen = new Set(found.map((f) => f.id)), fresh = [];
  const onlyNew = new Set(config.rules.filter((r) => r.onlyNew && r.type !== 'audit' && !baselined.includes(r.id)).map((r) => r.id));
  for (const f of found) {
    const prev = byId.get(f.id);
    if (!prev || prev.state === 'resolved') {
      const known = !prev && onlyNew.has(f.rule);
      const first = !prev && !baselined.includes(f.rule);
      const item = { ...f, time: (f.source !== 'failure' || first) && f.time ? f.time : now, state: known ? 'known' : 'open', ...(f.count ? { reported: f.count } : {}) };
      byId.set(f.id, item);
      if (!known && f.level !== 'quiet') fresh.push(item);
    } else {
      const item = { ...prev, title: f.title, level: f.level, rule: f.rule, text: prev.by ? f.text + ' ' + prev.by : f.text, ...(f.stage ? { stage: f.stage } : {}), ...(f.until ? { until: f.until } : {}), ...(f.count ? { count: f.count, devices: f.devices, link: f.link, related: f.related } : {}) };
      if (f.count && prev.state !== 'known' && f.count >= prev.reported + Math.max(1, Math.ceil(prev.reported / 10))) { Object.assign(item, { state: 'open', time: now, was: prev.reported, reported: f.count }); if (f.level !== 'quiet') fresh.push(item); }
      if (f.stage > (prev.stage || 0)) { item.state = 'open'; item.time = now; if (f.level !== 'quiet') fresh.push(item); }
      byId.set(f.id, item);
    }
  }
  for (const f of [...byId.values()]) if (f.until && f.until < now && !seen.has(f.id)) byId.delete(f.id);   // old news, not fixed
  for (const f of byId.values()) if (STATES.includes(f.source) && (checked.includes(f.source) || checked.includes(f.id.split(':', 2).join(':'))) && !seen.has(f.id) && f.state !== 'resolved') { f.state = 'resolved'; f.resolvedAt = now; }
  const all = [...byId.values()].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
  // Audit entries and resolved findings are history: keep 300. Findings that still exist must stay, or they would be reported again.
  let history = 0;
  const kept = all.filter((f) => (f.source !== 'audit' && f.state !== 'resolved') || ++history <= 300);
  const ran = config.rules.filter((r) => r.on && checked.includes(r.type)).map((r) => r.id);
  return { list: kept, fresh, baselined: [...new Set([...baselined, ...ran])].filter((id) => config.rules.some((r) => r.id === id && r.on)) };
}

/* ---------- permissions, check, plain language ---------- */
export function scopesFor(config) {
  const s = new Set(), on = config.rules.filter((r) => r.on);
  for (const r of on) {
    if (r.type === 'audit') { s.add('DeviceManagementApps.Read.All'); if (r.actions.some((a) => ACTIONS[a].device)) s.add('DeviceManagementManagedDevices.Read.All'); }
    if (r.type === 'device') s.add('DeviceManagementManagedDevices.Read.All');
    if (r.type === 'group') ['DeviceManagementManagedDevices.Read.All', 'GroupMember.Read.All', 'Device.Read.All'].forEach((x) => s.add(x));
    if (r.type === 'group' && r.author) s.add('AuditLog.Read.All');
    if (r.type === 'assignment') { s.add('GroupMember.Read.All'); if (r.objects.includes('app')) s.add('DeviceManagementApps.Read.All'); if (r.objects.includes('script')) s.add('DeviceManagementScripts.Read.All'); if (r.objects.some((o) => o !== 'app' && o !== 'script')) s.add('DeviceManagementConfiguration.Read.All'); }
    if (r.type === 'connector') r.connectors.forEach((c) => s.add(CONNECTORS[c].scope));
    if (r.type === 'request') r.requests.forEach((q) => s.add(REQUESTS[q].scope));
    if (r.type === 'pattern') { s.add('DeviceManagementApps.Read.All'); if (r.checks.some((c) => c === 'burst' || c === 'repeat')) s.add('DeviceManagementManagedDevices.Read.All'); }
    if (r.type === 'failure') r.checks.forEach((c) => CHECKS[c].scopes.forEach((x) => s.add(x)));
  }
  return [...s].sort();
}
// Rule types with a list: every entry works on its own
const LISTS = { failure: 'checks', connector: 'connectors', request: 'requests', pattern: 'checks', audit: 'actions', assignment: 'objects' };
// The rules without the parts that need a missing permission. One missing permission must not stop the other checks.
export function usable(config, missing) {
  if (!missing || !missing.length) return config;
  const ok = (r) => !scopesFor({ rules: [{ ...r, on: true }] }).some((s) => missing.includes(s));
  return { ...config, rules: config.rules.map((r) => {
    if (!r.on || ok(r)) return r;
    if (r.type === 'group' && r.author && ok({ ...r, author: false })) return { ...r, author: false };
    const list = LISTS[r.type], left = list ? r[list].filter((k) => ok({ ...r, [list]: [k] })) : [];
    return left.length ? { ...r, [list]: left } : { ...r, on: false };
  }) };
}
// The check behind a finding, for example failure:laps. Only for types where one entry of the list is one check.
export function checkOf(f, config) {
  const key = ['failure', 'connector', 'request', 'pattern'].includes(f.source) ? f.id.split(':')[1] : '', r = config.rules.find((x) => x.id === f.rule);
  return key && r && r[LISTS[r.type]].includes(key) ? { key, rule: r, name: `${r.type}:${key}` } : null;
}
// Another level for one check of a rule. The other checks of the rule stay as they are.
export function withLevel(config, id, key, level) {
  const at = config.rules.findIndex((r) => r.id === id), r = config.rules[at], list = r && LISTS[r.type];
  if (!list || !r[list].includes(key) || (level !== 'off' && !LEVELS[level])) throw new Error('This check is no longer in the rules.');
  const rest = r[list].filter((k) => k !== key), next = [];
  if (rest.length) next.push({ ...r, [list]: rest });
  if (level !== 'off') {
    let n = id;
    if (rest.length) { n = `${r.type}-${key}`; for (let i = 2; config.rules.some((x) => x.id === n); i++) n = `${r.type}-${key}-${i}`; }
    // The chosen level counts, also for many devices
    next.push({ ...r, id: n, [list]: [key], level, ...(r.type === 'failure' && level !== 'high' ? { highFrom: 0 } : {}) });
  }
  return { ...config, rules: [...config.rules.slice(0, at), ...next, ...config.rules.slice(at + 1)] };
}
// Findings of checks that were turned off are not fixed, they are gone
export function stillChecked(f, config) {
  const key = f.id.split(':')[1];
  return !['failure', 'connector', 'request', 'pattern'].includes(f.source) || config.rules.some((r) => r.on && r.type === f.source && r[LISTS[r.type]].includes(key));
}
// Undo: findings that the change removed or gave another level. What happened since then (new devices, dismissed) stays.
export const touched = (before, after) => before.filter((f) => { const x = after.find((y) => y.id === f.id); return !x || x.level !== f.level || x.rule !== f.rule; });
export function putBack(list, old) {
  return [...list.map((f) => { const o = old.find((x) => x.id === f.id); return o ? { ...f, level: o.level, rule: o.rule } : f; }), ...old.filter((o) => !list.some((f) => f.id === o.id))];
}
// Name of a check for the text of a change
export const checkName = (type, key) => ({ failure: CHECKS, connector: CONNECTORS, request: REQUESTS, pattern: PATTERNS }[type][key] || {}).label || key;
// Rules saved with an older version: the update reports need DeviceManagementConfiguration.ReadWrite.All, so that check is gone
export function current(config) {
  if (!config || !Array.isArray(config.rules)) return config;
  const rules = config.rules.map((r) => (r && r.type === 'failure' && Array.isArray(r.checks) ? { ...r, checks: r.checks.filter((c) => c !== 'updates') } : r));
  return { ...config, rules: rules.filter((r, i) => r === config.rules[i] || r.checks.length || !config.rules[i].checks.length) };
}

export function problems(config) {
  const out = [];
  if (!config || !Array.isArray(config.rules)) return ['This is not a rule file of the Intune monitor.'];
  if (!String(config.name || '').trim()) out.push('Enter a name for the extension.');
  if (config.banner !== undefined && !Object.hasOwn(BANNER, config.banner)) out.push('Unknown value for the message in the admin center.');
  if (config.notify !== undefined && !Object.hasOwn(NOTIFY, config.notify)) out.push('Unknown value for the notifications.');
  if (!config.rules.some((r) => r.on)) out.push('Turn on at least one rule.');
  const ids = new Set();
  config.rules.forEach((r, i) => {
    const bad = (t) => out.push(`Rule ${i + 1}: ${t}`);
    if (!r.id || ids.has(r.id)) bad('the rule ID is missing or used twice.');
    ids.add(r.id);
    if (!LEVELS[r.level]) bad('unknown level.');
    if (!r.on) return;
    if (usesNumbers(r) && !list(config.prefixes).length) bad('it compares numbers, but no user prefix is set in step 1.');
    if (r.type === 'audit') {
      if (!Array.isArray(r.actions) || !r.actions.length || r.actions.some((a) => !Object.hasOwn(ACTIONS, a))) bad('select at least one action.');
      if (/named/i.test(r.actor) && !list(r.actorValue).length) bad('enter the accounts.');
      if (r.object === 'named' && !list(r.objectValue).length) bad('enter the object names.');
    } else if (r.type === 'group') {
      if (groupPattern(r.groups).start.length < 2) bad('the group name must start with at least 2 fixed characters.');
      if (/named/i.test(r.condition) && !list(r.value).length) bad('enter the device names.');
    } else if (r.type === 'assignment') {
      if (!Array.isArray(r.objects) || !r.objects.length || r.objects.some((o) => !Object.hasOwn(OBJECTS, o))) bad('select at least one object type.');
      if (!Array.isArray(r.targets) || !r.targets.length || r.targets.some((t) => !Object.hasOwn(TARGETS, t))) bad('select at least one target.');
      else if (r.targets.includes('group') && !list(r.targetValue).length) bad('enter the group names.');
      if (r.owner === 'named' && !list(r.ownerValue).length) bad('enter the object names.');
    } else if (r.type === 'device') {
      if (!Object.hasOwn(CONDITIONS, r.condition)) bad('unknown condition.');
      else if (CONDITIONS[r.condition].unit && !(Number(r.value) > 0)) bad('enter a number greater than 0.');
      if (!Array.isArray(r.platforms)) bad('the platforms are missing.');
    } else if (r.type === 'connector') {
      if (!Array.isArray(r.connectors) || !r.connectors.length || r.connectors.some((c) => !Object.hasOwn(CONNECTORS, c))) bad('select at least one connector.');
      if (!(Number(r.expireDays) > 0)) bad('enter the days before the expiry date.');
      if (!(Number(r.syncDays) >= 0)) bad('enter the days without contact, 0 turns this check off.');
    } else if (r.type === 'request') {
      if (!Array.isArray(r.requests) || !r.requests.length || r.requests.some((q) => !Object.hasOwn(REQUESTS, q))) bad('select at least one entry.');
    } else if (r.type === 'failure') {
      if (!Array.isArray(r.checks) || !r.checks.length || r.checks.some((c) => !Object.hasOwn(CHECKS, c))) bad('select at least one check.');
      if (!(Number(r.days) > 0)) bad('enter a number of days greater than 0.');
      if (!(Number(r.highFrom) >= 0)) bad('enter the number of devices, 0 turns this off.');
    } else if (r.type === 'pattern') {
      if (!Array.isArray(r.checks) || !r.checks.length || r.checks.some((c) => !Object.hasOwn(PATTERNS, c))) bad('select at least one pattern.');
      if (!(Number(r.min) >= 2)) bad('enter a number from 2.');
    } else bad('unknown rule type.');
  });
  return out;
}
const or = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1]);
export function describe(r) {
  if (r.type === 'audit') {
    const actor = { any: 'Anyone', numbered: 'A numbered user', named: r.actorValue || '…', notNamed: 'Anyone except ' + (r.actorValue || '…') }[r.actor];
    const object = { any: '', foreign: ', and it does not belong to that user', unnumbered: ', and the name carries no number', named: ', and the name matches ' + (r.objectValue || '…') }[r.object];
    return `${actor}: ${or(r.actions.map((a) => ACTIONS[a].label)) || '…'}${object}.`;
  }
  if (r.type === 'group') return `A device in ${r.groups || '…'} ${{ number: 'has a primary user with another number', named: 'has a name like ' + (r.value || '…'), notNamed: 'has a name other than ' + (r.value || '…'), notManaged: 'is not in Intune' }[r.condition]}.`;
  if (r.type === 'assignment') return `${cap(or(r.objects.map((o) => OBJECTS[o])) || '…')}${{ any: '', numbered: ' of numbered users', named: ' named ' + (r.ownerValue || '…') }[r.owner]} assigned to ${or(r.targets.map((t) => (t === 'group' ? 'a group named ' + (r.targetValue || '…') : TARGETS[t]))) || '…'}.`;
  if (r.type === 'connector') return `${or(r.connectors.map((c) => CONNECTORS[c].label)) || '…'}: expires within ${r.expireDays || '…'} days${Number(r.syncDays) > 0 ? `, no contact for ${r.syncDays} days` : ''} or has a problem.`;
  if (r.type === 'request') return `${or(r.requests.map((q) => REQUESTS[q].label)) || '…'}.`;
  if (r.type === 'pattern') return `${or(r.checks.map((c) => PATTERNS[c].label)) || '…'}${r.checks.some((c) => c === 'burst' || c === 'repeat') ? ` (from ${r.min || '…'})` : ''}.`;
  if (r.type === 'failure') return `${or(r.checks.map((c) => CHECKS[c].label)) || '…'}${r.checks.some((c) => c === 'stale' || c === 'autopilot') ? ` (${r.days || '…'} days)` : ''}${Number(r.highFrom) > 0 && r.level !== 'high' ? `, important from ${on(Number(r.highFrom))}` : ''}.`;
  return `${r.platforms.length ? 'A device with ' + or(r.platforms) : 'A device'}${r.names && r.names !== '*' ? ' named ' + r.names : ''} ${CONDITIONS[r.condition].label.replace('…', r.value || '…')}.`;
}
