// Tells the extension that the admin center is open: it can then sign in with the session that the browser already has.
// Opens the side panel with the first click in the Intune admin center, if this is turned on in the settings.
// The browser opens a side panel only after a click or a key press. This script reads nothing from the page and shows nothing in it.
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
