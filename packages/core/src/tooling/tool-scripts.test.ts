import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { pullTitleFailure } from '../convention/pr-title.js';

// The tool scripts (`pnpm goldens`, `pnpm catalog`, …) are TypeScript files bundled with esbuild
// and run with Node, as the corpora package's are; none is a test file, so no test writes when the
// suite runs, whatever the environment says.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MANIFESTS = ['packages/core', 'packages/corpora', 'apps/web'] as const;
const scriptsOf = (dir: string) =>
  JSON.parse(readFileSync(`${ROOT}${dir}/package.json`, 'utf8')).scripts as Record<string, string>;

/** The scripts core's tools are: each writes or checks what a workflow or a guide says it does. */
const CORE_TOOLS = [
  'goldens',
  'keymap',
  'languages',
  'generate',
  'library-edit',
  'library-retitle',
  'community-cleanup',
  'pr-title',
  'roll-bands',
];

/** `esbuild <source> <flags> --outfile=<bundle> <flags> && node <bundle>`. */
const BUILD_THEN_NODE =
  /^esbuild (\S+\.ts) ((?:--\S+ )*)--outfile=(\S+\.mjs)((?: --\S+)*) && node (\S+\.mjs)$/;
const FLAGS = ['--bundle', '--platform=node', '--format=esm', '--target=node22'];

interface Tool {
  dir: string;
  name: string;
  source: string;
  flags: string[];
  bundle: string;
  run: string;
}

const tools: Tool[] = MANIFESTS.flatMap((dir) =>
  Object.entries(scriptsOf(dir))
    .filter(([, command]) => command.startsWith('esbuild '))
    .map(([name, command]) => {
      const m = BUILD_THEN_NODE.exec(command);
      if (!m) throw new Error(`${dir} ${name} is not esbuild then node: ${command}`);
      const [, source, before, bundle, after, run] = m;
      return { dir, name, source, bundle, run, flags: `${before}${after}`.trim().split(/\s+/) };
    }),
);
const toolOf = (dir: string, name: string) => {
  const tool = tools.find((t) => t.dir === dir && t.name === name);
  if (!tool) throw new Error(`${dir} has no tool ${name}`);
  return tool;
};

/**
 * The environment a bundle runs in here: this process's, without any tool's inputs, so a suite run
 * with them set (a title, a checkout, a folder to write to) runs no tool.
 */
const TOOL_INPUT = /^(PR_TITLE|RETITLE_OUT|COMMUNITY_CLEANUP|APP_ORIGIN|PREVIEW_\w*|GENERATE_\w*)$/;
function toolEnv(set: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !TOOL_INPUT.test(k)));
  return { ...env, ...set };
}

/** The tool bundled as its script bundles it, to standard output: nothing is written. */
function bundleOf(tool: Tool): { status: number | null; code: string; warnings: string } {
  const flags = tool.flags.filter((f) => !f.startsWith('--log-level='));
  const out = spawnSync(
    `${ROOT}${tool.dir}/node_modules/.bin/esbuild`,
    [tool.source, ...flags, '--log-level=warning'],
    { cwd: `${ROOT}${tool.dir}`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: toolEnv() },
  );
  return { status: out.status, code: out.stdout, warnings: out.stderr };
}

const bundles = new Map<Tool, ReturnType<typeof bundleOf>>();
const bundled = (tool: Tool) => {
  if (!bundles.has(tool)) bundles.set(tool, bundleOf(tool));
  return bundles.get(tool) as ReturnType<typeof bundleOf>;
};

/**
 * The tool's bundle run by Node from its package's folder, as its script runs it, with `set` alone
 * of the tools' inputs. The bundle reaches Node on its standard input: nothing is written for it.
 */
function runTool(tool: Tool, set: Record<string, string> = {}) {
  const { status, code } = bundled(tool);
  if (status !== 0) throw new Error(`${tool.name} does not bundle`);
  const out = spawnSync(process.execPath, ['--input-type=module'], {
    cwd: `${ROOT}${tool.dir}`,
    input: code,
    encoding: 'utf8',
    env: toolEnv(set),
  });
  return { status: out.status, stdout: out.stdout, stderr: out.stderr };
}

describe('the tool scripts', () => {
  it('include the writers and checks the workflows and the guides name', () => {
    const named = tools.filter((t) => t.dir === 'packages/core').map((t) => t.name);
    expect(named).toEqual(expect.arrayContaining(CORE_TOOLS));
  });

  it("include the web app's catalog, bundled beside its script, not into the app's dist/", () => {
    const web = tools.filter((t) => t.dir === 'apps/web');
    expect(web.map((t) => t.name)).toEqual(['catalog']);
    // The catalog copies the built app, `apps/web/dist`, into the site it writes.
    expect(toolOf('apps/web', 'catalog').bundle).toBe('scripts/dist/catalog.mjs');
    expect(toolOf('apps/web', 'catalog').flags).toContain('--external:sharp');
  });

  it.each(tools.map((t) => [`${t.dir} ${t.name}`, t] as const))(
    '%s bundles its source for Node 22 as ESM and runs it from a dist/ folder git ignores',
    (_, tool) => {
      expect(existsSync(`${ROOT}${tool.dir}/${tool.source}`), tool.source).toBe(true);
      expect(tool.run).toBe(tool.bundle);
      // `library-edit.yml` commits everything its run leaves: a bundle must never be part of it.
      expect(tool.bundle.split('/')).toContain('dist');
      expect(readFileSync(`${ROOT}.gitignore`, 'utf8').split('\n')).toContain('dist/');
      expect(tool.flags).toEqual(expect.arrayContaining(FLAGS));
      expect(tool.flags.filter((f) => !FLAGS.includes(f))).toEqual(
        tool.flags.filter((f) => /^--(log-level=warning|external:[\w@/-]+)$/.test(f)),
      );
    },
  );

  describe('bundle on this Node, as each script bundles them, with no warning', () => {
    beforeAll(() => {
      for (const name of CORE_TOOLS) bundled(toolOf('packages/core', name));
    }, 120_000);

    it.each(CORE_TOOLS)('%s', (name) => {
      const bundle = bundled(toolOf('packages/core', name));
      expect(bundle.warnings).toBe('');
      expect(bundle.status).toBe(0);
      expect(bundle.code.length).toBeGreaterThan(0);
    });
  });

  // `.github/workflows/pr-title.yml` reads the exit code; a person reads what it says on stderr.
  describe('pr-title checks the title in PR_TITLE', () => {
    const check = (set: Record<string, string> = {}) =>
      runTool(toolOf('packages/core', 'pr-title'), set);

    it('passes a conventional title, and checks nothing without one', () => {
      expect(check({ PR_TITLE: 'fix(library): change enthium' })).toEqual({
        status: 0,
        stdout: '',
        stderr: '',
      });
      expect(check()).toEqual({ status: 0, stdout: '', stderr: '' });
    });

    it('fails any other, an empty one included, saying why', () => {
      const bad = check({ PR_TITLE: 'Fix stuff' });
      expect(bad.status).toBe(1);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toBe(`${pullTitleFailure('Fix stuff')}\n`);
      expect(check({ PR_TITLE: '' })).toMatchObject({ status: 1, stdout: '' });
    });
  });

  // `library-edit` has no input: it applies the request a checkout carries, so no test runs it.
  it.each(['library-retitle', 'community-cleanup'])(
    '%s does nothing, and says nothing, without the input it works on',
    (name) => {
      expect(runTool(toolOf('packages/core', name))).toEqual({ status: 0, stdout: '', stderr: '' });
    },
  );
});

/** The workflows' lines that run something, their comments left out. */
const WORKFLOW_LINES = readdirSync(`${ROOT}.github/workflows`)
  .filter((file) => file.endsWith('.yml'))
  .flatMap((file) => readFileSync(`${ROOT}.github/workflows/${file}`, 'utf8').split('\n'))
  .filter((line) => !line.trim().startsWith('#'));
const ROOT_SCRIPTS = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).scripts as Record<
  string,
  string
>;

describe('the workflows', () => {
  // `pnpm <name>` runs the root's script: a tool's forwards to core's script of the same name.
  const forwarded = (name: string) =>
    ROOT_SCRIPTS[name]?.endsWith(`pnpm --filter @layerbench/core run ${name}`) ?? false;
  const called = [
    ...new Set(
      WORKFLOW_LINES.flatMap((line) =>
        [...line.matchAll(/(?:^|[\s;&|(])pnpm ([a-z][\w:-]*)/g)].map((m) => m[1]),
      ),
    ),
  ];

  it("call core's tools through the root's scripts, which forward to core's", () => {
    const calledTools = called.filter(forwarded);
    expect(calledTools).toEqual(
      expect.arrayContaining([
        'community-cleanup',
        'goldens',
        'languages',
        'library-edit',
        'library-retitle',
        'pr-title',
      ]),
    );
    const coreTools = tools.filter((t) => t.dir === 'packages/core').map((t) => t.name);
    for (const name of calledTools) expect(coreTools, name).toContain(name);
  });

  it("call the web app's scripts by names it has, the catalog its tool", () => {
    const names = WORKFLOW_LINES.flatMap((line) =>
      [...line.matchAll(/pnpm --filter @layerbench\/web run ([\w:-]+)/g)].map((m) => m[1]),
    );
    expect(names).toContain('catalog');
    for (const name of names) expect(scriptsOf('apps/web')[name], name).toBeDefined();
    expect(tools.filter((t) => t.dir === 'apps/web').map((t) => t.name)).toContain('catalog');
  });
});

describe('the suites', () => {
  /** The variables the tools ran on, or were gated on, when they were test files. */
  const GATE =
    /process\.env(?:\.|\[['"])(?:GOLDENS|KEYMAP|LANGUAGES|GENERATE|LIBRARY_EDIT|CATALOG|ROLL_BANDS|RETITLE_OUT|COMMUNITY_CLEANUP|PR_TITLE)(?!\w)/;
  const testFiles = (dir: string) =>
    readdirSync(`${ROOT}${dir}`, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.test\.tsx?$/.test(file))
      .map((file) => `${dir}/${file}`);

  it('run no tool: no script is a test file, and no test reads what a tool ran on', () => {
    for (const dir of MANIFESTS) {
      for (const [name, command] of Object.entries(scriptsOf(dir))) {
        expect(command, `${dir} ${name}`).not.toMatch(/vitest run \S+\.test\.tsx?/);
      }
    }
    const files = [...testFiles('packages/core/src'), ...testFiles('apps/web/src')];
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => GATE.test(readFileSync(`${ROOT}${file}`, 'utf8')))).toEqual([]);
  });
});
