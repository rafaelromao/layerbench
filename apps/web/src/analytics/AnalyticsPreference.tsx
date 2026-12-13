import { useSyncExternalStore } from 'react';
import {
  analyticsAllowed,
  analyticsEnabled,
  globalPrivacyControl,
  setAnalyticsAllowed,
  subscribeAnalyticsPreference,
} from './privacy.js';

export function AnalyticsPreference() {
  const allowed = useSyncExternalStore(subscribeAnalyticsPreference, analyticsAllowed);
  const gpc = globalPrivacyControl();
  return (
    <fieldset className="border-t border-base-300 pt-3 space-y-2">
      <legend className="font-semibold text-sm">Privacy and analytics</legend>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="toggle toggle-sm"
          checked={allowed}
          disabled={gpc}
          onChange={(event) => setAnalyticsAllowed(event.currentTarget.checked)}
        />
        Allow optional usage analytics
      </label>
      <p className="text-xs opacity-70">
        {gpc
          ? 'Global Privacy Control disables analytics.'
          : analyticsEnabled()
            ? 'Analytics are enabled.'
            : 'Analytics are not active in this build.'}{' '}
        Your layouts, corpora and rules are never included in analytics. This preference applies to
        this site and browser only. The separate landing page has its own control.
      </p>
      <a className="link text-xs" href="https://rafaelromao.github.io/layerbench/#privacy">
        Analytics privacy policy
      </a>
    </fieldset>
  );
}
