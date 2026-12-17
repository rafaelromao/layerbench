// Only the deployment workflow can configure delivery, and Cloudflare's Web Analytics beacon.
// Essential counts and page views are part of using the page: no switch, and Global Privacy
// Control does not apply to them. Only the optional tier is a choice.
(() => {
  const key = 'layerbench:analytics:landing';
  const notice = `${key}:notice`;
  const revision = '3';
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

  const origin = document.documentElement.dataset.analyticsOrigin;
  const collector = /^https:\/\/layerbench-analytics(?:-staging)?\.rafaelromao\.workers\.dev$/.test(
    origin ?? '',
  );
  const token = document.documentElement.dataset.webAnalyticsToken;
  let beacon = 'idle';

  // Page views and countries, part of using the page: loaded once when delivery is configured.
  function startBeacon() {
    if (beacon !== 'idle' || !configured || !collector || !/^[0-9a-f]{32}$/.test(token ?? ''))
      return;
    const script = document.createElement('script');
    script.type = 'module';
    script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    script.dataset.cfBeacon = JSON.stringify({ token });
    document.head.append(script);
    beacon = 'loaded';
  }

  // The optional tier's preference. Earlier refusals of the essential counts ('off', 'none') now
  // read as "optional off".
  function preference() {
    if (storageFailed || navigator.globalPrivacyControl === true) return 'unavailable';
    try {
      const value = localStorage.getItem(key);
      if (value === null || value === 'on') return 'unset';
      if (value === 'off' || value === 'none') return 'essential';
      if (value === 'all' && configured && localStorage.getItem(notice) !== revision)
        return 'unset';
      return value === 'all' || value === 'essential' ? value : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  function refresh() {
    const choice = preference();
    const gpc = navigator.globalPrivacyControl === true;
    optional.checked = choice === 'all';
    optional.disabled = gpc;
    status.textContent = gpc
      ? 'Global Privacy Control keeps optional analytics off.'
      : configured
        ? 'You can turn optional analytics off at any time.'
        : 'Analytics are not active on this page.';
    bar.hidden = !configured || dismissed || choice !== 'unset';
    startBeacon();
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

  optional.addEventListener('change', () => choose(optional.checked ? 'all' : 'essential'));
  document.querySelector('#analytics-allow').addEventListener('click', () => choose('all'));
  document
    .querySelector('#analytics-optional-off')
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

  if (!configured || !collector) return;
  function send(name, dimensions) {
    // The essential count is sent whatever the preference or Global Privacy Control says.
    if (preference() !== 'all' && name !== 'landing_opened') return;
    try {
      void fetch(`${origin}/api/analytics`, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ version: 1, events: [{ name, dimensions }] }),
      }).catch(() => {});
    } catch {
      /* Navigation never depends on analytics. */
    }
  }
  send('landing_opened', {});
  if (preference() === 'all')
    window.addEventListener(
      'load',
      () => {
        try {
          const host = document.referrer ? new URL(document.referrer).hostname : '';
          const source = !host
            ? 'unknown'
            : host === 'github.com'
              ? 'github'
              : ['layerbench.github.io', 'rafaelromao.github.io'].includes(host)
                ? 'layerbench'
                : 'external';
          const ms = performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd;
          const duration = !ms
            ? 'unknown'
            : ms < 100
              ? 'under-100ms'
              : ms < 500
                ? '100-500ms'
                : ms < 2000
                  ? '500-2000ms'
                  : 'over-2000ms';
          send('page_loaded', { source, duration });
        } catch {
          /* Timing not available. */
        }
      },
      { once: true },
    );
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-cta]');
    const cta = link?.dataset.cta;
    if (event.isTrusted && ['open-app', 'guide', 'github'].includes(cta))
      send('landing_cta_clicked', { cta });
  });
})();
