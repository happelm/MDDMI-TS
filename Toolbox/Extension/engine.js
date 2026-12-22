// Rule engine: data in, findings out. No browser API and no network here. The builder page uses the same file for its preview.

export const LEVELS = { high: 'Important', normal: 'Notification', quiet: 'List only' };
const RANK = { quiet: 0, normal: 1, high: 2 };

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
export const OBJECTS = { policy: 'configuration policies', ring: 'update rings', compliance: 'compliance policies', app: 'apps' };
export const TARGETS = { allDevices: 'All devices', allUsers: 'All users', foreign: 'a group with another number', any: 'anything', group: 'a group named' };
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
      const detail = dev ? `Primary user ${dev.upn ? shortUser(dev.upn) : 'none'}.`
        : !name ? `The audit log carries no name, only the ID ${res.resourceId}.`
        : r.object === 'foreign' ? (owner !== null ? `It belongs to number ${owner}.` : 'It carries no number, maybe an object of the admin.')
        : `${type}.`;
      out.push({ id: 'audit:' + e.id, source: 'audit', rule: r.id, level: r.level, time: e.activityDateTime, link: '',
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
        out.push({ id: `group:${g.id}:${m.id}`, source: 'group', rule: r.id, level: r.level, title, text: text + note(r), link: groupLink(g.id), groupId: g.id, memberId: m.id });
      }
    }
  }
  return collect(out);
}

/* ---------- assignments ---------- */
/* objects = [{id, name, kind: policy|ring|compliance|app, assignments}], groupNames = {groupId: displayName} */
export function checkAssignments(objects, groupNames, creators, config) {
  const num = numbering(config), out = [];
  const KIND = { policy: 'Configuration policy', ring: 'Update ring', compliance: 'Compliance policy', app: 'App' };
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
        text: `${c.text(d)} Primary user ${d.userPrincipalName ? shortUser(d.userPrincipalName) : 'none'}.` + note(r), link: '' });
    }
  }
  return collect(out);
}

/* ---------- stored list ---------- */
/* Returns {list, fresh, baselined}. fresh = findings that need a notification.
   State findings (group, assignment, device) are resolved when the problem is gone; checked names the sources that really ran.
   A rule with onlyNew does not report what already exists at its first check. */
export function mergeFindings(old, found, checked, config, baselined, now) {
  const byId = new Map(old.map((f) => [f.id, { ...f }])), seen = new Set(found.map((f) => f.id)), fresh = [];
  const onlyNew = new Set(config.rules.filter((r) => r.onlyNew && r.type !== 'audit' && !baselined.includes(r.id)).map((r) => r.id));
  for (const f of found) {
    const prev = byId.get(f.id);
    if (!prev || prev.state === 'resolved') {
      const known = !prev && onlyNew.has(f.rule);
      const item = { ...f, time: f.time || now, state: known ? 'known' : 'open' };
      byId.set(f.id, item);
      if (!known && f.level !== 'quiet') fresh.push(item);
    } else byId.set(f.id, { ...prev, title: f.title, level: f.level, rule: f.rule, text: prev.by ? f.text + ' ' + prev.by : f.text });
  }
  for (const f of byId.values()) if (f.source !== 'audit' && f.source !== 'sample' && checked.includes(f.source) && !seen.has(f.id) && f.state !== 'resolved') { f.state = 'resolved'; f.resolvedAt = now; }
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
    if (r.type === 'assignment') { s.add('GroupMember.Read.All'); if (r.objects.includes('app')) s.add('DeviceManagementApps.Read.All'); if (r.objects.some((o) => o !== 'app')) s.add('DeviceManagementConfiguration.Read.All'); }
  }
  return [...s].sort();
}
export function problems(config) {
  const out = [];
  if (!config || !Array.isArray(config.rules)) return ['This is not a rule file of the Intune monitor.'];
  if (!String(config.name || '').trim()) out.push('Enter a name for the extension.');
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
  return `${r.platforms.length ? 'A device with ' + or(r.platforms) : 'A device'}${r.names && r.names !== '*' ? ' named ' + r.names : ''} ${CONDITIONS[r.condition].label.replace('…', r.value || '…')}.`;
}
