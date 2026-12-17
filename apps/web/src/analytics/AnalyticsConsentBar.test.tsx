import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsConsentBar } from './AnalyticsConsentBar.js';
import { AnalyticsPreference } from './AnalyticsPreference.js';
import { ANALYTICS_PREFERENCE, setAnalyticsChoice } from './privacy.js';

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  setAnalyticsChoice('essential');
  localStorage.removeItem(ANALYTICS_PREFERENCE);
});

describe('analytics consent bar', () => {
  it.each([
    ['Allow optional analytics', 'all', true],
    ['No optional analytics', 'essential', false],
  ] as const)('stores %s and updates settings', async (label, choice, optional) => {
    const user = userEvent.setup();
    render(
      <>
        <AnalyticsConsentBar />
        <AnalyticsPreference />
      </>,
    );
    const allow = screen.getByRole('button', { name: 'Allow optional analytics' });
    const decline = screen.getByRole('button', { name: 'No optional analytics' });
    expect(allow.className).toBe(decline.className);
    expect(allow).not.toHaveFocus();
    expect(decline).not.toHaveFocus();
    await user.click(screen.getByRole('button', { name: label }));
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBe(choice);
    expect(screen.queryByRole('region', { name: 'Analytics preferences' })).not.toBeInTheDocument();
    // The essential counts are not a choice: no switch for them anywhere.
    expect(screen.queryByRole('checkbox', { name: /Essential/ })).not.toBeInTheDocument();
    expect(
      (screen.getByRole('checkbox', { name: 'Optional product analytics' }) as HTMLInputElement)
        .checked,
    ).toBe(optional);
  });

  it('does not show after a choice or under GPC', () => {
    setAnalyticsChoice('essential');
    const { unmount } = render(<AnalyticsConsentBar />);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    unmount();
    localStorage.removeItem(ANALYTICS_PREFERENCE);
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    render(<AnalyticsConsentBar />);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('does not show inside a frame', () => {
    const self = Object.getOwnPropertyDescriptor(window, 'self')!;
    Object.defineProperty(window, 'self', { configurable: true, get: () => ({}) });
    try {
      render(<AnalyticsConsentBar />);
      expect(screen.queryByRole('region')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'self', self);
    }
    render(<AnalyticsConsentBar />);
    expect(screen.getByRole('region')).toBeInTheDocument();
  });

  it('dismisses for the current visit only, without storing consent', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AnalyticsConsentBar />);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('region')).toBeInTheDocument();
    screen.getByRole('button', { name: 'No optional analytics' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBeNull();
    unmount();
    render(<AnalyticsConsentBar />);
    expect(screen.getByRole('region')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss analytics preferences' }));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(localStorage.getItem(ANALYTICS_PREFERENCE)).toBeNull();
  });

  it('locks only the optional switch under GPC', () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    render(<AnalyticsPreference />);
    expect(screen.getByRole('checkbox', { name: 'Optional product analytics' })).toBeDisabled();
    expect(screen.getByText(/Global Privacy Control keeps optional analytics off/)).toBeVisible();
  });

  it('hides when a different tab stores a choice', () => {
    render(<AnalyticsConsentBar />);
    act(() => {
      localStorage.setItem(ANALYTICS_PREFERENCE, 'essential');
      window.dispatchEvent(new StorageEvent('storage', { key: ANALYTICS_PREFERENCE }));
    });
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
