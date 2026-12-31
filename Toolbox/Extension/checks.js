// The list of checks. The builder page and the settings of the extension use the same code.
// E = engine.js. host and settingsHost are empty elements, errors is a list for messages.
// onChange gets the rules after every change, onOpen is called before a message leads to its row.
const BOARD = `
  <p class="legend"><span><span class="lv high">Important</span> red, on top</span><span><span class="lv normal">Normal</span> counted on the icon</span><span><span class="lv quiet">List only</span> collapsed, not counted</span><span>Select a name for limits, a note and examples.</span></p>
  <div class="board">
    <div class="cols top" aria-hidden="true"><span>Check</span><span>Off</span><span class="lv quiet">List only</span><span class="lv normal">Normal</span><span class="lv high">Important</span></div>
    <div id="checks"></div>
    <div id="own"></div>
  </div>
`;
const SETTINGS = `
  <div class="grid">
    <div class="field"><label for="interval">Check every</label><select id="interval"><option value="1">1 minute</option><option value="5">5 minutes</option><option value="15">15 minutes</option><option value="60">1 hour</option></select><span class="hint">Failures and connectors: every hour. Assignments: every 5 minutes at most.</span></div>
    <div class="field"><label for="lookbackHours">First check looks back</label><select id="lookbackHours"><option value="1">1 hour</option><option value="4">4 hours</option><option value="24">1 day</option><option value="72">3 days</option></select><span class="hint">Audit log only.</span></div>
  </div>
  <div class="field"><label for="ignoreActors">Ignore these accounts</label><input type="text" id="ignoreActors" spellcheck="false" placeholder="svc-*, admin@*"><span class="hint">Audit log only.</span></div>
  <div class="field"><label for="prefixes">Numbered users</label><input type="text" id="prefixes" spellcheck="false" placeholder="student"><span class="hint">For training and pilot tenants: the prefix of student1, student2 and so on. Rules can then compare the number of the account with the number of the device's primary user, the group or the object name.</span></div>
  <p class="hint">Text fields take several values separated by commas. <code>*</code> stands for any text, case is ignored.</p>
`;
export function createChecks(E, { host, settingsHost, errors, onChange, onOpen = () => {} }) {
  const $ = (id) => document.getElementById(id);
  host.innerHTML = '<div class="notice" id="notice" role="status" hidden><span></span><button type="button" id="undo">Undo</button></div>' + BOARD;
  settingsHost.innerHTML = SETTINGS;
  let granted = null;   // permissions the app has, if they are known
  const lacks = (r) => { const m = granted ? E.scopesFor({ rules: [{ ...r, on: true }] }).filter((s) => !granted.includes(s)) : []; return m.length ? 'needs ' + m.join(', ') : ''; };
  const DEFAULTS = {
    audit: { actions: ['wipe'], actor: 'any', actorValue: '', object: 'any', objectValue: '' },
    assignment: { objects: ['policy'], owner: 'any', ownerValue: '', targets: ['allDevices'], targetValue: '', onlyNew: true },
    device: { condition: 'noncompliant', value: '', platforms: ['Windows'], names: '*', onlyNew: true },
    connector: { connectors: ['apns', 'vpp', 'ade'], names: '*', expireDays: 60, syncDays: 3, onlyNew: false },
    request: { requests: ['approval'], onlyNew: false },
    failure: { checks: ['apps', 'policies', 'conflicts'], days: 14, highFrom: 3, onlyNew: false },
    pattern: { checks: ['burst', 'fleet', 'short', 'unassigned', 'overwrite', 'repeat'], min: 5, onlyNew: false },
    group: { groups: '', condition: 'named', value: '', author: false, onlyNew: false } };
  // Every check has one row with its own level. key = the list in the rule file
  const LIST = { failure: ['checks', E.CHECKS], connector: ['connectors', E.CONNECTORS], request: ['requests', E.REQUESTS], pattern: ['checks', E.PATTERNS], audit: ['actions', E.ACTIONS] };
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const full = (r) => ({ on: true, note: '', level: 'normal', ...copy(DEFAULTS[r.type] || {}), ...r });
  const EMPTY = { name: 'Intune Monitor', interval: 5, lookbackHours: 4, prefixes: '', ignoreActors: '', notify: 'off', banner: 'off', rules: [] };
  const normal = (saved) => { const c = E.current(saved); return { ...EMPTY, ...copy(c), rules: c.rules.map(full) }; };
  let config, rows, own, opened = '';   // rows = the fixed checks, own = rules with conditions, opened = the row that shows its settings

  // The rule file stays as it is: rules with a list of checks. Reading it fills the rows, writing it groups rows with the same settings.
  const LIMITS = { failure: ['days', 'highFrom'], connector: ['expireDays', 'syncDays', 'names'], request: [], pattern: ['min'], audit: [] };
  const uses = (x, p) => ({ days: x.key === 'stale' || x.key === 'autopilot', highFrom: x.level !== 'high', expireDays: ['apns', 'vpp', 'ade', 'appCreds'].includes(x.key), syncDays: ['vpp', 'ade', 'mtd', 'autopilot'].includes(x.key), names: x.key === 'appCreds', min: x.key === 'burst' || x.key === 'repeat' }[p] ?? true);
  const same = (a, b) => a.level === b.level && a.note === b.note && !!a.onlyNew === !!b.onlyNew && LIMITS[a.type].every((p) => !uses(a, p) || String(a[p]) === String(b[p]));
  function readRules(c) {
    config = c; own = []; opened = ''; rows = new Map();
    for (const [type, [, all]] of Object.entries(LIST)) for (const key of Object.keys(all)) {
      const x = { type, key, level: 'off', note: '', onlyNew: false };
      for (const p of LIMITS[type]) x[p] = DEFAULTS[type][p];
      rows.set(type + ':' + key, x);
    }
    for (const r of c.rules) {
      const list = LIST[r.type] && LIST[r.type][0];
      // With conditions, a name or turned off: it stays a rule of its own, so nothing gets lost
      if (!list || !r.on || !Array.isArray(r[list]) || String(r.name || '').trim() || (r.type === 'audit' && (r.actor !== 'any' || r.object !== 'any'))) { own.push(r); continue; }
      // The same check a second time, for example with another limit: it stays a rule of its own
      const second = r[list].filter((key) => {
        const x = rows.get(r.type + ':' + key);
        if (!x) return false;
        if (x.level !== 'off') return !same({ ...x, level: r.level, note: r.note, onlyNew: r.onlyNew, ...Object.fromEntries(LIMITS[r.type].map((p) => [p, r[p]])) }, x);
        Object.assign(x, { level: r.level, note: r.note || '', onlyNew: !!r.onlyNew }); for (const p of LIMITS[r.type]) x[p] = r[p];
        return false;
      });
      if (second.length) own.push({ ...r, [list]: second });
    }
  }
  readRules(normal(EMPTY));
  const openUsed = () => { for (const s of SECTIONS) s.open = !s.name.includes('single actions') || s.keys.some((k) => rows.get(k).level !== 'off'); };
  const ruleOf = (x, id = 'row') => ({ ...full({ id, type: x.type }), level: x.level === 'off' ? 'normal' : x.level, note: x.note, ...(x.type === 'audit' ? {} : { onlyNew: x.onlyNew }), ...Object.fromEntries(LIMITS[x.type].map((p) => [p, x[p]])), [LIST[x.type][0]]: [x.key] });
  let places = [];   // rule number -> row, for the list of errors
  function write() {
    const groups = [], count = {};
    for (const [key, x] of rows) {
      if (x.level === 'off') continue;
      let g = groups.find((y) => y.x.type === x.type && y.x.level === x.level && y.x.note === x.note && y.x.onlyNew === x.onlyNew && LIMITS[x.type].every((p) => !uses(x, p) || !(p in y.set) || y.set[p] === String(x[p])));
      if (!g) groups.push(g = { x, set: {}, keys: [], first: key });
      g.keys.push(x.key);
      for (const p of LIMITS[x.type]) if (uses(x, p)) { if (!(p in g.set) && p !== 'names' && !(Number(x[p]) >= ({ min: 2, days: 1, expireDays: 1 }[p] || 0))) g.first = key; g.set[p] = String(x[p]); }
    }
    const rules = groups.map((g) => { const base = `${g.x.type}-${g.x.level}`, n = count[base] = (count[base] || 0) + 1;
      return { ...ruleOf(g.x, n > 1 ? `${base}-${n}` : base), ...Object.fromEntries(LIMITS[g.x.type].map((p) => [p, p in g.set ? (p === 'names' ? g.set[p] : g.set[p] === '' ? '' : Number(g.set[p])) : DEFAULTS[g.x.type][p]])), [LIST[g.x.type][0]]: g.keys }; });
    places = [...groups.map((g) => g.first), ...own.map((r) => 'own:' + r.id)];
    config.rules = [...rules, ...own];
  }
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  let nextId = 0;
  const field = (label, control, hint) => { control.id = 'f' + (++nextId); return el('div', { className: 'field' }, el('label', { htmlFor: control.id }, label), control, ...(hint ? [el('span', { className: 'hint' }, hint)] : [])); };
  // structure = true: other fields appear or disappear, so the editor is drawn again
  const select = (o, key, options, structure) => { const s = el('select'); for (const [v, t] of Object.entries(options)) s.append(el('option', { value: v }, t)); s.value = o[key]; s.addEventListener('change', () => { o[key] = s.value; structure ? draw() : update(); }); return s; };
  const input = (o, key, placeholder, type = 'text') => { const i = el('input', { type, value: o[key] ?? '', placeholder: placeholder || '', spellcheck: false }); i.addEventListener('input', () => { o[key] = i.value; update(); }); return i; };
  const tick = (checked, text, fn) => { const c = el('input', { type: 'checkbox', id: 'f' + (++nextId), checked }); c.addEventListener('change', () => fn(c.checked)); return el('label', { className: 'tick' }, c, text); };
  const picks = (title, o, key, options, structure) => {
    const groups = new Map();
    for (const [v, t] of Object.entries(options)) {
      const g = t.group || '';
      if (!groups.has(g)) groups.set(g, el('div', {}, ...(g ? [el('h4', {}, g)] : [])));
      groups.get(g).append(tick(o[key].includes(v), t.label || t, (on) => { o[key] = Object.keys(options).filter((k) => (k === v ? on : o[key].includes(k))); structure ? draw() : update(); }));
    }
    // Without groups: one tick per cell
    const box = el('div', { className: 'picks' }, ...(groups.has('') ? groups.get('').children : groups.values()));
    if (groups.has('')) box.style.rowGap = '0';
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', title);
    return part(title, box);
  };
  const check = (o, key, text) => tick(!!o[key], text, (on) => { o[key] = on; update(); });
  const part = (title, ...kids) => el('section', { className: 'part' }, el('h3', {}, title), ...kids.filter(Boolean));
  const row = (...kids) => el('div', { className: 'grid' }, ...kids.filter(Boolean));

  // Per type: what to look for. Conditions in between, then level, note and examples from card()
  const FORMS = {
    audit: (r) => [picks('Actions', r, 'actions', E.ACTIONS), part('Conditions', row(
      field('Who', select(r, 'actor', { any: 'anyone', numbered: 'a numbered user', named: 'these accounts', notNamed: 'anyone except' }, true)),
      /named/i.test(r.actor) && field('Accounts', input(r, 'actorValue', 'admin@*, svc-*'), 'User principal names.'),
      field('On what', select(r, 'object', { any: 'anything', named: 'objects or devices named', foreign: 'something of another user (number)', unnumbered: 'an object without a number' }, true)),
      r.object === 'named' && field('Names', input(r, 'objectValue', 'KIOSK-*, Win Baseline*'))))],
    assignment: (r) => [picks('Objects', r, 'objects', E.OBJECTS), picks('Assigned to', r, 'targets', E.TARGETS, true), part('Conditions', row(
      field('Which objects', select(r, 'owner', { any: 'all', named: 'objects named', numbered: 'objects of numbered users' }, true)),
      r.owner === 'named' && field('Object names', input(r, 'ownerValue', 'TEST-*')),
      r.targets.includes('group') && field('Group names', input(r, 'targetValue', 'All Company*'))))],
    device: (r) => [(r.value = E.CONDITIONS[r.condition].unit ? r.value || String(E.CONDITIONS[r.condition].value) : '', part('Conditions', row(
      field('The device', select(r, 'condition', Object.fromEntries(Object.entries(E.CONDITIONS).map(([k, c]) => [k, c.label])), true)),
      E.CONDITIONS[r.condition].unit && field('Limit', input(r, 'value', '', 'number'), E.CONDITIONS[r.condition].unit),
      field('Device names', input(r, 'names', '*'))))), picks('Platforms', r, 'platforms', Object.fromEntries(E.PLATFORMS.map((p) => [p, p])))],
    group: (r) => [part('Conditions', row(
      field('Group name', input(r, 'groups', 'Kiosk*'), '{N} = number, e.g. Student{N}Devices'),
      field('Report a device that', select(r, 'condition', { named: 'is named', notNamed: 'is not named', notManaged: 'is not in Intune', number: 'belongs to a user with another number' }, true)),
      /named/i.test(r.condition) && field('Device names', input(r, 'value', 'KIOSK-*'))), check(r, 'author', 'Name the account that added the device (needs AuditLog.Read.All)'))],
    connector: (r) => [picks('Connectors and tokens', r, 'connectors', E.CONNECTORS, true), part('Conditions', row(
      field('Expires within', input(r, 'expireDays', '60', 'number'), 'Days. Reported again 30 days before, 7 days before and after expiry.'),
      field('No contact for', input(r, 'syncDays', '3', 'number'), 'Days. 0 = off.'),
      r.connectors.includes('appCreds') && field('App names', input(r, 'names', '*'))))],
    failure: (r) => { const days = r.checks.some((c) => c === 'stale' || c === 'autopilot'), from = r.level !== 'high';
      return [picks('Failures', r, 'checks', E.CHECKS, true), (days || from) && part('Conditions', row(
        days && field('Days', input(r, 'days', '14', 'number'), 'Without contact, and look back for Autopilot.'),
        from && field('Important from', input(r, 'highFrom', '3', 'number'), 'Devices. 0 = never.')))]; },
    pattern: (r) => [picks('Patterns', r, 'checks', E.PATTERNS, true), r.checks.some((c) => c === 'burst' || c === 'repeat') && part('Conditions', row(field('From', input(r, 'min', '5', 'number'), 'Things or repeats without a break of 30 minutes.')))],
    request: (r) => [picks('Requests and issues', r, 'requests', E.REQUESTS)]
  };
  const KIND = {
    failure: ['Failures', 'Apps, policies, scripts, Autopilot, Defender, LAPS, BitLocker'],
    connector: ['Connectors and tokens', 'Apple certificates and tokens, Managed Google Play, Mobile Threat Defense, app secrets'],
    request: ['Requests and issues', 'Waiting approvals, elevation requests, open Intune service issues'],
    pattern: ['Audit log patterns', 'Conclusions from several entries: mass deletes, rollouts without a pilot, short or missing assignments'],
    audit: ['Audit log with conditions', 'Only certain accounts, objects or devices'],
    assignment: ['Assignments', 'Policies and apps assigned to All devices, All users or a group'],
    device: ['Device state', 'Noncompliant, not synced, not encrypted or low on disk space, one finding per device'],
    group: ['Group members', 'Devices that should not be in a group'] };
  // Title of a rule: your name, otherwise what it looks for
  const SHORT = { apps: 'apps', policies: 'policies', conflicts: 'conflicts', compliance: 'compliance', autopilot: 'Autopilot', remediations: 'remediations', scripts: 'scripts', actions: 'remote actions', stale: 'devices without contact', defender: 'Defender', malware: 'malware', laps: 'LAPS', bitlocker: 'BitLocker',
    apns: 'Apple push certificate', vpp: 'VPP', ade: 'ADE', play: 'Google Play', mtd: 'Mobile Threat Defense', appCreds: 'app secrets', burst: 'mass deletes', fleet: 'no pilot group', short: 'short assignments', unassigned: 'not assigned', overwrite: 'overwritten changes', repeat: 'repeated actions', approval: 'approvals', elevation: 'EPM requests', health: 'service issues' };
  const first = (names) => names.length > 4 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
  const auto = (r) => {
    const t = { failure: () => first(r.checks.map((c) => SHORT[c])), request: () => first(r.requests.map((q) => SHORT[q])), pattern: () => first(r.checks.map((c) => SHORT[c])),
      connector: () => first(r.connectors.map((c) => (c === 'autopilot' ? 'Autopilot sync' : SHORT[c]))),
      audit: () => first(r.actions.map((a) => E.ACTIONS[a].label.replace(/ \(.*/, '').replace(/^./, (x) => x.toLowerCase()))),
      assignment: () => r.targets.length && 'Assigned to ' + first(r.targets.map((x) => (x === 'group' ? r.targetValue || 'a group' : E.TARGETS[x]))),
      device: () => 'Device ' + E.CONDITIONS[r.condition].label.replace('…', r.value || '…'), group: () => r.groups && 'Group ' + r.groups }[r.type]();
    return t ? t[0].toUpperCase() + t.slice(1) : KIND[r.type][0];
  };
  const titleOf = (r) => String(r.name || '').trim() || auto(r);
  const LEVEL = { off: 'Off', quiet: 'List only', normal: 'Normal', high: 'Important' };
  const labelOf = (x) => LIST[x.type][1][x.key].label;
  const SECTIONS = [];
  for (const [key, x] of rows) {
    const t = LIST[x.type][1][x.key], name = { failure: t.group, connector: 'Connectors and tokens', request: 'Approvals and service health', pattern: 'Audit log: conclusions from several entries', audit: 'Audit log: single actions' }[x.type];
    let s = SECTIONS.find((y) => y.name === name);
    if (!s) SECTIONS.push(s = { name, keys: [], open: true });
    s.keys.push(key);
  }
  openUsed();
  const limits = (x) => {
    const t = [];
    if (x.type === 'failure') { if (uses(x, 'days')) t.push(`${x.days || '…'} days`); if (uses(x, 'highFrom') && Number(x.highFrom) > 0) t.push(`important from ${x.highFrom} devices`); }
    if (x.type === 'connector') { if (uses(x, 'expireDays')) t.push(`${x.expireDays || '…'} days before expiry`); if (uses(x, 'syncDays') && Number(x.syncDays) > 0) t.push(`${x.syncDays} days without contact`); if (x.key === 'appCreds' && x.names !== '*') t.push(x.names); }
    if (uses(x, 'min') && x.type === 'pattern') t.push(`from ${x.min || '…'}`);
    if (x.onlyNew) t.push('only new'); if (x.note) t.push('with note');
    return t.join(', ');
  };

  // One line: name, then the four levels. body = settings below the line
  function line(key, name, level, set, body) {
    const open = opened === key, id = key.replace(/\W/g, '-');
    const b = el('button', { type: 'button', className: 'm-open', id: 'open-' + id }, el('span', { className: 'm-name' }, name), el('span', { className: 'm-text' }));
    b.setAttribute('aria-expanded', String(open));
    b.addEventListener('click', () => { opened = open ? '' : key; draw(); });
    const cells = Object.entries(LEVEL).map(([v, t]) => {
      const c = el('input', { type: 'radio', name: 'level-' + id, id: `level-${id}-${v}`, className: v, checked: level === v, title: t });
      c.setAttribute('aria-label', `${name}: ${t}`);
      c.addEventListener('change', () => { set(v); draw(); });
      return el('label', { className: 'cell' }, c);
    });
    const box = el('div', { className: `m-row${open ? ' open' : ''}${level === 'off' ? ' off' : ''}` }, el('div', { className: 'cols' }, b, ...cells), ...(open ? [el('div', { className: 'edit', id: 'editor' }, ...body())] : []));
    box.dataset.key = key;
    return box;
  }
  const button = (text, fn) => { const b = el('button', { type: 'button' }, text); b.addEventListener('click', fn); return b; };
  const examples = () => part('Examples', el('p', { className: 'hint' }, 'Made-up cases, checked with the code of the extension.'), el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Case'), el('th', {}, 'Result'))), el('tbody', { id: 'preview' })));
  const noteField = (r) => field('Your note', input(r, 'note', 'e.g. what to do'), 'Optional, shown with every finding.');
  const newOnly = (r) => check(r, 'onlyNew', 'Only new findings: skip what exists at the first check');

  function checkEditor(x) {
    const f = { days: () => field('Days', input(x, 'days', '14', 'number'), x.key === 'stale' ? 'Without contact.' : 'Look back.'), highFrom: () => field('Important from', input(x, 'highFrom', '3', 'number'), 'Devices. 0 = never.'),
      expireDays: () => field('Expires within', input(x, 'expireDays', '60', 'number'), 'Days. Reported again 30 days before, 7 days before and after expiry.'), syncDays: () => field('No contact for', input(x, 'syncDays', '3', 'number'), 'Days. 0 = off.'),
      names: () => field('App names', input(x, 'names', '*')), min: () => field('From', input(x, 'min', '5', 'number'), 'Things or repeats without a break of 30 minutes.') };
    const used = LIMITS[x.type].filter((p) => uses(x, p)), all = used.filter((p) => ['highFrom', 'expireDays', 'syncDays'].includes(p));
    return [part('Settings', row(...used.map((p) => f[p]()), noteField(x)), x.type !== 'audit' && newOnly(x),
      el('div', { className: 'bar' }, ...(all.length ? [button(x.type === 'failure' ? 'Use "Important from" for all failures' : 'Use these limits for all connectors', () => replace('Limits copied.', () => { for (const y of rows.values()) if (y.type === x.type) for (const p of all) y[p] = x[p]; }))] : []),
        button(x.type === 'audit' ? 'Add a rule with conditions' : 'Add a second rule for this check', () => add({ ...ruleOf(x, newId()), name: '' })))), examples()];
  }
  function ownEditor(r, i) {
    return [el('p', { className: 'full', id: 'full' }), ...FORMS[r.type](r).filter(Boolean),
      part('Name and note', row(field('Name', input(r, 'name', auto(r)), 'Optional, for this list.'), noteField(r)), r.type !== 'audit' && newOnly(r),
        el('div', { className: 'bar' }, button('Copy rule', () => { const c = { ...copy(r), id: newId() }; own.splice(i + 1, 0, c); opened = 'own:' + c.id; draw(); }), button('Remove rule', () => replace(`"${titleOf(r)}" removed.`, () => { own.splice(i, 1); opened = ''; })))), examples()];
  }
  function add(r) { own.push(r); goTo('own:' + r.id); }
  function goTo(key) { opened = key; const s = SECTIONS.find((x) => x.keys.includes(key)); if (s) s.open = true; draw(); const n = document.querySelector('.m-row.open'); if (n) { n.scrollIntoView({ block: 'center' }); n.querySelector('.m-open').focus({ preventScroll: true }); } }
  const kinds = () => el('div', { className: 'kinds' }, ...['audit', 'assignment', 'device', 'group'].map((type) => {
    const [t, hint] = KIND[type], b = el('button', { type: 'button' }, el('b', {}, '+ ' + t), el('span', { className: 'hint' }, hint)); b.dataset.add = type;
    b.addEventListener('click', () => add(full({ id: newId(), type })));
    return b; }));
  const newId = () => 'r' + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');

  // Changes that throw rules away can be undone once
  let before = null, last = '';
  function replace(text, fn) {
    const old = { config: copy(config), rows: new Map([...rows].map(([k, x]) => [k, { ...x }])), own: copy(own), opened };
    fn(); draw();
    before = old; $('notice').firstChild.textContent = text; $('notice').hidden = false;
  }
  $('undo').addEventListener('click', () => { if (before) ({ config, rows, own, opened } = before); before = null; $('notice').hidden = true; draw(); });

  function draw() {
    for (const k of ['interval', 'lookbackHours', 'ignoreActors', 'prefixes']) $(k).value = config[k];
    const focus = document.activeElement && document.activeElement.id;   // the same field has the same ID after drawing
    nextId = 0;
    $('checks').replaceChildren(...SECTIONS.map((s) => {
      const d = el('details', { open: s.open }, el('summary', {}, el('span', {}, s.name), el('span', { className: 'hint' })), ...s.keys.map((key) => { const x = rows.get(key); return line(key, labelOf(x), x.level, (v) => { x.level = v; }, () => checkEditor(x)); }));
      d.addEventListener('toggle', () => { s.open = d.open; });
      return d;
    }));
    $('own').replaceChildren(el('details', { open: true }, el('summary', {}, el('span', {}, 'Your own rules'), el('span', { className: 'hint' }, 'With conditions, as many as you need. If several rules match, the highest level counts.')),
      ...own.map((r, i) => line('own:' + r.id, titleOf(r), r.on ? r.level : 'off', (v) => { r.on = v !== 'off'; if (r.on) r.level = v; }, () => ownEditor(r, i))), kinds()));
    if (focus && $(focus) && document.activeElement !== $(focus)) $(focus).focus({ preventScroll: true });
    update();
  }

  /* ---------- preview ---------- */
  function samples(config) {
    const p = E.list(config.prefixes)[0], [u1, u2] = p ? [p + '1', p + '2'] : ['alex', 'sam'], up = (u) => u + '@contoso.com';
    const now = Date.now(), at = (h) => new Date(now - h * 36e5).toISOString();
    const dev = (id, deviceName, u, more) => ({ id, azureADDeviceId: 'aad-' + id, deviceName, userPrincipalName: u ? up(u) : '', operatingSystem: 'Windows', complianceState: 'compliant', isEncrypted: true, freeStorageSpaceInBytes: 1e11, lastSyncDateTime: at(1), enrolledDateTime: at(2000), ...more });
    const d1 = dev('d1', 'PC-' + u1.toUpperCase(), u1), d2 = dev('d2', 'PC-' + u2.toUpperCase(), u2), kiosk = dev('d3', 'KIOSK-01', '');
    const memory = () => ({ names: {}, creators: {}, devices: Object.fromEntries([d1, d2, kiosk].map((d) => [d.id, { name: d.deviceName, upn: d.userPrincipalName }])) });
    const audit = (text, u, activityType, displayName, resourceId) => ({ type: 'audit', text, run: () => E.checkAudit([{ id: text, activityDateTime: at(0), activityType, activityResult: 'Success', actor: { userPrincipalName: up(u) }, resources: [{ displayName, resourceId: resourceId || 'x' }] }], memory(), config) });
    const allDevices = { target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget' } }, allUsers = { target: { '@odata.type': '#microsoft.graph.allLicensedUsersAssignmentTarget' } }, group = (groupId) => ({ target: { '@odata.type': '#microsoft.graph.groupAssignmentTarget', groupId } });
    const assign = (text, name, kind, a, g) => ({ type: 'assignment', text, run: () => E.checkAssignments([{ id: name, name, kind, assignments: [a] }], { g: g || '' }, {}, config) });
    const device = (text, more) => ({ type: 'device', text, run: () => E.checkDevices([dev('s', 'PC-0815', u1, more)], config, now) });
    const inDays = (d) => new Date(now + d * 864e5 + 36e5).toISOString();
    const connector = (text, kind, body) => ({ type: 'connector', text, run: () => E.checkConnectors(E.connectorRows(kind, body), config, now) });
    const request = (text, kind, o) => ({ type: 'request', text, run: () => E.checkRequests({ [kind]: [{ id: 'q', ...o }] }, config) });
    // Failures: made-up answers, the shape is the one of Graph
    const failure = (text, check, data, devices) => ({ type: 'failure', text, run: () => E.checkFailures({ [check]: data }, devices || [d1, d2], config, now) });
    const appFails = (n, name) => [{ row: { ApplicationId: 'a', DisplayName: name, FailedDeviceCount: n }, rows: [{ DeviceId: 'd1', DeviceName: d1.deviceName, InstallState: 2, HexErrorCode: '0x87D30006', AppInstallStateDetails_loc: 'Invalid detection rule or unable to parse detection rule.', LastModifiedDateTime: at(2) }] }];
    const policy = (name, more) => [{ row: { PolicyId: 'p', PolicyName: name, NumberOfNonCompliantOrErrorDevices: 0, NumberOfConflictDevices: 0, ...more }, rows: [] }];
    // [hours ago, account, activity, name, object ID, target]
    const pattern = (text, ...events) => ({ type: 'pattern', text, run: () => E.checkPatterns(E.changeRows(events.map(([h, u, activityType, displayName, resourceId, to], i) => ({ id: 'e' + i, activityDateTime: at(h), activityType, actor: { userPrincipalName: up(u) }, resources: [{ displayName, resourceId }, ...(to ? [{ modifiedProperties: [{ displayName: 'Target.Type', newValue: to + 'AssignmentTarget' }, { displayName: 'Target.GroupId', newValue: to === 'Group' ? 'g' : '<null>' }] }] : [])] }))), memory(), config, now) });
    const POLICY = 'DeviceManagementConfigurationPolicy';
    const out = [
      pattern('admin deletes 8 apps within 7 minutes', ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => [2 + n / 60, 'admin', 'Delete MobileApp', 'App ' + (n + 1), 'a' + n])),
      pattern(`${u1} assigns a new policy directly to All devices`, [3, u1, 'Create ' + POLICY, 'Win Power Settings', 'p'], [2.9, u1, `Create ${POLICY}Assignment`, 'Win Power Settings', 'p', 'AllDevices']),
      pattern(`${u1} deletes a policy 40 minutes after assigning it`, [3, u1, `Create ${POLICY}Assignment`, 'Win USB Block', 'p', 'Group'], [2.33, u1, 'Delete ' + POLICY, 'Win USB Block', 'p']),
      pattern(`${u2} creates an update ring and never assigns it`, [30, u2, 'Create DeviceConfiguration', 'Broad Ring', 'p']),
      pattern(`${u2} changes a policy 25 minutes after ${u1}`, [3, u1, 'Patch ' + POLICY, 'Win Firewall', 'p'], [2.58, u2, 'Patch ' + POLICY, 'Win Firewall', 'p']),
      pattern(`${u2} syncs the same device 6 times`, ...[0, 1, 2, 3, 4, 5].map((n) => [1 + n / 20, u2, 'syncDevice ManagedDevice', 'syncDevice', 'd1'])),
      failure('The app "Citrix Workspace" fails on 12 devices', 'apps', appFails(12, 'Citrix Workspace')), failure('The app "VLC" fails on 1 device', 'apps', appFails(1, 'VLC')),
      failure('The policy "iOS VPN" has an error on 1 device', 'policies', policy('iOS VPN', { NumberOfNonCompliantOrErrorDevices: 1 })), failure('"Win Edge Baseline" conflicts on 2 devices', 'conflicts', policy('Win Edge Baseline', { NumberOfConflictDevices: 2 })),
      failure('5 devices do not meet the policy "Win Compliance"', 'compliance', policy('Win Compliance', { NumberOfNonCompliantOrErrorDevices: 5 })),
      failure('An Autopilot deployment failed yesterday', 'autopilot', [{ id: 'e', deviceId: 'd1', managedDeviceName: 'PC-NEW', accountSetupStatus: 'failure', deploymentEndDateTime: at(24) }]),
      failure('The remediation "BIOS update" does not help on 2 devices', 'remediations', [{ row: { id: 'r', displayName: 'BIOS update', runSummary: { issueReoccurredDeviceCount: 2 } }, rows: [] }]),
      failure('A wipe has waited for 2 days', 'actions', [{ action: 'factoryReset', actionState: 'pending', managedDeviceId: 'd1', initiatedByUserPrincipalName: up(u2), requestDateTime: at(49) }]),
      failure('PC-0815 had no contact for 20 days', 'stale', [], [dev('s', 'PC-0815', u1, { lastSyncDateTime: at(480) })]),
      failure('Real-time protection is off on 1 device', 'defender', [{ DeviceId: 'd1', MalwareProtectionEnabled: true, RealTimeProtectionEnabled: false, LastReportedDateTime: at(3) }]),
      failure('A LAPS password is 10 days overdue', 'laps', [{ id: 'aad-d1', refreshDateTime: at(240) }], [d1]), failure('Entra ID has no recovery key for an encrypted device', 'bitlocker', [], [d1]),
      audit(`${u1} wipes the own device ${d1.deviceName}`, u1, 'wipe ManagedDevice', 'wipe', 'd1'),
      audit(`${u1} wipes ${d2.deviceName}, the device of ${u2}`, u1, 'wipe ManagedDevice', 'wipe', 'd2'),
      audit('admin deletes the device KIOSK-01', 'admin', 'Delete ManagedDevice', '', 'd3'),
      audit(`${u1} deletes the policy "${u1}-Edge"`, u1, 'Delete DeviceManagementConfigurationPolicy', u1 + '-Edge'),
      audit(`${u1} deletes the policy "${u2}-Edge"`, u1, 'Delete DeviceManagementConfigurationPolicy', u2 + '-Edge'),
      audit(`${u1} changes the assignment of "Win Baseline"`, u1, 'Create DeviceManagementConfigurationPolicyAssignment', 'Win Baseline'),
      audit('admin deletes the app "7-Zip"', 'admin', 'Delete MobileApp', '7-Zip'),
      audit(`${u1} creates the script "Set-Wallpaper"`, u1, 'createDeviceManagementScript DeviceManagementScript', 'Set-Wallpaper'),
      audit('admin changes a role assignment', 'admin', 'Create RoleAssignment', 'Help desk'),
      assign(`The policy "${u1}-Edge" is assigned to All devices`, u1 + '-Edge', 'policy', allDevices),
      assign('The app "7-Zip" is assigned to All users', '7-Zip', 'app', allUsers),
      assign(`The update ring "${u1}-Ring" is assigned to the group "${u2} devices"`, u1 + '-Ring', 'ring', group('g'), u2 + ' devices'),
      device('PC-0815 is noncompliant', { complianceState: 'noncompliant' }), device('PC-0815 last synced 10 days ago', { lastSyncDateTime: at(240) }),
      device('PC-0815 is not encrypted', { isEncrypted: false }), device('PC-0815 has 3 GB free', { freeStorageSpaceInBytes: 3 * 2 ** 30 }),
      connector('The Apple MDM push certificate expires in 20 days', 'apns', { expirationDateTime: inDays(20) }),
      connector('The ADE token "iPads" expired yesterday', 'ade', { value: [{ id: 't', tokenName: 'iPads', tokenExpirationDateTime: inDays(-1.5) }] }),
      connector('Defender for Endpoint had no contact for 5 days', 'mtd', { value: [{ id: 'm', partnerState: 'enabled', lastHeartbeatDateTime: at(121) }] }),
      connector('A secret of the app "Backup" expires in 10 days', 'appCreds', { value: [{ id: 'a', displayName: 'Backup', passwordCredentials: [{ keyId: 'k', endDateTime: inDays(10) }] }] }),
      request(`${u1} waits for a second admin to approve a script`, 'approval', { status: 'needsApproval', payloadOperation: 'Create', payloadName: 'Set-Wallpaper' }),
      request(`${u1} asks to run setup.exe elevated`, 'elevation', { status: 'pending', requestedByUserPrincipalName: up(u1) }),
      request('Microsoft reports an open Intune incident', 'health', { classification: 'incident', title: 'Delayed check-ins' })];
    for (const g of new Set(config.rules.filter((r) => r.on && r.type === 'group' && r.groups.trim()).map((r) => r.groups.trim().replace(/\{N\}/gi, '1').replace(/\*/g, 'A')))) for (const d of [d2, kiosk]) out.push({ type: 'group', text: `${d.deviceName} is a member of ${g}`, run: () => E.checkGroups([{ id: 'g', displayName: g, members: [{ id: d.id, deviceId: 'aad-' + d.id, displayName: d.deviceName }] }], [d1, d2, kiosk], config) });
    return out;
  }

  /* ---------- output ---------- */
  function update() {
    write();
    const mark = (key, text, name) => { const n = document.querySelector(`[data-key="${key}"]`); n.querySelector('.m-text').textContent = text; if (name) n.querySelector('.m-name').textContent = name; };
    for (const [key, x] of rows) mark(key, [x.level === 'off' ? '' : limits(x), lacks(ruleOf(x))].filter(Boolean).join(', '));
    for (const r of own) mark('own:' + r.id, [r.name ? auto(r) : KIND[r.type][0], lacks({ ...r, on: true })].filter(Boolean).join(', '), titleOf(r));
    SECTIONS.forEach((s, i) => { $('checks').children[i].querySelector('summary .hint').textContent = `${s.keys.filter((k) => rows.get(k).level !== 'off').length} of ${s.keys.length} on`; });
    const nameOf = (i) => (places[i].startsWith('own:') ? titleOf(config.rules[i]) : labelOf(rows.get(places[i])));
    const p = E.problems(config);
    errors.replaceChildren(...p.map((t) => {
      const m = /^Rule (\d+): (.*)$/s.exec(t);
      if (!m) return el('li', {}, t.replace('at least one rule', 'at least one check'));
      const b = button(`${nameOf(m[1] - 1)}: ${m[2].replace('in step 1', 'under "Numbered users"')}`, () => { onOpen(); goTo(places[m[1] - 1]); }); return el('li', {}, b);
    }));
    const on = [...[...rows.values()].filter((x) => x.level !== 'off').map((x) => [labelOf(x), ruleOf(x)]), ...own.filter((r) => r.on).map((r) => [titleOf(r), r])];
    const users = new Map(E.scopesFor(config).map((s) => [s, []]));
    for (const [name, r] of on) for (const s of E.scopesFor({ ...config, rules: [r] })) if (users.has(s)) users.get(s).push(name);
    if (opened && $('preview')) {
      const mine = opened.startsWith('own:') && own.find((r) => 'own:' + r.id === opened), r = mine ? { ...mine, on: true } : ruleOf(rows.get(opened));
      if (mine) $('full').textContent = E.describe(mine);
      const hits = samples({ ...config, rules: [r] }).filter((x) => x.type === r.type).map((x) => { let f; try { f = x.run()[0]; } catch { f = null; } return [x.text, f]; }).filter(([, f]) => mine || f);
      $('preview').replaceChildren(...hits.map(([text, f]) => el('tr', {}, el('td', {}, text), el('td', {}, el('span', { className: 'lv ' + (f ? f.level : 'none') }, f ? LEVEL[f.level] : 'Not reported')))));
      $('preview').closest('section').hidden = !hits.length && !mine;
      if (!hits.length) $('preview').replaceChildren(el('tr', {}, el('td', { colSpan: 2, className: 'hint' }, 'Enter a group name to see examples.')));
    }
    const text = JSON.stringify(config);
    if (last && text !== last) { $('notice').hidden = true; before = null; }
    last = text;
    onChange({ config, text, problems: p, count: on.length, scopes: users });
  }

  for (const k of ['ignoreActors', 'prefixes']) $(k).addEventListener('input', () => { config[k] = $(k).value; update(); });
  for (const k of ['interval', 'lookbackHours']) $(k).addEventListener('change', () => { config[k] = Number($(k).value); update(); });

  return {
    get config() { return config; },
    normal, update,
    // text: shows a message with Undo
    load(c, text) { const fn = () => { readRules(normal(c)); openUsed(); }; if (text) replace(text, fn); else { fn(); draw(); before = null; $('notice').hidden = true; } },
    // One button per starting point. It only fills the list, with Undo.
    startWith(box, { START, TEMPLATES }) {
      box.className = 'start-with';
      box.append(...Object.entries(START).map(([key, label]) => { const b = button(label, () => this.load(TEMPLATES[key], `Checks replaced with "${label}".`)); b.dataset.tpl = key; return b; }));
    },
    // From a stored copy, which can be unfinished
    known: (r) => !!(r && DEFAULTS[r.type]),
    setGranted(list) { granted = list; update(); },
    goTo(key) { if (rows.has(key) || own.some((r) => 'own:' + r.id === key)) goTo(key); },
    first
  };
}
