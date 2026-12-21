import { describe, expect, it, vi } from 'vitest';
import { publishSnapshot } from './snapshot-api.js';

describe('snapshot publication', () => {
  it('posts the requested target only when called and returns the case-sensitive code', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'xPt0aO' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const outcome = await publishSnapshot(
      'https://auth.example',
      'sealed',
      '/analyze?corpus=pt-br-general&layout=qwerty&share=1',
      '123.key',
      fetcher,
    );
    expect(outcome).toEqual({ kind: 'created', id: 'xPt0aO' });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'sign-in-required', 'sign-in'],
    [429, 'account-quota', 'account-quota'],
    [429, 'daily-limit', 'daily-limit'],
    [429, 'rate-limited', 'rate-limited'],
    [503, 'blocked', 'blocked'],
    [503, 'unavailable', 'unavailable'],
  ])('distinguishes %s %s', async (status, error, kind) => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(await publishSnapshot('', 'sealed', '/analyze?x', '123.key', fetcher)).toEqual({ kind });
  });
});
