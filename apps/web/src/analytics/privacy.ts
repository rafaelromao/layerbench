/** A preference, not a tracking identifier. Never include it in a telemetry payload. */
export const ANALYTICS_PREFERENCE = 'layerbench:analytics:app';
const CHANGED = 'layerbench:analytics-changed';
let storageFailed = false;

export function globalPrivacyControl(): boolean {
  return (
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  );
}

/** Only explicit opt-in permits analytics; missing or unreadable storage fails closed. */
export function analyticsAllowed(): boolean {
  if (storageFailed || globalPrivacyControl()) return false;
  try {
    const value = localStorage.getItem(ANALYTICS_PREFERENCE);
    return value === 'on';
  } catch {
    return false;
  }
}

/** An activation gate separate from the visitor's preference; unset configuration is off. */
export function analyticsEnabled(): boolean {
  return (
    import.meta.env.PROD &&
    import.meta.env.VITE_ANALYTICS_ENABLED === 'true' &&
    window.location.origin === 'https://layerbench.github.io' &&
    analyticsAllowed()
  );
}

export function setAnalyticsAllowed(allowed: boolean): void {
  try {
    localStorage.setItem(ANALYTICS_PREFERENCE, allowed ? 'on' : 'off');
    storageFailed = false;
  } catch {
    // Do not send even if the previous persisted choice allowed it.
    storageFailed = true;
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Listeners clear pending events on a local change or an opt-out in another tab. */
export function subscribeAnalyticsPreference(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ANALYTICS_PREFERENCE || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener('storage', onStorage);
  };
}
