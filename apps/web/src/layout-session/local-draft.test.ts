import { bundledLayout, type Layout } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { forgetLocalDraft, isLocalDraft, keepLocalDraft, readLocalDraft } from './local-draft.js';

const layout = bundledLayout('qwerty') as Layout;

describe('a draft only this tab has', () => {
  it('is named by a reference no other kind of layout is named by', () => {
    const ref = keepLocalDraft({ layout, storedId: null, source: null });
    expect(ref).toMatch(/^local-draft:[0-9a-f-]{36}$/);
    expect(isLocalDraft(ref)).toBe(true);
    for (const other of ['qwerty', 'mine', 'custom:mine', 'community:romak', 'inline:abc', ''])
      expect(isLocalDraft(other), other).toBe(false);
  });

  it('is still known for one once this tab has let it go, or in a tab that never had it', () => {
    const ref = keepLocalDraft({ layout, storedId: null, source: null });
    forgetLocalDraft(ref);
    expect(readLocalDraft(ref)).toBeNull();
    expect(isLocalDraft(ref)).toBe(true);
    expect(isLocalDraft('local-draft:from-another-tab')).toBe(true);
  });
});
