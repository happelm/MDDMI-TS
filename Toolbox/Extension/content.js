// Bar on top of the Intune admin center. It lives in its own shadow root and does not touch or read the portal.
(() => {
  if (window.top !== window) return;
  const host = document.createElement('div');
  host.id = 'intune-browser-monitor';
  host.style.cssText = 'position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:2147483000;';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
    .bar { width: min(640px, calc(100vw - 24px)); background: #fff; color: #242424; border: 1px solid #c7c7c7; border-left: 5px solid #0f6cbd; border-radius: 6px; box-shadow: 0 4px 14px rgba(0,0,0,.25); font-size: 13px; line-height: 1.4; }
    .bar.high { border-left-color: #b10e1c; }
    .head { display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 10px; }
    .head b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    ul { list-style: none; margin: 0; padding: 0; max-height: 45vh; overflow: auto; border-top: 1px solid #e0e0e0; }
    li { display: flex; gap: 8px; align-items: flex-start; padding: 7px 6px 7px 10px; border-bottom: 1px solid #ededed; }
    li:last-child { border-bottom: 0; }
    li > div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .t { font-weight: 600; } li.high .t { color: #b10e1c; } .d { color: #424242; }
    button, a { font-size: 12px; color: #0f548c; background: none; border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; text-decoration: none; white-space: nowrap; }
    button:hover, a:hover { background: #ebf3fc; } button:focus-visible, a:focus-visible { outline: 2px solid #0f6cbd; }`;
  root.append(style);
  const box = document.createElement('div');
  root.append(box);
  let expanded = false;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const button = (text, fn) => { const b = el('button', '', text); b.addEventListener('click', fn); return b; };
  const dismiss = (id) => chrome.runtime.sendMessage({ cmd: 'dismiss', arg: id }).catch(() => {});

  let findings = [], settings = {}, status = {};
  function draw() {
    const hidden = (settings.presentUntil || 0) > Date.now();
    // Important ones first, then the newest
    const open = hidden ? [] : (findings || []).filter((f) => f.state === 'open' && f.level !== 'quiet').sort((a, b) => (b.level === 'high') - (a.level === 'high'));
    const signedOut = !hidden && !settings.paused && !!status.signIn;
    box.replaceChildren();
    if (!open.length && !signedOut) { host.remove(); return; }
    if (!host.isConnected) document.documentElement.append(host);
    const bar = el('div', 'bar' + (open.some((f) => f.level === 'high') ? ' high' : ''));
    bar.setAttribute('role', 'status');
    if (signedOut) { const h = el('div', 'head'); h.append(el('b', '', 'The monitor is not signed in. Click its icon in the toolbar.')); bar.append(h); }
    if (!open.length) { box.append(bar); return; }
    const head = el('div', 'head');
    head.append(el('b', '', open.length === 1 ? open[0].title : `${open.length} findings: ${open[0].title}`));
    head.append(button(expanded ? 'Hide' : 'Details', () => { expanded = !expanded; draw(); }));
    head.append(button('Dismiss all', () => dismiss('*')));
    bar.append(head);
    if (expanded) {
      const ul = el('ul');
      for (const f of open) {
        const li = el('li', f.level);
        const d = el('div');
        d.append(el('div', 't', f.title), el('div', 'd', `${new Date(f.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${f.text}`));
        li.append(d);
        if (/^https:\/\/(intune|entra)\.microsoft\.com\//.test(f.link || '')) { const a = el('a', '', 'Open'); a.href = f.link; a.target = '_blank'; a.rel = 'noopener'; li.append(a); }
        li.append(button('Dismiss', () => dismiss(f.id)));
        ul.append(li);
      }
      bar.append(ul);
    }
    box.append(bar);
  }
  const take = (s) => { if ('findings' in s) findings = s.findings; if ('settings' in s) settings = s.settings || {}; if ('status' in s) status = s.status || {}; draw(); };
  chrome.storage.local.get(['findings', 'settings', 'status']).then(take);
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.findings || c.settings || c.status)) take(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.newValue]))); });
})();
