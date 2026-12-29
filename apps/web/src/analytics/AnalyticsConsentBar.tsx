import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PRIVACY_URL } from '../contract/deployment.js';
import {
  analyticsConfigured,
  analyticsPreference,
  choiceMade,
  globalPrivacyControl,
  setAnalyticsChoice,
  subscribeAnalyticsPreference,
} from './privacy.js';

const CHOICE_BUTTON = 'btn btn-sm w-full min-w-0 h-auto min-h-10 whitespace-normal';

export function consentBarAvailable(): boolean {
  return (
    window.top === window.self &&
    (import.meta.env.DEV || import.meta.env.MODE === 'test' || analyticsConfigured())
  );
}

/**
 * Asks only about the optional tier. Dismissing does not grant consent. This component stays
 * mounted across routes, and Global Privacy Control, which keeps the optional tier off, hides it.
 */
export function AnalyticsConsentBar() {
  useSyncExternalStore(subscribeAnalyticsPreference, analyticsPreference);
  const [dismissed, setDismissed] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const visible = consentBarAvailable() && !dismissed && !choiceMade() && !globalPrivacyControl();

  useEffect(() => {
    if (!visible) return;
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        bar.current?.contains(document.activeElement)
      ) {
        setDismissed(true);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [visible]);

  if (!visible) return null;
  return (
    <section
      aria-label="Analytics preferences"
      ref={bar}
      className="lb-consent fixed inset-x-0 bottom-0 z-30 bg-base-100 text-base-content border-t border-base-300 shadow-lg"
    >
      <div className="mx-auto max-w-[1600px] p-3 flex flex-col sm:flex-row sm:items-center gap-2">
        <p className="text-xs flex-1">
          Optional analytics help us see how features are used. They’re off unless you allow them.
          Basic usage and page-view counts run separately. No layouts, corpora, rules or GitHub
          account data are included in analytics.{' '}
          <a className="underline" href={PRIVACY_URL}>
            Privacy details
          </a>
        </p>
        <div className="grid grid-cols-2 gap-2 sm:w-80">
          <button type="button" className={CHOICE_BUTTON} onClick={() => setAnalyticsChoice('all')}>
            Allow optional analytics
          </button>
          <button
            type="button"
            className={CHOICE_BUTTON}
            onClick={() => setAnalyticsChoice('essential')}
          >
            No optional analytics
          </button>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm absolute top-1 right-1 sm:static"
          aria-label="Dismiss analytics preferences"
          onClick={() => setDismissed(true)}
        >
          ×
        </button>
      </div>
    </section>
  );
}
