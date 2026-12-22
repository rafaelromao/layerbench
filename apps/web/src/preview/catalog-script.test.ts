import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// `pnpm catalog` bundles `scripts/catalog.ts` with esbuild and runs the bundle with Node
// (README → Social previews and public pages); `packages/core/src/tooling/tool-scripts.test.ts`
// checks the command's shape.
// The web tests run from `apps/web` and find its files from there, as the other web tests do.
const WEB = process.cwd();
const command: string = JSON.parse(readFileSync(resolve(WEB, 'package.json'), 'utf8')).scripts
  .catalog;

/** The script bundled as `pnpm catalog` bundles it, to standard output: nothing is written. */
function bundled(): string {
  const [build] = command.split(' && ');
  const [, source, ...flags] = build.split(' ');
  const out = spawnSync(
    resolve(WEB, 'node_modules/.bin/esbuild'),
    [source, ...flags.filter((f) => !/^--(outfile|log-level)=/.test(f)), '--log-level=warning'],
    { cwd: WEB, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  expect(out.stderr).toBe('');
  expect(out.status).toBe(0);
  return out.stdout;
}

describe('pnpm catalog', () => {
  it('bundles on this Node, and asks for the built app before it reads or writes anything', () => {
    // Its inputs taken out of this process's environment, as a run of the suite has none of them.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^PREVIEW_\w*$/.test(name)),
    );
    const run = spawnSync(process.execPath, ['--input-type=module'], {
      cwd: WEB,
      input: bundled(),
      encoding: 'utf8',
      env,
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Error: Set PREVIEW_DIST');
  });
});
