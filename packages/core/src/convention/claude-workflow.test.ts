import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseYaml } from '../import/yaml.js';

// `.github/workflows/claude.yml` answers a mention of @claude, with write permissions. What the
// session may do is the list its step states, and the permission mode makes that list the whole of
// it: in auto mode, the action's default, a safety review can pass a call no rule covers.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const workflow = parseYaml(readFileSync(`${ROOT}.github/workflows/claude.yml`, 'utf8')) as {
  jobs: Record<string, { steps: { uses?: string; with?: Record<string, string> }[] }>;
};

/** `claude_args` as the action reads it: its comment lines dropped, then split into shell words. */
const words = (args: string) =>
  [
    ...args
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n')
      .matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g),
  ].map(([, double, single, bare]) => double ?? single ?? bare);

describe('the Claude workflow', () => {
  const steps = Object.values(workflow.jobs)
    .flatMap((job) => job.steps)
    .filter((step) => step.uses?.startsWith('anthropics/claude-code-action@'));

  it('states the tools Claude may use, and lets no review pass another', () => {
    expect(steps).toHaveLength(1);
    const { with: inputs = {} } = steps[0];
    // Its inputs are these two alone, so no `settings` widens them.
    expect(Object.keys(inputs).sort()).toEqual(['claude_args', 'claude_code_oauth_token']);
    // Exactly these words, so no other spelling of a flag adds a rule or changes the mode.
    expect(words(inputs.claude_args)).toEqual([
      '--permission-mode',
      'acceptEdits',
      '--allowedTools',
      [
        'Glob',
        'Grep',
        'LS',
        'Read',
        'mcp__github_comment__update_claude_comment',
        'mcp__github_ci__get_ci_status',
        'mcp__github_ci__get_workflow_run_details',
        'mcp__github_ci__download_job_log',
      ].join(','),
    ]);
  });
});
