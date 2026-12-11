import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYTICS_PREFERENCE,
  analyticsAllowed,
  analyticsEnabled,
  setAnalyticsAllowed,
  subscribeAnalyticsPreference,
} from './privacy.js';

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  setAnalyticsAllowed(true);
  localStorage.removeItem(ANALYTICS_PREFERENCE);
});

describe('analytics privacy preference', () => {
  it('defaults to disabled, and test builds never send telemetry', () => {
    expect(analyticsAllowed()).toBe(false);
    expect(analyticsEnabled()).toBe(false);
  });

  it('persists the choice, with GPC taking precedence', () => {
    setAnalyticsAllowed(false);
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBe('off');
    expect(analyticsAllowed()).toBe(false);
    setAnalyticsAllowed(true);
    expect(analyticsAllowed()).toBe(true);
    Object.defineProperty(navigator, 'globalPrivacyControl', {
      value: true,
      configurable: true,
    });
    expect(analyticsAllowed()).toBe(false);
  });

  it('fails closed for malformed or inaccessible storage', () => {
    localStorage.setItem(ANALYTICS_PREFERENCE, 'invalid');
    expect(analyticsAllowed()).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(analyticsAllowed()).toBe(false);
  });

  it('fails closed when an opt-out cannot be written', () => {
    setAnalyticsAllowed(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(() => setAnalyticsAllowed(false)).not.toThrow();
    expect(analyticsAllowed()).toBe(false);
  });

  it('notifies listeners in this tab and on relevant cross-tab changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAnalyticsPreference(listener);
    setAnalyticsAllowed(false);
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    expect(listener).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent('storage', { key: ANALYTICS_PREFERENCE }));
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    setAnalyticsAllowed(true);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
