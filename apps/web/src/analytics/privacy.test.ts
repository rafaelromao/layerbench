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
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  // A successful write also clears a failed-storage state left by an earlier test.
  setAnalyticsChoice('essential');
  localStorage.removeItem(ANALYTICS_PREFERENCE);
});

describe('analytics privacy preference', () => {
  function activate() {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'true');
    const tab = new EventTarget();
    vi.stubGlobal(
      'window',
      Object.assign(tab, {
        location: new URL('https://layerbench.github.io/'),
        top: tab,
        self: tab,
      }),
    );
  }

  it('asks again on activation and only accepts consent given under the active notice', () => {
    setAnalyticsChoice('all');
    activate();
    expect(analyticsEnabled()).toBe(true);
    expect(choiceMade()).toBe(false);
    expect(optionalAllowed()).toBe(false);
    setAnalyticsChoice('all');
    expect(optionalAllowed()).toBe(true);
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'false');
    setAnalyticsChoice('all');
    vi.stubEnv('VITE_ANALYTICS_ENABLED', 'true');
    expect(optionalAllowed()).toBe(false);
  });

  it.each(['off', 'none', 'essential'])(
    'reads a prior %s as optional off and never as a refusal of the essential counts',
    (value) => {
      localStorage.setItem(ANALYTICS_PREFERENCE, value);
      activate();
      expect(choiceMade()).toBe(true);
      expect(optionalAllowed()).toBe(false);
      expect(essentialAllowed()).toBe(true);
      expect(analyticsEnabled()).toBe(true);
    },
  );

  it('fails closed if the notice write fails after saving the preference', () => {
    activate();
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === ANALYTICS_PREFERENCE) return write.call(this, key, value);
      throw new Error('full');
    });
    setAnalyticsChoice('all');
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
    expect(localStorage.getItem(`${ANALYTICS_PREFERENCE}:notice`)).toBeNull();
  });

  it('defaults to essential only, but test builds never send telemetry', () => {
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
    expect(choiceMade()).toBe(false);
    expect(analyticsEnabled()).toBe(false);
  });

  it.each([
    ['all', true],
    ['essential', false],
  ] as const)('persists %s and applies the optional tier', (choice, optional) => {
    setAnalyticsChoice(choice);
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBe(choice);
    expect(choiceMade()).toBe(true);
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(optional);
  });

  it('gives GPC precedence over stored optional consent, but not over the essential counts', () => {
    setAnalyticsChoice('all');
    Object.defineProperty(navigator, 'globalPrivacyControl', {
      value: true,
      configurable: true,
    });
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
  });

  it('keeps the optional tier off for malformed or inaccessible storage', () => {
    localStorage.setItem(ANALYTICS_PREFERENCE, 'invalid');
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(essentialAllowed()).toBe(true);
    expect(optionalAllowed()).toBe(false);
  });

  it('keeps the optional tier off when a choice cannot be written', () => {
    setAnalyticsChoice('all');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(() => setAnalyticsChoice('essential')).not.toThrow();
    expect(essentialAllowed()).toBe(true);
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
    setAnalyticsChoice('essential');
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
