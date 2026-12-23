import { conflictScript } from './engine.js';
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const id = new URLSearchParams(location.search).get('policy') || '';
const note = (text, cls = 'muted') => $('notes').append(el('p', cls, text));

function draw(c) {
  const script = conflictScript({ id: 'failure:conflicts:' + id, title: `"${c.name}" conflicts on ${c.count === 1 ? '1 device' : c.count + ' devices'}` });
  const more = c.count - Math.min(3, c.devices.length);
  $('title').textContent = c.settings.length ? 'In conflict: ' + c.settings.map((s) => s.name).join(', ') : `"${c.name}" is in conflict`;
  $('intro').textContent = [c.settings.map((s) => s.path).filter(Boolean).join(', '), `On ${c.devices.slice(0, 3).join(', ')}${more > 0 ? ` and ${more} more` : ''}`].filter(Boolean).join(' · ');
  $('script').hidden = !script;
  $('script').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(script); $('script').textContent = 'Copied'; } catch { $('script').textContent = 'The browser did not allow copying'; }
    setTimeout(() => { $('script').textContent = 'Copy as PowerShell'; }, 2500);
  });
  $('head').append(el('th', '', 'Setting'), ...c.policies.map((p) => el('th', '', p.name)));
  $('rows').append(...c.rows.map((r) => {
    const tr = el('tr', r.differs ? 'differs' : 'same'), name = el('th', '', r.name || r.setting);
    name.scope = 'row';
    if (r.name) name.append(el('small', '', r.setting));
    tr.append(name, ...r.values.map((v, i) => (v === null ? el('td', 'unset', c.policies[i].error ? 'not readable' : 'not set') : el('td', 'value', v))));
    return tr;
  }));
  $('wrap').hidden = !c.rows.length;
  for (const p of c.policies) if (p.error) note(`"${p.name}": ${p.error}`, 'error');
  if (c.policies.length === 1) note('Intune reports no other policy in conflict on these devices.');
  else if (!c.certain) note('Intune does not report the setting that these policies share. They are in conflict on the same devices, so this is only a comparison.');
  if (!c.rows.length && c.policies.length > 1) note('No setting with different values found in these policies.');
  if (new Set(c.policies.map((p) => p.catalog)).size > 1) note('A settings catalog policy and a template name the same setting differently. Compare those two by hand.');
}

const r = await chrome.runtime.sendMessage({ cmd: 'compare', arg: id }).catch((e) => ({ ok: false, error: e.message }));
if (r && r.ok && r.data) draw(r.data);
else {
  $('intro').textContent = r && r.ok ? 'This policy is no longer in conflict. The list updates at the next check.' : (r && r.error) || 'The extension does not answer. Close this window and try again.';
  if (!r || !r.ok) $('intro').className = 'error';
}
