// Starting points of the check list, the same in the builder and in the settings of the extension
export const START = { admin: 'Failures', changes: 'Failures and changes', course: 'Course', empty: 'Empty' };
export const TEMPLATES = {
  admin: { name: 'Intune Monitor', interval: 5, lookbackHours: 4, prefixes: '', ignoreActors: '', notify: 'off', banner: 'card', rules: [
    { type: 'failure', checks: ['apps', 'policies', 'scripts', 'remediations'], days: 14, highFrom: 3, level: 'normal' },
    { type: 'failure', checks: ['conflicts', 'autopilot', 'defender', 'malware'], days: 7, highFrom: 0, level: 'high' },
    { type: 'failure', checks: ['compliance', 'actions', 'stale', 'laps', 'bitlocker'], days: 14, highFrom: 0, level: 'normal' },
    { type: 'connector', connectors: ['apns', 'vpp', 'ade', 'play', 'mtd', 'autopilot'], names: '*', expireDays: 60, syncDays: 3, level: 'high' },
    { type: 'request', requests: ['approval', 'elevation', 'security', 'health'], level: 'normal' },
    { type: 'pattern', checks: ['burst', 'fleet', 'short', 'unassigned', 'overwrite', 'repeat'], min: 5, level: 'normal' }] },
  changes: { name: 'Intune Monitor', interval: 5, lookbackHours: 4, prefixes: '', ignoreActors: '', notify: 'off', banner: 'card', rules: [
    { type: 'failure', checks: ['apps', 'policies', 'scripts', 'remediations'], days: 14, highFrom: 3, level: 'normal' },
    { type: 'failure', checks: ['conflicts', 'autopilot', 'defender', 'malware'], days: 7, highFrom: 0, level: 'high' },
    { type: 'failure', checks: ['compliance', 'actions', 'stale', 'laps', 'bitlocker'], days: 14, highFrom: 0, level: 'normal' },
    { type: 'connector', connectors: ['apns', 'vpp', 'ade', 'play', 'mtd', 'autopilot'], names: '*', expireDays: 60, syncDays: 3, level: 'high' },
    { type: 'request', requests: ['approval', 'elevation', 'security', 'health'], level: 'normal' },
    { type: 'pattern', checks: ['burst', 'fleet', 'short', 'unassigned', 'overwrite', 'repeat'], min: 5, level: 'normal' },
    { type: 'audit', actions: ['wipe', 'retire', 'deleteDevice'], actor: 'any', object: 'any', level: 'high' },
    { type: 'audit', actions: ['deletePolicy', 'deleteApp', 'deleteScript'], actor: 'any', object: 'any', level: 'high' },
    { type: 'audit', actions: ['roles', 'approval'], actor: 'any', object: 'any', level: 'high' },
    { type: 'audit', actions: ['changePolicy', 'assignment'], actor: 'any', object: 'any', level: 'quiet' }] },
  // Participants with numbered accounts, groups and objects in one tenant: etc3, Student3Devices, etc3-Policy
  course: { name: 'Intune Monitor', interval: 1, lookbackHours: 4, prefixes: 'etc, student', ignoreActors: '', notify: 'off', banner: 'card', rules: [
    { type: 'group', name: 'Foreign device in a participant group', groups: 'Student{N}Devices', condition: 'number', author: true, onlyNew: false, level: 'high' },
    { type: 'assignment', name: 'Assigned to a group of someone else', objects: ['policy', 'ring', 'compliance', 'app', 'script'], owner: 'numbered', targets: ['allDevices', 'allUsers', 'foreign', 'other'], onlyNew: false, level: 'high' },
    { type: 'audit', name: 'Wipe, retire or delete a device of someone else', actions: ['wipe', 'retire', 'deleteDevice', 'freshStart'], actor: 'numbered', object: 'foreign', level: 'high' },
    { type: 'audit', name: 'Change an object of someone else', actions: ['changePolicy', 'deletePolicy', 'changeApp', 'deleteApp', 'changeScript', 'deleteScript', 'assignment'], actor: 'numbered', object: 'foreign', level: 'high' },
    { type: 'connector', connectors: ['apns', 'vpp', 'ade', 'play', 'mtd', 'autopilot'], names: '*', expireDays: 60, syncDays: 3, level: 'normal' }] },
  empty: { name: 'Intune Monitor', interval: 5, lookbackHours: 4, prefixes: '', ignoreActors: '', notify: 'off', banner: 'card', rules: [] }
};
for (const t of Object.values(TEMPLATES)) t.rules = t.rules.map((r, i) => ({ id: 'r' + (i + 1), on: true, note: '', ...r }));
