// Tells the extension that the admin center is open: it can then sign in with the session that the browser already has.
// Opens the side panel with the first click in the Intune admin center, if this is turned on in the settings.
// The browser opens a side panel only after a click or a key press. This script reads nothing from the page.
// It shows new important findings as a card or a bar, if this is turned on in the settings.
chrome.runtime.sendMessage({ cmd: 'portal' }).catch(() => {});
chrome.storage.local.get('settings').then(({ settings }) => {
  if (!settings || !settings.autoOpen) return;
  window.addEventListener('click', () => { chrome.runtime.sendMessage({ cmd: 'openPanel' }).catch(() => {}); }, { capture: true, once: true });
});
// A click on a finding: go to the object in this tab. Only the part after # changes, so the admin center does not load again.
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.cmd !== 'go' || !/^#view\//.test(m.hash)) return;
  location.hash = m.hash;
  reply(true);
});

/* ---------- message for new important findings ---------- */
const CSS = `
  :host { all: initial; }
  .box { position: fixed; z-index: 2147483000; box-sizing: border-box; font: 13px/1.45 "Segoe UI", system-ui, sans-serif; color: #242424; background: #fff; border: 1px solid #d1d1d1; border-left: 4px solid #b10e1c; overflow-wrap: anywhere; }
  .card { right: 20px; bottom: 20px; width: min(350px, calc(100vw - 40px)); border-radius: 8px; box-shadow: 0 8px 28px #0003; padding: 10px 10px 8px 14px; }
  .bar { top: 40px; left: 0; right: 0; height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 14px; background: #fdf3f4; border-width: 0 0 1px 4px; border-bottom-color: #eeacb2; box-shadow: 0 2px 6px #0002; }
  .head { display: flex; align-items: center; gap: 8px; color: #616161; } .head span, .bar .line { flex: 1; } .bar .line { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title { font-weight: 600; } .card .title { font-size: 14px; margin: 6px 0 2px; } .text { color: #616161; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .foot { display: flex; align-items: center; margin: 6px 0 0 -8px; } .foot span { margin-left: auto; color: #616161; }
  svg { width: 20px; height: 20px; flex: none; } button { font: inherit; font-weight: 600; color: #0f6cbd; background: none; border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; white-space: nowrap; } button:hover { background: #0000000d; } button:focus-visible { outline: 2px solid #0f6cbd; }
  .x { color: #616161; font-weight: 400; }
`;
const MARK = [['path', { d: 'M2 1h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z', fill: '#0f8ee0' }], ['path', { d: 'M4 14h8v2H4z', fill: '#0f8ee0' }], ['path', { d: 'M1 7C4 2.5 12 2.5 15 7C12 11.5 4 11.5 1 7Z', fill: '#fff' }], ['circle', { cx: 8, cy: 7, r: 2.5, fill: '#0b3a63' }]];
let host = null, shownKey = '', undoTimer = 0;
const tell = async (cmd, arg) => { try { return ((await chrome.runtime.sendMessage({ cmd, arg })) || {}).data; } catch { hide(); return null; } };   // after an update of the extension this copy has no connection
function hide() { if (host) host.remove(); host = null; shownKey = ''; }
const node = (tag, cls, ...kids) => { const n = document.createElement(tag); n.className = cls; n.append(...kids); return n; };
// Only a real click counts, not one from a script of the page
const act = (text, run, cls = '', label = '') => { const b = node('button', cls, text); b.type = 'button'; if (label) { b.title = label; b.setAttribute('aria-label', label); } b.addEventListener('click', (e) => { e.stopPropagation(); if (e.isTrusted) run(); }); return b; };
function mark() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
  for (const [tag, a] of MARK) { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); svg.append(n); }
  return svg;
}
function put(box) {
  if (!host) {
    host = document.createElement('div'); host.id = 'tenant-monitor-message';
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
    host.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet];
    document.documentElement.append(host);
  }
  box.setAttribute('role', 'status');
  host.shadowRoot.replaceChildren(box);
}
async function refresh() {
  if (undoTimer) return;
  const m = await tell('banner');
  if (undoTimer) return;
  if (!m) { hide(); return; }
  const key = JSON.stringify(m);
  if (host && key === shownKey) return;
  shownKey = key;
  const open = act('Open monitor', () => { chrome.runtime.sendMessage({ cmd: 'openPanel' }).catch(() => {}); tell('bannerClose'); }), close = act('\u2715', () => tell('bannerClose'), 'x', 'Close'), title = node('div', 'title', m.title);
  if (m.style === 'bar') { put(node('div', 'box bar', mark(), node('div', 'line', node('span', 'title', m.title), m.more ? ` and ${m.more} more important` : ''), open, close)); host.shadowRoot.querySelector('.line').title = m.title; return; }
  const dismiss = act('Dismiss', async () => {
    undoTimer = setTimeout(() => { undoTimer = 0; refresh(); }, 8000);
    await tell('bannerDismiss', m.id);
    shownKey = '';
    put(node('div', 'box card', node('div', 'head', mark(), node('span', '', 'Finding dismissed'), act('Undo', async () => { clearTimeout(undoTimer); await tell('bannerRestore', m.id); undoTimer = 0; refresh(); }))));
  });
  put(node('div', 'box card', node('div', 'head', mark(), node('span', '', 'Tenant Monitor'), close), title, node('div', 'text', m.text), node('div', 'foot', open, dismiss, ...(m.more ? [node('span', '', `+ ${m.more} more`)] : []))));
}
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.findings || c.bannerSeen || c.settings || c.config)) refresh(); });
refresh();
