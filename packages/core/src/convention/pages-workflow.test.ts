import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

// The `pages` workflow writes the repository variable APP_ORIGIN into a `sed` program that rewrites
// the landing page's links into the app, so it checks the value first. The workflow runs from main
// and cannot be run here: its check is taken from the workflow and run with bash, as the runner runs
// the step, on values it must accept and values it must refuse. Only the lines before the step's
// first write are run, with an empty folder for PATH, so nothing but bash's builtins can run.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const PAGES = readFileSync(`${ROOT}.github/workflows/pages.yml`, 'utf8');
const BASH = '/bin/bash';

const NOT_SET = 'Set the APP_ORIGIN repository variable first.';
const NOT_AN_ORIGIN = 'APP_ORIGIN must be an https origin such as https://app.example.com';

/** The scripts of a workflow's `run: |` blocks, each without its indentation and comment lines. */
function scriptsOf(workflow: string): string[] {
  const lines = workflow.split('\n');
  return lines.flatMap((line, i) => {
    const run = /^( *)(- )?run: \|$/.exec(line);
    if (!run) return [];
    const indent = run[1].length + (run[2] ? 4 : 2);
    const block: string[] = [];
    for (const next of lines.slice(i + 1)) {
      if (next.trim() !== '' && !next.startsWith(' '.repeat(indent))) break;
      if (!/^\s*#/.test(next)) block.push(next.slice(indent));
    }
    return [block.join('\n').replace(/\n+$/, '')];
  });
}

/** The step that writes APP_ORIGIN into the landing page, and its lines before the first write. */
const REWRITE = /^sed .*\$APP_ORIGIN.* _site\/index\.html$/m;
const WRITE = /^(?:cp|sed)\s/;
const step = scriptsOf(PAGES).find((script) => REWRITE.test(script)) ?? '';
const lines = step.split('\n');
const firstWrite = lines.findIndex((line) => WRITE.test(line));
const guard = lines.slice(0, Math.max(firstWrite, 0)).join('\n');

const empty = mkdtempSync(join(tmpdir(), 'pages-workflow-'));
afterAll(() => rmSync(empty, { recursive: true, force: true }));

/** A script run as the runner runs a step (`bash -e`), in an empty folder that is its only PATH. */
function bash(script: string, locale: string, origin?: string) {
  const env: Record<string, string> = { PATH: empty, LC_ALL: locale };
  if (origin !== undefined) env.APP_ORIGIN = origin;
  const ran = spawnSync(BASH, ['-e', '-c', script], { cwd: empty, env, encoding: 'utf8' });
  return { status: ran.status, out: ran.stdout.trim(), errors: ran.stderr };
}

// C.UTF-8 is where a class such as [[:alnum:]] takes in letters outside ASCII; it exists on macOS and
// on GitHub's Ubuntu runners.
const LOCALES = ['C', 'C.UTF-8'];

const ACCEPTED = [
  'https://layerbench.github.io',
  'https://app.example.com:8443',
  'https://localhost',
  'https://my-app.example.com',
  'https://127.0.0.1:4011',
  'https://App.Example.COM',
];

const REFUSED: [string, string][] = [
  ['a trailing slash', 'https://layerbench.github.io/'],
  ['a path', 'https://layerbench.github.io/app'],
  ['a #', 'https://layerbench.github.io#top'],
  ['a query', 'https://layerbench.github.io?app'],
  ['a space', 'https://layerbench.github.io x'],
  ['a double quote', 'https://layerbench.github.io"'],
  ['a single quote', "https://layerbench.github.io'"],
  ['an ampersand', 'https://layerbench.github.io&'],
  ['a backslash', 'https://layerbench.github.io\\1'],
  ['a second line', 'https://layerbench.github.io\nhttps://example.com'],
  ['a trailing newline', 'https://layerbench.github.io\n'],
  ['text before the scheme', 'xhttps://layerbench.github.io'],
  ['a line before the origin', 'example\nhttps://layerbench.github.io'],
  ['a user', 'https://user@layerbench.github.io'],
  ['http', 'http://layerbench.github.io'],
  ['a scheme in capitals', 'HTTPS://layerbench.github.io'],
  ['a bare host', 'layerbench.github.io'],
  ['no host', 'https://'],
  ['an empty label', 'https://layerbench..github.io'],
  ['a leading dot', 'https://.layerbench.github.io'],
  ['a trailing dot', 'https://layerbench.github.io.'],
  ['a leading hyphen', 'https://-layerbench.github.io'],
  ['a trailing hyphen', 'https://layerbench-.github.io'],
  ['an empty port', 'https://layerbench.github.io:'],
  ['a port of six digits', 'https://layerbench.github.io:123456'],
  ['a port with a letter', 'https://layerbench.github.io:80a'],
  ['a letter outside ASCII', 'https://bé.example.com'],
];

describe("the pages workflow's APP_ORIGIN check", () => {
  it('comes in the step that writes APP_ORIGIN into the landing page, before its first write', () => {
    expect(step).toMatch(REWRITE);
    expect(firstWrite).toBeGreaterThan(0);
    expect(guard).toContain('$APP_ORIGIN');
    for (const line of guard.split('\n')) expect(line).not.toMatch(/\b(?:cp|sed)\b/);
    // The runner expands an expression before bash reads the script; the test would not.
    expect(guard).not.toContain('${{');
    // The runner's bash runs the step, as the test runs the check.
    expect(PAGES).not.toMatch(/^\s*(?:shell|defaults):/m);
  });

  it.each(LOCALES)('runs under LC_ALL=%s, as asked', (locale) => {
    const wide = bash('[[ é =~ ^[[:alnum:]]$ ]] && echo wide || echo narrow', locale);
    expect(wide).toEqual({ status: 0, out: locale === 'C' ? 'narrow' : 'wide', errors: '' });
  });

  for (const locale of LOCALES) {
    it(`refuses an empty or absent value as not set (LC_ALL=${locale})`, () => {
      const notSet = { status: 1, out: NOT_SET, errors: '' };
      expect(bash(guard, locale, '')).toEqual(notSet);
      expect(bash(guard, locale)).toEqual(notSet);
    });

    it.each(ACCEPTED)(`accepts %s (LC_ALL=${locale})`, (origin) => {
      expect(bash(guard, locale, origin)).toEqual({ status: 0, out: '', errors: '' });
    });

    it.each(REFUSED)(`refuses %s (LC_ALL=${locale})`, (_, origin) => {
      expect(bash(guard, locale, origin)).toEqual({ status: 1, out: NOT_AN_ORIGIN, errors: '' });
    });
  }
});
