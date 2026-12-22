import { expect, it } from 'vitest';
import { blockAlertMessage, sendBlockAlert } from '../../../../worker/block-alert.js';
import { createSnapshot, openSnapshot, tripBlock } from '../../../../worker/snapshot-store.js';

// A one-row budget: the UPDATE that records a block returns a row only the first time. `checked`
// is what the creation's second statement reads: the day's count, after an insert if one was made.
function fakeDb(
  status: string,
  checked: { inserted?: boolean; creates?: number } = {},
  blockWrites: string[] = [],
) {
  let blockedAt: number | null = null;
  const statement = (sql: string): never =>
    ({
      bind: () => statement(sql),
      all: async () => {
        if (!sql.startsWith('UPDATE snapshot_budget SET blocked_at')) return { results: [] };
        blockWrites.push(sql);
        if (blockedAt !== null) return { results: [] };
        blockedAt = 1_765_000_000;
        return { results: [{ blocked_at: blockedAt }] };
      },
      first: async () => ({ target: 't', recorded: 0, blocked: null }),
    }) as never;
  return {
    prepare: statement,
    batch: async (statements: { all(): Promise<unknown> }[]) => {
      void statements;
      const { inserted = false, creates = 0 } = checked;
      return [
        { results: inserted ? [{ id: 'Ab43Kd' }] : [] },
        { results: [{ id: null, target: 't', status, creates, now: 1_765_000_000, recorded: 0 }] },
      ];
    },
  } as never;
}

it('reports the block once, for the request that records it', async () => {
  const db = fakeDb('daily-limit');
  const seen: [string, number][] = [];
  const sent: unknown[] = [];
  const sends: Promise<void>[] = [];
  const onBlock = (reason: string, at: number) => void seen.push([reason, at]);
  const notify = (reason: string, at: number) => {
    onBlock(reason, at);
    sends.push(
      sendBlockAlert(
        {
          BLOCK_ALERT: { send: async (message) => void sent.push(message) },
          BLOCK_ALERT_TO: 'owner@example.com',
          BLOCK_ALERT_FROM: 'alerts@example.org',
        },
        reason,
        at,
      ),
    );
  };
  await Promise.all([
    tripBlock(db, 'capacity', notify),
    tripBlock(db, 'access-limit', notify),
    createSnapshot(db, 1, 'k', 't', notify),
  ]);
  await Promise.all(sends);
  expect(seen).toEqual([['capacity', 1_765_000_000]]);
  expect(sent).toHaveLength(1);
});

it('refuses at the day’s limit with no block and no alert: the creation that reached it alerted', async () => {
  const blockWrites: string[] = [];
  const seen: string[] = [];
  const onAlert = (reason: string, at: number) => void seen.push(`${reason} ${at}`);
  expect(
    await createSnapshot(
      fakeDb('daily-limit', { creates: 100 }, blockWrites),
      1,
      'k',
      't',
      onAlert,
    ),
  ).toEqual({ status: 'daily-limit' });
  expect(blockWrites).toEqual([]);
  expect(seen).toEqual([]);

  const made = { status: 'created', id: 'Ab43Kd' };
  expect(
    await createSnapshot(fakeDb('replay', { inserted: true, creates: 99 }), 1, 'k', 't', onAlert),
  ).toEqual(made);
  expect(seen).toEqual([]);
  expect(
    await createSnapshot(fakeDb('replay', { inserted: true, creates: 100 }), 1, 'k', 't', onAlert),
  ).toEqual(made);
  expect(seen).toEqual(['daily-limit 1765000000']);
  // A notification that fails never turns a link that was made into a failure.
  expect(
    await createSnapshot(fakeDb('replay', { inserted: true, creates: 100 }), 1, 'k', 't', () => {
      throw new Error('boom');
    }),
  ).toEqual(made);
});

it('trips from a creation and from a cold link', async () => {
  const create: string[] = [];
  expect(await createSnapshot(fakeDb('capacity'), 1, 'k', 't', (r) => void create.push(r))).toEqual(
    { status: 'blocked' },
  );
  expect(create).toEqual(['capacity']);
  const open: string[] = [];
  expect(await openSnapshot(fakeDb('x'), 'abcdef', (r) => void open.push(r))).toEqual({
    error: 'blocked',
  });
  expect(open).toEqual(['access-limit']);
});

it('sends one plain message through the binding', async () => {
  const sent: unknown[] = [];
  const message = blockAlertMessage('capacity', 1_765_000_000);
  expect(message).toEqual({
    subject: 'LayerBench snapshot sharing blocked: capacity',
    text: [
      'Snapshot sharing tripped its hard block and refuses every creation and resolution.',
      '',
      'Reason: capacity',
      'Blocked at: 2025-12-06T05:46:40.000Z',
      '',
      'To investigate and clear the block, follow the steps in https://github.com/rafaelromao/layerbench/blob/main/worker/README.md#hard-block',
    ].join('\n'),
  });
  await sendBlockAlert(
    {
      BLOCK_ALERT: { send: async (message) => void sent.push(message) },
      BLOCK_ALERT_TO: 'owner@example.com',
      BLOCK_ALERT_FROM: 'alerts@example.org',
    },
    'capacity',
    1_765_000_000,
  );
  expect(sent).toEqual([
    {
      to: 'owner@example.com',
      from: 'alerts@example.org',
      ...blockAlertMessage('capacity', 1_765_000_000),
    },
  ]);
  const { text } = message;
  expect(text).toContain('capacity');
  expect(text).toContain('2025-12-06T05:46:40.000Z');
  expect(text).toContain('worker/README.md#hard-block');
  expect(blockAlertMessage('access-limit', 1_765_000_000).subject).toBe(
    'LayerBench snapshot sharing blocked: access-limit',
  );
});

it('says the day’s limit refuses only new links, until 00:00 UTC, and where to look', () => {
  expect(blockAlertMessage('daily-limit', 1_765_000_000)).toEqual({
    subject: 'LayerBench snapshot sharing reached its daily limit',
    text: [
      'Snapshot sharing reached its limit of new links for the UTC day. It refuses new links until 00:00 UTC and keeps opening the links that exist.',
      '',
      'Reason: daily-limit',
      'Reached at: 2025-12-06T05:46:40.000Z',
      '',
      'To find the accounts behind it, follow the steps in https://github.com/rafaelromao/layerbench/blob/main/worker/README.md#daily-creation-limit',
    ].join('\n'),
  });
});

it('does nothing when unconfigured and never throws when the send fails', async () => {
  await sendBlockAlert({}, 'capacity', 1);
  await sendBlockAlert(
    {
      BLOCK_ALERT: { send: async () => Promise.resolve() },
      BLOCK_ALERT_TO: 'a@b.c',
    },
    'capacity',
    1,
  );
  await expect(
    sendBlockAlert(
      {
        BLOCK_ALERT: {
          send: async () => {
            throw new Error('boom');
          },
        },
        BLOCK_ALERT_TO: 'a@b.c',
        BLOCK_ALERT_FROM: 'd@e.f',
      },
      'capacity',
      1,
    ),
  ).resolves.toBeUndefined();

  const failingEnv = {
    BLOCK_ALERT: {
      send: async () => {
        throw new Error('boom');
      },
    },
    BLOCK_ALERT_TO: 'a@b.c',
    BLOCK_ALERT_FROM: 'd@e.f',
  };
  for (const env of [{}, failingEnv]) {
    const result = await createSnapshot(fakeDb('capacity'), 1, 'k', 't', (reason, at) => {
      void sendBlockAlert(env, reason, at);
    });
    expect(result).toEqual({ status: 'blocked' });
  }
});

it('keeps the block when the notification callback throws', async () => {
  await expect(
    tripBlock(fakeDb('x'), 'capacity', () => {
      throw new Error('boom');
    }),
  ).resolves.toBeUndefined();
});
