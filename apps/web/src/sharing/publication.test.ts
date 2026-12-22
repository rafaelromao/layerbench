import { BUNDLED_LAYOUTS } from '@layerbench/core';
import { describe, expect, it, vi } from 'vitest';
import * as analytics from '../analytics/client.js';
import { encodeShareTarget, MAX_STORED_TARGET_CHARS } from '../contract/share-contract.js';
import type { PublishOutcome } from '../url/snapshot-api.js';
import {
  createSharePublication,
  MAX_LINKS,
  RETRY_WINDOW_MS,
  type SharingSession,
} from './publication.js';

const QWERTY = '/analyze?layout=qwerty&share=1';
const ROMAK = '/analyze?layout=romak&share=1';
const ROMAK_LAYER_1 = '/analyze?layer=1&layout=romak&share=1';
const COMPARE = '/compare?b=romak&layout=qwerty&share=1';
const COMPARE_SWAPPED = '/compare?b=qwerty&layout=romak&share=1';

const ready = (accountId = 1): SharingSession => ({ kind: 'ready', session: 'sealed', accountId });

/** A service on fakes of its three outside edges: the session, the Worker and the clock. */
function fixture(
  options: {
    session?: () => Promise<SharingSession>;
    transport?: (target: string, key: string) => Promise<PublishOutcome>;
    now?: () => number;
    storage?: Storage | null;
  } = {},
) {
  const requests: { target: string; key: string; session: string }[] = [];
  let issued = 0;
  const memory = new Map<string, string>();
  const storage: Storage | null =
    options.storage === undefined
      ? ({
          getItem: (key: string) => memory.get(key) ?? null,
          setItem: (key: string, value: string) => void memory.set(key, value),
          removeItem: (key: string) => void memory.delete(key),
        } as Storage)
      : options.storage;
  const create = () =>
    createSharePublication({
      session: options.session ?? (async () => ready()),
      transport: async (session, target, key) => {
        requests.push({ target, key, session });
        if (options.transport) return options.transport(target, key);
        return { kind: 'created', id: `id${String(++issued).padStart(4, '0')}`.slice(0, 6) };
      },
      storage: () => storage,
      now: options.now ?? (() => 1_800_000_000_000),
      uuid: () => `00000000-0000-4000-8000-${String(++issued).padStart(12, '0')}`,
      linkOf: (id) => `https://layerbench.test/?share=${id}`,
    });
  return { service: create(), create, requests, storage: memory };
}

describe('one short link for one exact target', () => {
  it('counts a confirmed publication once without its target, session or link ID', async () => {
    const { service } = fixture();
    const spy = vi.spyOn(analytics, 'track');
    try {
      await Promise.all([service.publish(COMPARE), service.publish(COMPARE)]);
      await service.publish(COMPARE);
      expect(spy.mock.calls).toEqual([
        ['share_created', { route: 'compare', layoutType: 'public' }],
      ]);
    } finally {
      spy.mockRestore();
    }
  });
  it('creates a link once and returns it to every later ask for the same target', async () => {
    const { service, requests } = fixture();
    expect(service.linkFor(QWERTY)).toBeNull();

    const first = await service.publish(QWERTY);

    expect(first).toEqual({ ok: true, url: expect.stringMatching(/\?share=[A-Za-z0-9]{6}$/) });
    expect(requests).toHaveLength(1);
    const url = first.ok ? first.url : '';
    expect(await service.publish(QWERTY)).toEqual({ ok: true, url });
    expect(service.linkFor(QWERTY)).toBe(url);
    expect(requests).toHaveLength(1);
  });

  it('gives a different target of its own: another layer, another layout, A/B order', async () => {
    const { service, requests } = fixture();
    const targets = [ROMAK, ROMAK_LAYER_1, QWERTY, COMPARE, COMPARE_SWAPPED];

    const links = [];
    for (const target of targets) {
      const result = await service.publish(target);
      expect(result.ok).toBe(true);
      links.push(result.ok ? result.url : '');
    }

    expect(new Set(links).size).toBe(targets.length);
    expect(requests.map((request) => request.target)).toEqual(targets);
    expect(new Set(requests.map((request) => request.key)).size).toBe(targets.length);
  });
});

/** A transport the test answers by hand, request by request. */
function held() {
  const waiting: { target: string; key: string; answer: (outcome: PublishOutcome) => void }[] = [];
  return {
    waiting,
    transport: (target: string, key: string) =>
      new Promise<PublishOutcome>((answer) => waiting.push({ target, key, answer })),
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('concurrent requests', () => {
  it('make one request for one target and give both callers its link', async () => {
    const hand = held();
    const { service, requests } = fixture({ transport: hand.transport });

    const first = service.publish(QWERTY);
    const second = service.publish(QWERTY);
    await tick();
    hand.waiting[0]?.answer({ kind: 'created', id: 'Ab43Kd' });

    const expected = { ok: true, url: 'https://layerbench.test/?share=Ab43Kd' };
    expect(await first).toEqual(expected);
    expect(await second).toEqual(expected);
    expect(requests).toHaveLength(1);
  });

  it('name the attempt in the way when another target is asked meanwhile, and send nothing', async () => {
    const hand = held();
    const { service, requests } = fixture({ transport: hand.transport });

    const first = service.publish(QWERTY);
    await tick();
    const other = await service.publish(ROMAK);

    expect(other).toMatchObject({ ok: false, kind: 'conflict', attempt: requests[0]?.key });
    expect(requests).toHaveLength(1);
    hand.waiting[0]?.answer({ kind: 'created', id: 'Ab43Kd' });
    expect((await first).ok).toBe(true);
  });

  it('are not joined by another account asking for the same target', async () => {
    const hand = held();
    let account = 1;
    const { service, requests } = fixture({
      transport: hand.transport,
      session: async () => ready(account),
    });

    const first = service.publish(QWERTY);
    await tick();
    account = 2;
    const other = await service.publish(QWERTY);

    expect(other).toMatchObject({ ok: false, kind: 'conflict' });
    expect(requests).toHaveLength(1);
    hand.waiting[0]?.answer({ kind: 'created', id: 'Ab43Kd' });
    await first;
  });

  it('let an abandoned attempt that is still in flight finish: its link is kept and a newer attempt is not cleared', async () => {
    const hand = held();
    const { service, create, requests } = fixture({ transport: hand.transport });

    const first = service.publish(QWERTY);
    await tick();
    const blocked = await service.publish(ROMAK);
    if (blocked.ok || blocked.attempt === undefined) throw new Error('expected a conflict');
    service.abandon(blocked.attempt);
    const second = service.publish(ROMAK);
    await tick();
    expect(requests.map((request) => request.target)).toEqual([QWERTY, ROMAK]);

    hand.waiting[0]?.answer({ kind: 'created', id: 'Ab43Kd' });

    expect(await first).toEqual({ ok: true, url: 'https://layerbench.test/?share=Ab43Kd' });
    expect(service.linkFor(QWERTY)).toBe('https://layerbench.test/?share=Ab43Kd');
    // The newer attempt is still what a reload would retry.
    const reloaded = create();
    expect(await reloaded.publish(QWERTY)).toMatchObject({ ok: false, kind: 'conflict' });
    hand.waiting[1]?.answer({ kind: 'created', id: 'Zz9Zz9' });
    await second;
  });
});

describe('an ambiguous attempt', () => {
  it('keeps its key through every answer that proves nothing about the earlier send', async () => {
    const answers: PublishOutcome[] = [
      { kind: 'unavailable' },
      { kind: 'blocked' },
      { kind: 'sign-in' },
      { kind: 'rate-limited' },
      { kind: 'rejected' },
      { kind: 'created', id: 'Ab43Kd' },
    ];
    const { service, requests } = fixture({
      transport: async () => answers.shift() as PublishOutcome,
    });

    const results = [];
    for (let i = 0; i < 6; i++) results.push(await service.publish(QWERTY));

    expect(results.map((result) => (result.ok ? 'created' : result.kind))).toEqual([
      'unavailable',
      'blocked',
      'sign-in',
      'rate-limited',
      'rejected',
      'created',
    ]);
    expect(new Set(requests.map((request) => request.key)).size).toBe(1);
    expect(requests).toHaveLength(6);
  });

  it('is ambiguous too when the request throws: an answer, never a rejection, with the key kept', async () => {
    let calls = 0;
    const { service, requests } = fixture({
      transport: async () => {
        if (++calls === 1) throw new Error('the connection dropped');
        return { kind: 'created', id: 'Ab43Kd' };
      },
    });

    expect(await service.publish(QWERTY)).toMatchObject({ ok: false, kind: 'unavailable' });
    expect(service.getSnapshot().pending).toBe(QWERTY);
    expect(await service.publish(QWERTY)).toEqual({
      ok: true,
      url: 'https://layerbench.test/?share=Ab43Kd',
    });
    expect(requests).toHaveLength(2);
    expect(requests[1]?.key).toBe(requests[0]?.key);
  });

  it('answers unavailable, with no key taken, when the session cannot be read', async () => {
    const { service, requests } = fixture({
      session: async () => {
        throw new Error('the sign-in server failed');
      },
    });

    expect(await service.publish(QWERTY)).toMatchObject({ ok: false, kind: 'unavailable' });
    expect(service.getSnapshot().pending).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it('is replayed with its key after a reload, by a service that only has the storage', async () => {
    const answers: PublishOutcome[] = [{ kind: 'unavailable' }, { kind: 'created', id: 'Ab43Kd' }];
    const { service, create, requests } = fixture({
      transport: async () => answers.shift() as PublishOutcome,
    });
    await service.publish(QWERTY);

    const reloaded = create();
    const result = await reloaded.publish(QWERTY);

    expect(result).toEqual({ ok: true, url: 'https://layerbench.test/?share=Ab43Kd' });
    expect(requests).toHaveLength(2);
    expect(requests[1]?.key).toBe(requests[0]?.key);
  });

  it('shows the attempt a reload left from its first snapshot, before anything is asked', async () => {
    const { service, create, storage } = fixture({
      transport: async () => ({ kind: 'unavailable' }),
    });
    await service.publish(QWERTY);

    const reloaded = create();
    expect(reloaded.getSnapshot()).toEqual({ sending: [], pending: QWERTY });

    // What the storage holds that is no attempt to retry is not shown as one.
    storage.set(
      'layerbench.snapshot.pending',
      JSON.stringify({ target: '/library?layout=qwerty&share=1', key: 'x', accountId: 1 }),
    );
    expect(create().getSnapshot().pending).toBeNull();
  });

  it('ends at the account quota, which proves the key made nothing: another target may go', async () => {
    const answers: PublishOutcome[] = [
      { kind: 'account-quota' },
      { kind: 'created', id: 'Ab43Kd' },
    ];
    const { service, requests } = fixture({
      transport: async () => answers.shift() as PublishOutcome,
    });

    expect(await service.publish(QWERTY)).toMatchObject({ ok: false, kind: 'account-quota' });
    expect((await service.publish(ROMAK)).ok).toBe(true);
    expect(requests[1]?.key).not.toBe(requests[0]?.key);
  });

  it('ends at the day’s limit, which proves the key made nothing: the next press sends a new one', async () => {
    const answers: PublishOutcome[] = [{ kind: 'daily-limit' }, { kind: 'created', id: 'Ab43Kd' }];
    const { service, requests } = fixture({
      transport: async () => answers.shift() as PublishOutcome,
    });

    expect(await service.publish(QWERTY)).toMatchObject({ ok: false, kind: 'daily-limit' });
    expect(service.getSnapshot().pending).toBeNull();
    expect((await service.publish(QWERTY)).ok).toBe(true);
    expect(requests[1]?.key).not.toBe(requests[0]?.key);
  });

  it('is not sent after it is abandoned while a retry waits on the session', async () => {
    let release: (session: SharingSession) => void = () => {};
    let waits = false;
    const { service, requests } = fixture({
      transport: async () => ({ kind: 'unavailable' }),
      session: () =>
        waits
          ? new Promise<SharingSession>((resolve) => {
              release = resolve;
            })
          : Promise.resolve(ready()),
    });
    const first = await service.publish(QWERTY);
    if (first.ok) throw new Error('expected the first answer to be ambiguous');
    const key = requests[0]?.key ?? '';
    waits = true;

    const retry = service.publish(QWERTY);
    await tick();
    service.abandon(key);
    release(ready());

    expect(await retry).toMatchObject({ ok: false, kind: 'abandoned' });
    expect(requests).toHaveLength(1);
  });
});

describe('what an attempt, an account and the clock allow', () => {
  it('never replays another account’s attempt, and sends nothing for it', async () => {
    let account = 1;
    const { service, requests } = fixture({
      session: async () => ready(account),
      transport: async () => ({ kind: 'unavailable' }),
    });
    await service.publish(QWERTY);
    account = 2;

    const result = await service.publish(QWERTY);

    expect(result).toMatchObject({ ok: false, kind: 'conflict', attempt: requests[0]?.key });
    expect(requests).toHaveLength(1);
  });

  it('lets an abandoned attempt of another account go, and then sends a new key', async () => {
    let account = 1;
    const { service, requests } = fixture({
      session: async () => ready(account),
      transport: async () =>
        requests.length > 1 ? { kind: 'created', id: 'Ab43Kd' } : { kind: 'unavailable' },
    });
    await service.publish(QWERTY);
    account = 2;
    const blocked = await service.publish(QWERTY);
    if (blocked.ok || blocked.attempt === undefined) throw new Error('expected a conflict');

    service.abandon(blocked.attempt);

    expect((await service.publish(QWERTY)).ok).toBe(true);
    expect(requests[1]?.key).not.toBe(requests[0]?.key);
  });

  it('does not retry an attempt past its window: it says so, sends nothing, and the next press makes a new key', async () => {
    let now = 1_800_000_000_000;
    const answers: PublishOutcome[] = [{ kind: 'unavailable' }, { kind: 'created', id: 'Ab43Kd' }];
    const { service, requests } = fixture({
      now: () => now,
      transport: async () => answers.shift() as PublishOutcome,
    });
    await service.publish(QWERTY);

    now += RETRY_WINDOW_MS + 1;
    const late = await service.publish(ROMAK);
    expect(late).toMatchObject({ ok: false, kind: 'expired' });
    expect(requests).toHaveLength(1);

    expect((await service.publish(ROMAK)).ok).toBe(true);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.key).not.toBe(requests[0]?.key);
  });

  it('keeps an attempt’s window under the Worker’s two days, so a late send is never refused for age', () => {
    expect(RETRY_WINDOW_MS).toBeLessThan(2 * 24 * 60 * 60 * 1000);
    expect(RETRY_WINDOW_MS).toBeGreaterThan(24 * 60 * 60 * 1000);
  });

  it('keeps a bounded number of links, the oldest dropped, and never makes one again unasked', async () => {
    const { service, requests } = fixture();
    const targets = BUNDLED_LAYOUTS.flatMap((a) =>
      BUNDLED_LAYOUTS.filter((b) => b !== a).map((b) =>
        encodeShareTarget({
          route: 'compare',
          a: { ref: a.id ?? '', layer: 0 },
          b: { ref: b.id ?? '', layer: 0 },
        }),
      ),
    ).slice(0, MAX_LINKS + 1);
    expect(targets).toHaveLength(MAX_LINKS + 1);

    for (const target of targets) expect((await service.publish(target)).ok).toBe(true);

    expect(service.linkFor(targets[0] as string)).toBeNull();
    expect(service.linkFor(targets[MAX_LINKS] as string)).not.toBeNull();
    expect(requests).toHaveLength(MAX_LINKS + 1);
    expect(service.linkFor(targets[0] as string)).toBeNull();
  });
});

describe('one message for each way it can fail', () => {
  const messages: [PublishOutcome['kind'], string][] = [
    ['sign-in', 'Sign in again to create a short link.'],
    ['account-quota', 'You have created ten links today. Try again tomorrow (UTC).'],
    [
      'daily-limit',
      'The service has reached today’s limit of new short links. Try again tomorrow (UTC).',
    ],
    ['rate-limited', 'Too many requests. Try again shortly.'],
    ['blocked', 'Sharing is paused because the service reached its capacity.'],
    ['rejected', 'The sharing service rejected this request. Create a new link later.'],
    ['unavailable', 'Sharing is temporarily unavailable. Retry uses the same request.'],
  ];

  it.each(messages)('says the same for %s whoever asks', async (kind, message) => {
    const { service } = fixture({ transport: async () => ({ kind }) as PublishOutcome });

    expect(await service.publish(QWERTY)).toMatchObject({ ok: false, kind, message });
  });

  it('asks to sign in when there is no session, and sends nothing', async () => {
    const { service, requests } = fixture({ session: async () => ({ kind: 'sign-in' }) });

    expect(await service.publish(QWERTY)).toMatchObject({
      ok: false,
      kind: 'sign-in',
      message: 'Sign in again to create a short link.',
    });
    expect(requests).toHaveLength(0);
  });

  it('calls a session that could not be checked unavailable, not a reason to sign in', async () => {
    const { service, requests } = fixture({ session: async () => ({ kind: 'unavailable' }) });

    expect(await service.publish(QWERTY)).toMatchObject({
      ok: false,
      kind: 'unavailable',
      message: 'Sharing is temporarily unavailable. Retry uses the same request.',
    });
    expect(requests).toHaveLength(0);
  });

  it('refuses a target too large to store before it asks for anything', async () => {
    const { service, requests } = fixture();
    const huge = `${QWERTY}#${'a'.repeat(MAX_STORED_TARGET_CHARS)}`;

    expect(await service.publish(huge)).toMatchObject({
      ok: false,
      kind: 'too-large',
      message: 'These layouts are too large for a short link.',
    });
    expect(requests).toHaveLength(0);
  });

  it('refuses a target that is not a share, with the reason, and sends nothing', async () => {
    const { service, requests, storage } = fixture();

    expect(await service.publish('/analyze?layout=nope-not-a-layout&share=1')).toMatchObject({
      ok: false,
      kind: 'invalid',
      message: expect.stringContaining('nope-not-a-layout'),
    });
    expect(requests).toHaveLength(0);
    expect(storage.size).toBe(0);
  });
});

describe('what a view of the service can watch', () => {
  it('changes while a request is out and when an attempt becomes one to retry', async () => {
    const hand = held();
    const { service } = fixture({ transport: hand.transport });
    const seen: { sending: readonly string[]; pending: string | null }[] = [];
    const stop = service.subscribe(() => {
      const { sending, pending } = service.getSnapshot();
      seen.push({ sending, pending });
    });

    const first = service.publish(QWERTY);
    await tick();
    expect(service.getSnapshot()).toMatchObject({ sending: [QWERTY], pending: QWERTY });
    hand.waiting[0]?.answer({ kind: 'unavailable' });
    await first;

    expect(service.getSnapshot()).toMatchObject({ sending: [], pending: QWERTY });
    const retry = service.publish(QWERTY);
    await tick();
    hand.waiting[1]?.answer({ kind: 'created', id: 'Ab43Kd' });
    await retry;
    expect(service.getSnapshot()).toMatchObject({ sending: [], pending: null });
    expect(seen.some((state) => state.sending.length > 0)).toBe(true);

    const before = seen.length;
    stop();
    const other = service.publish(ROMAK);
    await tick();
    hand.waiting[2]?.answer({ kind: 'created', id: 'Zz9Zz9' });
    await other;
    expect(seen).toHaveLength(before);
  });

  it('is told when a link is made, so a view can show it', async () => {
    const { service } = fixture();
    let heard = 0;
    service.subscribe(() => heard++);
    const before = service.getSnapshot();

    await service.publish(QWERTY);

    expect(heard).toBeGreaterThan(0);
    expect(service.getSnapshot()).not.toBe(before);
  });
});
