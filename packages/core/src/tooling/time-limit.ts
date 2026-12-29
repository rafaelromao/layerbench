/** The clock, the timer and the way out `withinTimeLimit` uses: Node's, or a test's. */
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

/**
 * Runs a tool script's work (`scripts/`) within its time limit. Work still running at the limit
 * ends the run then, with exit code 1 and the line `<what> timed out in <limitMs>ms`; work that
 * finishes past the limit gives the same line and exit code once done, since synchronous work
 * cannot be stopped midway. What the work throws is left to Node, which prints it and exits with 1.
 * Node only: the package's `./tooling` entry, which its root leaves out, gives it to the web
 * catalog.
 */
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
