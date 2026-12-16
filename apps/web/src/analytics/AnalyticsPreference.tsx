import { useSyncExternalStore } from 'react';
import {
  analyticsConfigured,
  analyticsPreference,
  essentialAllowed,
  globalPrivacyControl,
  optionalAllowed,
  setAnalyticsChoice,
  subscribeAnalyticsPreference,
} from './privacy.js';

export function AnalyticsPreference() {
  useSyncExternalStore(subscribeAnalyticsPreference, analyticsPreference);
  const essential = essentialAllowed();
  const optional = optionalAllowed();
  const gpc = globalPrivacyControl();
  return (
    <fieldset className="border-t border-base-300 pt-3 space-y-2">
      <legend className="font-semibold text-sm">Privacy and analytics</legend>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="toggle toggle-sm"
          checked={essential}
          disabled={gpc}
          onChange={(event) =>
            setAnalyticsChoice(event.currentTarget.checked ? 'essential' : 'none')
          }
        />
        Essential usage counts
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="toggle toggle-sm"
          checked={optional}
          disabled={gpc || !essential}
          onChange={(event) =>
            setAnalyticsChoice(event.currentTarget.checked ? 'all' : 'essential')
          }
        />
        Optional product analytics
      </label>
      <p className="text-xs opacity-70">
        {gpc
          ? 'Global Privacy Control disables both tiers.'
          : analyticsConfigured()
            ? 'You can turn either tier off at any time.'
            : 'Analytics are not active in this build.'}{' '}
        Cloudflare Web Analytics counts page views and visitor countries for this site. Your
        layouts, corpora, rules and GitHub account data are never included in analytics. The
        separate landing page has its own preference.
      </p>
      <a className="link text-xs" href="https://rafaelromao.github.io/layerbench/#privacy">
        Analytics privacy policy
      </a>
    </fieldset>
  );
}
