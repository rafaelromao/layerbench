/** A preference, not a tracking identifier. Never include it in a telemetry payload. */
export const ANALYTICS_PREFERENCE = 'layerbench:analytics:app';
// Shared disclosure revision, never a visitor identifier.
const NOTICE = `${ANALYTICS_PREFERENCE}:notice`;
const REVISION = '2';
const CHANGED = 'layerbench:analytics-changed';
let storageFailed = false;

export type AnalyticsChoice = 'all' | 'essential' | 'none';
type Preference = AnalyticsChoice | 'unset' | 'unavailable';

export function globalPrivacyControl(): boolean {
  return (
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  );
}

/** Stable snapshot for React subscribers. Unknown values and storage failures fail closed. */
export function analyticsPreference(): Preference {
  if (storageFailed || globalPrivacyControl()) return 'unavailable';
  try {
    const value = localStorage.getItem(ANALYTICS_PREFERENCE);
    if (value === null || value === 'on') return 'unset';
    if (value === 'off') return 'none';
    if (value === 'all' && analyticsConfigured() && localStorage.getItem(NOTICE) !== REVISION) {
      return 'unset';
    }
    return value === 'all' || value === 'essential' || value === 'none' ? value : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export function essentialAllowed(): boolean {
  const choice = analyticsPreference();
  return choice === 'unset' || choice === 'essential' || choice === 'all';
}

export function optionalAllowed(): boolean {
  return analyticsPreference() === 'all';
}

export function choiceMade(): boolean {
  // Do not prompt when no safe, readable preference store is available.
  return analyticsPreference() !== 'unset';
}

/** An activation gate separate from the visitor's preference; unset configuration is off. */
export function analyticsConfigured(): boolean {
  return (
    import.meta.env.PROD &&
    import.meta.env.VITE_ANALYTICS_ENABLED === 'true' &&
    window.location.origin === 'https://layerbench.github.io' &&
    window.top === window.self
  );
}

export function analyticsEnabled(): boolean {
  return analyticsConfigured() && essentialAllowed();
}

export function setAnalyticsChoice(choice: AnalyticsChoice): void {
  try {
    // Clear stale approval before a new opt-in. Write refusals first, even on a full store.
    if (choice === 'all') localStorage.removeItem(NOTICE);
    localStorage.setItem(ANALYTICS_PREFERENCE, choice);
    if (choice !== 'all') localStorage.removeItem(NOTICE);
    else if (analyticsConfigured() && !globalPrivacyControl())
      localStorage.setItem(NOTICE, REVISION);
    storageFailed = false;
  } catch {
    // Do not send even if the previous persisted choice allowed it.
    storageFailed = true;
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Listeners discard newly disallowed events on a local or cross-tab change. */
export function subscribeAnalyticsPreference(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ANALYTICS_PREFERENCE || event.key === NOTICE || event.key === null)
      listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener('storage', onStorage);
  };
}
