// Opens the side panel with the first click in the Intune admin center, if this is turned on in the settings.
// The browser opens a side panel only after a click or a key press. This script reads nothing from the page and shows nothing in it.
chrome.storage.local.get('settings').then(({ settings }) => {
  if (!settings || !settings.autoOpen) return;
  window.addEventListener('click', () => { chrome.runtime.sendMessage({ cmd: 'openPanel' }).catch(() => {}); }, { capture: true, once: true });
});
