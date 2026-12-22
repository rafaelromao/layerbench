import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// The tool scripts (`pnpm goldens`, `pnpm catalog`, …) are TypeScript files bundled with esbuild and
// run with Node, as the corpora package's are; none is a test file, so no test writes when the suite
// runs, whatever the environment says.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MANIFESTS = ['packages/core', 'packages/corpora', 'apps/web'] as const;
const scriptsOf = (dir: string) =>
  JSON.parse(readFileSync(`${ROOT}${dir}/package.json`, 'utf8')).scripts as Record<string, string>;

/** The scripts core's tools are: each writes or checks what a workflow or a guide says it does. */
const CORE_TOOLS = ['goldens', 'keymap', 'languages', 'generate'];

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
const TOOL_INPUT =
  /^(PR_TITLE|RETITLE_OUT|COMMUNITY_CLEANUP|APP_ORIGIN|PREVIEW_\w*|GENERATE_\w*|GOLDENS|KEYMAP|LANGUAGES|GENERATE|LIBRARY_EDIT|CATALOG|ROLL_BANDS)$/;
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

describe('the tool scripts', () => {
  it('include the writers and checks the workflows and the guides name', () => {
    const named = tools.filter((t) => t.dir === 'packages/core').map((t) => t.name);
    expect(named).toEqual(expect.arrayContaining(CORE_TOOLS));
  });

  it.each(tools.map((t) => [`${t.dir} ${t.name}`, t] as const))(
    '%s bundles a source that exists and runs that bundle, from a dist/ folder git ignores',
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
    const bundles = new Map<string, ReturnType<typeof bundleOf>>();
    beforeAll(() => {
      for (const name of CORE_TOOLS) bundles.set(name, bundleOf(toolOf('packages/core', name)));
    }, 120_000);

    it.each(CORE_TOOLS)('%s', (name) => {
      const bundle = bundles.get(name);
      expect(bundle?.warnings).toBe('');
      expect(bundle?.status).toBe(0);
      expect(bundle?.code.length).toBeGreaterThan(0);
    });
  });
});
