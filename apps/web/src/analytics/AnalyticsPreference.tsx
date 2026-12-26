import { useSyncExternalStore } from 'react';
import { PRIVACY_URL } from '../contract/deployment.js';
import {
  analyticsConfigured,
  analyticsPreference,
  globalPrivacyControl,
  optionalAllowed,
  setAnalyticsChoice,
  subscribeAnalyticsPreference,
} from './privacy.js';

export function AnalyticsPreference() {
  useSyncExternalStore(subscribeAnalyticsPreference, analyticsPreference);
  const optional = optionalAllowed();
  const gpc = globalPrivacyControl();
  return (
    <fieldset className="border-t border-base-300 pt-3 space-y-2">
      <legend className="font-semibold text-sm">Privacy and analytics</legend>
      {analyticsConfigured() && (
        <p className="text-sm">
          LayerBench counts page views, visitor countries, and which features people open to
          understand how the app is used. The setting below controls only optional analytics.
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="toggle toggle-sm"
          checked={optional}
          disabled={gpc}
          onChange={(event) =>
            setAnalyticsChoice(event.currentTarget.checked ? 'all' : 'essential')
          }
        />
        Optional product analytics
      </label>
      <p className="text-xs opacity-70">
        {gpc
          ? 'Global Privacy Control keeps optional analytics off.'
          : analyticsConfigured()
            ? 'You can turn optional analytics off at any time.'
            : 'Analytics are not active in this build.'}{' '}
        Your layouts, corpora, rules and GitHub account data are never included in analytics. The
        landing page has its own preference.
      </p>
      <a className="link text-xs" href={PRIVACY_URL}>
        Analytics privacy policy
      </a>
    </fieldset>
  );
}
