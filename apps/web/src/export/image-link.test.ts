import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ sharingSession: vi.fn() }));
vi.mock('../auth/github-session.js', () => session);
const api = vi.hoisted(() => ({ publishSnapshot: vi.fn() }));
vi.mock('../url/snapshot-api.js', () => api);

import { createdImageLink, createImageLink, resetImageLinks } from './image-link.js';

const target = (layout = 'qwerty') => {
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  return `${url.href}analyze?corpus=pt-br-general&layout=${layout}&share=1`;
};

beforeEach(() => {
  resetImageLinks();
  session.sharingSession.mockReset();
  api.publishSnapshot.mockReset();
  session.sharingSession.mockResolvedValue({ kind: 'ready', session: 's', accountId: 1 });
});
afterEach(() => vi.restoreAllMocks());

describe('createImageLink', () => {
  it('publishes the target once and reuses the link for the exact target', async () => {
    api.publishSnapshot.mockResolvedValue({ kind: 'created', id: 'Ab3dE9' });
    const first = await createImageLink(target());
    expect(first.ok).toBe(true);
    expect(api.publishSnapshot).toHaveBeenCalledTimes(1);
    const again = await createImageLink(target());
    expect(again).toEqual(first);
    expect(api.publishSnapshot).toHaveBeenCalledTimes(1);
    expect(createdImageLink(target())).toBe(first.ok ? first.url : null);
  });

  it('never reuses a link for another target (an edit, a swap or a setting)', async () => {
    api.publishSnapshot.mockResolvedValue({ kind: 'created', id: 'Ab3dE9' });
    await createImageLink(target());
    expect(createdImageLink(target('colemak-dh'))).toBeNull();
    await createImageLink(target('colemak-dh'));
    expect(api.publishSnapshot).toHaveBeenCalledTimes(2);
  });

  it('keeps one idempotency key across a retry after an unavailable answer', async () => {
    api.publishSnapshot.mockResolvedValueOnce({ kind: 'unavailable' });
    api.publishSnapshot.mockResolvedValueOnce({ kind: 'created', id: 'Ab3dE9' });
    const failed = await createImageLink(target());
    expect(failed.ok).toBe(false);
    await createImageLink(target());
    const keys = api.publishSnapshot.mock.calls.map((c) => c[3]);
    expect(keys[0]).toBe(keys[1]);
  });

  it('reports sign-in, quota and unavailable sessions as errors, and publishes nothing', async () => {
    session.sharingSession.mockResolvedValueOnce({ kind: 'sign-in' });
    expect((await createImageLink(target())).ok).toBe(false);
    session.sharingSession.mockResolvedValueOnce({ kind: 'unavailable' });
    expect((await createImageLink(target())).ok).toBe(false);
    expect(api.publishSnapshot).not.toHaveBeenCalled();
    api.publishSnapshot.mockResolvedValueOnce({ kind: 'account-quota' });
    const quota = await createImageLink(target());
    expect(quota).toEqual({ ok: false, error: expect.stringMatching(/ten links today/) });
  });

  it('refuses a target on another site', async () => {
    const result = await createImageLink('https://example.com/analyze/?share=1');
    expect(result.ok).toBe(false);
    expect(api.publishSnapshot).not.toHaveBeenCalled();
  });
});
