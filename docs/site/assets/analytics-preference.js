// Only the deployment workflow can configure delivery, and Cloudflare's Web Analytics beacon.
(() => {
  const key = 'layerbench:analytics:landing';
  const notice = `${key}:notice`;
  const revision = '2';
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

  const origin = document.documentElement.dataset.analyticsOrigin;
  const collector = /^https:\/\/layerbench-analytics(?:-staging)?\.rafaelromao\.workers\.dev$/.test(
    origin ?? '',
  );
  const token = document.documentElement.dataset.webAnalyticsToken;
  let beacon = 'idle';

  // Page views and countries, under the essential switch. A loaded script cannot be unloaded, so
  // switching off adds a policy that leaves only our collector: whatever it sends is refused.
  function updateBeacon(choice) {
    if (!configured || !collector || !/^[0-9a-f]{32}$/.test(token ?? '')) return;
    const allowed = choice !== 'none' && choice !== 'unavailable';
    if (beacon === 'idle' && allowed) {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
      script.dataset.cfBeacon = JSON.stringify({ token });
      document.head.append(script);
      beacon = 'loaded';
    } else if (beacon === 'loaded' && !allowed) {
      const block = document.createElement('meta');
      block.httpEquiv = 'Content-Security-Policy';
      block.content = `connect-src ${origin}/api/analytics`;
      document.head.append(block);
      beacon = 'stopped';
    }
  }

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
    updateBeacon(choice);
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

  if (!configured || !collector) return;
  function send(name, dimensions) {
    const choice = preference();
    if (
      choice !== 'all' &&
      !(choice !== 'none' && choice !== 'unavailable' && name === 'landing_opened')
    )
      return;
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
