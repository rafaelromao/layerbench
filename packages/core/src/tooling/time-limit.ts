/**
 * A tool script's time limit, as it had when it ran as a test (`scripts/`): the run fails with exit
 * code 1 and a line naming the limit when its work is still running at the limit, which ends it then,
 * or when the work took longer once done (synchronous work cannot be stopped midway, and a test that
 * overran so failed after it). Errors the work throws are left to Node, which prints them and exits
 * with 1. Node only: the package's `./tooling` entry, which its root leaves out, gives it to the web
 * app's catalog script.
 */
export interface TimeLimitHost {
  now(): number;
  /** Calls `fire` after `ms` without keeping the process alive for it; returns how to cancel. */
  after(ms: number, fire: () => void): () => void;
  /** Says why on stderr; `stop` ends the process at once, otherwise it ends with code 1. */
  fail(message: string, stop: boolean): void;
}

const NODE: TimeLimitHost = {
  now: () => Date.now(),
  after: (ms, fire) => {
    const timer = setTimeout(fire, ms);
    timer.unref();
    return () => clearTimeout(timer);
  },
  fail: (message, stop) => {
    console.error(message);
    if (stop) process.exit(1);
    process.exitCode = 1;
  },
};

export async function withinTimeLimit(
  what: string,
  limitMs: number,
  work: () => unknown,
  host: TimeLimitHost = NODE,
): Promise<void> {
  const message = `${what} timed out in ${limitMs}ms`;
  const started = host.now();
  let stopped = false;
  const cancel = host.after(limitMs, () => {
    stopped = true;
    host.fail(message, true);
  });
  try {
    await work();
  } finally {
    cancel();
  }
  if (!stopped && host.now() - started >= limitMs) host.fail(message, false);
}
