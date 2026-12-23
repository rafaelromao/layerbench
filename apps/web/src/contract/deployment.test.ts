import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLOSSARY_URL } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import {
  APP_ORIGIN,
  LANDING_ORIGIN,
  LANDING_URL,
  PRIVACY_URL,
  REPOSITORY,
  REPOSITORY_URL,
} from './deployment.js';

const read = (path: string) => readFileSync(join(import.meta.dirname, '../../../..', path), 'utf8');

describe('where LayerBench is published', () => {
  it('is where links already made, and the analytics and sign-in Workers, take it to be', () => {
    expect(APP_ORIGIN).toBe('https://layerbench.github.io');
    expect(LANDING_ORIGIN).toBe('https://rafaelromao.github.io');
    expect(LANDING_URL).toBe('https://rafaelromao.github.io/layerbench/');
    expect(PRIVACY_URL).toBe('https://rafaelromao.github.io/layerbench/#privacy');
    expect(REPOSITORY).toBe('rafaelromao/layerbench');
    expect(REPOSITORY_URL).toBe('https://github.com/rafaelromao/layerbench');
  });

  it('is the same in what cannot import it', () => {
    // The origins the sign-in Worker answers to.
    expect(read('worker/wrangler.jsonc')).toContain(`"ALLOWED_ORIGINS": "${APP_ORIGIN}"`);
    // Core imports nothing from outside itself.
    expect(GLOSSARY_URL).toBe(`${REPOSITORY_URL}/blob/main/docs/METRICS.md`);
    expect(read('packages/core/scripts/generate.ts')).toContain(
      `process.env.APP_ORIGIN || '${APP_ORIGIN}'`,
    );
    // The landing page has its privacy section.
    expect(read('docs/site/index.html')).toContain(`id="${new URL(PRIVACY_URL).hash.slice(1)}"`);
  });
});
