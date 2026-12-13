// Local preferences only: this script does not collect or send analytics.
(() => {
  const key = 'layerbench:analytics:landing';
  const notice = `${key}:notice`;
  const revision = '1';
  const essential = document.querySelector('#analytics-essential');
  const optional = document.querySelector('#analytics-optional');
  const status = document.querySelector('#analytics-status');
  const bar = document.querySelector('#analytics-consent');
  let storageFailed = false;
  let dismissed = false;

  // The activation flag is deliberately false until the privacy and deployment gates pass.
  const configured =
    document.documentElement.dataset.analyticsEnabled === 'true' &&
    window.top === window.self &&
    window.location.origin === 'https://rafaelromao.github.io' &&
    /^\/layerbench\/?$/.test(window.location.pathname);

  function preference() {
    if (storageFailed || navigator.globalPrivacyControl === true) return 'unavailable';
    try {
      const value = localStorage.getItem(key);
      if (value === null || value === 'on') return 'unset';
      if (value === 'off') return 'none';
      if (value === 'all' && configured && localStorage.getItem(notice) !== revision)
        return 'unset';
      return value === 'all' || value === 'essential' || value === 'none' ? value : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  function refresh() {
    const choice = preference();
    const gpc = navigator.globalPrivacyControl === true;
    essential.checked = choice === 'unset' || choice === 'essential' || choice === 'all';
    optional.checked = choice === 'all';
    essential.disabled = gpc;
    optional.disabled = gpc || !essential.checked;
    status.textContent = gpc
      ? 'Global Privacy Control disables both tiers.'
      : configured
        ? 'You can turn either tier off at any time.'
        : 'Analytics are not active on this page.';
    bar.hidden = !configured || dismissed || choice !== 'unset';
  }

  function choose(choice) {
    try {
      if (choice === 'all') localStorage.removeItem(notice);
      localStorage.setItem(key, choice);
      if (choice !== 'all') localStorage.removeItem(notice);
      else if (configured && navigator.globalPrivacyControl !== true)
        localStorage.setItem(notice, revision);
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
    refresh();
  }

  essential.addEventListener('change', () => choose(essential.checked ? 'essential' : 'none'));
  optional.addEventListener('change', () => choose(optional.checked ? 'all' : 'essential'));
  document.querySelector('#analytics-allow').addEventListener('click', () => choose('all'));
  document
    .querySelector('#analytics-essential-only')
    .addEventListener('click', () => choose('essential'));
  function dismiss() {
    dismissed = true;
    refresh();
  }
  document.querySelector('#analytics-dismiss').addEventListener('click', dismiss);
  window.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      !event.defaultPrevented &&
      !bar.hidden &&
      bar.contains(document.activeElement)
    ) {
      dismiss();
    }
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === notice || event.key === null) refresh();
  });
  refresh();
})();
