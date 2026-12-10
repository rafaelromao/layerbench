import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYTICS_PREFERENCE,
  type AnalyticsChoice,
  analyticsEnabled,
  choiceMade,
  essentialAllowed,
  optionalAllowed,
  setAnalyticsChoice,
  subscribeAnalyticsPreference,
} from './privacy.js';

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  setAnalyticsChoice('none');
  localStorage.removeItem(ANALYTICS_PREFERENCE);
});

describe('analytics privacy preference', () => {
  it('defaults to essential only, but test builds never send telemetry', () => {
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
    expect(choiceMade()).toBe(false);
    expect(analyticsEnabled()).toBe(false);
  });

  it.each([
    ['all', true, true],
    ['essential', true, false],
    ['none', false, false],
  ] as const)('persists %s and applies both tiers', (choice, essential, optional) => {
    setAnalyticsChoice(choice);
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBe(choice);
    expect(choiceMade()).toBe(true);
    expect(essentialAllowed()).toBe(essential);
    expect(optionalAllowed()).toBe(optional);
  });

  it('gives GPC precedence over stored consent', () => {
    setAnalyticsChoice('all');
    Object.defineProperty(navigator, 'globalPrivacyControl', {
      value: true,
      configurable: true,
    });
    expect(essentialAllowed()).toBe(false);
    expect(optionalAllowed()).toBe(false);
  });

  it('fails closed for malformed or inaccessible storage', () => {
    localStorage.setItem(ANALYTICS_PREFERENCE, 'invalid');
    expect(essentialAllowed()).toBe(false);
    expect(optionalAllowed()).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(essentialAllowed()).toBe(false);
    expect(optionalAllowed()).toBe(false);
  });

  it('fails closed when a choice cannot be written', () => {
    setAnalyticsChoice('all');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(() => setAnalyticsChoice('none')).not.toThrow();
    expect(essentialAllowed()).toBe(false);
    expect(optionalAllowed()).toBe(false);
  });

  it('notifies listeners in this tab and on relevant cross-tab changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAnalyticsPreference(listener);
    setAnalyticsChoice('all');
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    expect(listener).toHaveBeenCalledTimes(1);
    localStorage.setItem(ANALYTICS_PREFERENCE, 'essential' satisfies AnalyticsChoice);
    window.dispatchEvent(new StorageEvent('storage', { key: ANALYTICS_PREFERENCE }));
    expect(optionalAllowed()).toBe(false);
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    setAnalyticsChoice('none');
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
