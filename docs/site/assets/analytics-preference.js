// A local preference only; this script does not collect or send analytics.
const key = 'layerbench:analytics';
const control = document.querySelector('#analytics-preference');
const status = document.querySelector('#analytics-status');
let storageFailed = false;

function refresh() {
  if (!(control instanceof HTMLInputElement) || !status) return;
  const gpc = navigator.globalPrivacyControl === true;
  let allowed = false;
  try {
    const value = localStorage.getItem(key);
    allowed = !storageFailed && (value === null || value === 'on');
  } catch {
    // Fail closed when browser storage is unavailable.
  }
  control.checked = allowed && !gpc;
  control.disabled = gpc;
  status.textContent = gpc
    ? 'Global Privacy Control disables analytics.'
    : 'Analytics are not active on this page.';
}

control?.addEventListener('change', () => {
  if (!(control instanceof HTMLInputElement)) return;
  try {
    localStorage.setItem(key, control.checked ? 'on' : 'off');
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
  refresh();
});
window.addEventListener('storage', (event) => {
  if (event.key === key || event.key === null) refresh();
});
refresh();
