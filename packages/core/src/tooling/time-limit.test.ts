import { describe, expect, it } from 'vitest';
import { type TimeLimitHost, withinTimeLimit } from './time-limit.js';

/** A clock that moves only when told, a timer that fires when the clock passes, failures kept. */
function fakeHost() {
  let time = 1_000;
  const timers: { at: number; fire: () => void; cancelled: boolean }[] = [];
  const failures: { message: string; stop: boolean }[] = [];
  const host: TimeLimitHost = {
    now: () => time,
    after: (ms, fire) => {
      const timer = { at: time + ms, fire, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    fail: (message, stop) => {
      failures.push({ message, stop });
    },
  };
  const advance = (ms: number) => {
    time += ms;
    for (const t of timers) if (!t.cancelled && t.at <= time) t.fire();
  };
  return { host, failures, advance, timers };
}

describe('withinTimeLimit', () => {
  it('lets work done in time pass, and leaves no timer behind', async () => {
    const { host, failures, advance, timers } = fakeHost();
    let ran = false;
    await withinTimeLimit(
      'goldens',
      300_000,
      () => {
        advance(299_999);
        ran = true;
      },
      host,
    );
    expect(ran).toBe(true);
    expect(failures).toEqual([]);
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });

  it('fails work that took the limit or longer once done, without ending it midway', async () => {
    const { host, failures, timers } = fakeHost();
    let time = 0;
    const slow: TimeLimitHost = { ...host, now: () => time };
    await withinTimeLimit(
      'keymap',
      30_000,
      () => {
        time = 30_000;
      },
      slow,
    );
    expect(failures).toEqual([{ message: 'keymap timed out in 30000ms', stop: false }]);
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });

  it('ends work still running at the limit', async () => {
    const { host, failures, advance, timers } = fakeHost();
    let finish = () => {};
    const run = withinTimeLimit(
      'languages',
      300_000,
      () =>
        new Promise<void>((r) => {
          finish = r;
        }),
      host,
    );
    advance(300_000);
    expect(failures).toEqual([{ message: 'languages timed out in 300000ms', stop: true }]);
    finish();
    await run;
    expect(failures).toHaveLength(1);
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });

  it('passes on what the work throws, to fail the run as Node does', async () => {
    const { host, failures, timers } = fakeHost();
    await expect(
      withinTimeLimit(
        'library-edit',
        30_000,
        () => {
          throw new Error('refused');
        },
        host,
      ),
    ).rejects.toThrow('refused');
    expect(failures).toEqual([]);
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });
});
