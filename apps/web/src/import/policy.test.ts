import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../../vite.config.js';
import { BEACON_REPORT, BEACON_SCRIPT } from '../analytics/beacon.js';
import { keymapUrl, RAW_ORIGIN } from './keymap-url.js';

const AUTH = 'https://auth.example.com';

/** The sources a directive of the policy lists. */
function sources(directive: string): string[] {
  const found = contentSecurityPolicy(AUTH)
    .split('; ')
    .find((d) => d.startsWith(`${directive} `));
  return found ? found.split(' ').slice(1) : [];
}

describe("the built page's content security policy", () => {
  it('only adds the exact owned collection path, never a third-party script', () => {
    const collector = 'https://layerbench-analytics.rafaelromao.workers.dev';
    const policy = contentSecurityPolicy(AUTH, collector);
    expect(policy.replace(` ${collector}/api/analytics`, '')).toBe(contentSecurityPolicy(AUTH));
    expect(policy).toContain("script-src 'self';");
    for (const other of [
      `${collector}.invalid`,
      `${collector}/path`,
      'https://other.workers.dev',
      '*',
    ])
      expect(() => contentSecurityPolicy(AUTH, other)).toThrow();
  });
  it("adds Cloudflare's beacon as one script and one report address, only when configured", () => {
    const collector = 'https://layerbench-analytics.rafaelromao.workers.dev';
    const policy = contentSecurityPolicy(AUTH, collector, true);
    expect(policy).toContain(`script-src 'self' ${BEACON_SCRIPT};`);
    expect(policy).toContain(` ${BEACON_REPORT};`);
    expect(policy.replace(` ${BEACON_SCRIPT}`, '').replace(` ${BEACON_REPORT}`, '')).toBe(
      contentSecurityPolicy(AUTH, collector),
    );
  });
  it('lets the page ask the host an address is fetched from, so Import works there', () => {
    // The dev server sends no policy, so nothing else shows the browser blocking a fetch.
    const asked = keymapUrl('https://github.com/someone/zmk-config/blob/main/board.yaml');
    expect(sources('connect-src')).toContain(asked.origin);
    expect(asked.origin).toBe(RAW_ORIGIN);
  });

  it('lets it ask nowhere else but its own origin, the GitHub API, that host and the sign-in server', () => {
    // The token and the session are in the page. What keeps them from being sent elsewhere is,
    // first, that the page runs no code but its own and, with Web Analytics on, Cloudflare's script
    // (see the comment on `contentSecurityPolicy`). This list is a second line: the addresses
    // scripts may connect to, here with no analytics. Widening it is a decision, and must change
    // this test with it.
    expect(sources('connect-src')).toEqual(["'self'", 'https://api.github.com', RAW_ORIGIN, AUTH]);
    expect(contentSecurityPolicy('')).not.toMatch(/connect-src[^;]*(\*|https:(?!\/\/))/);
  });
});
