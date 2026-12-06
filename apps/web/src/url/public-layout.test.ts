import { describe, expect, it } from 'vitest';
import { setCommunitySource } from '../community/community.js';
import { branchWith, communityDoc } from '../test/community.js';
import { resolvePublicRef } from './public-layout.js';

const bundled = (id: string) => ({ kind: 'bundled', id }) as const;
const community = (id: string) => ({ kind: 'community', id }) as const;

describe('resolving a public layout reference', () => {
  it('opens a bundled layout by its id', async () => {
    setCommunitySource(branchWith());
    expect(await resolvePublicRef(bundled('magic-romak'))).toEqual({
      ok: true,
      ref: 'magic-romak',
    });
  });

  it('never opens a layout of another name or a custom one for an unknown bundled id', async () => {
    setCommunitySource(branchWith(communityDoc('mine', 'Mine')));
    expect(await resolvePublicRef(bundled('mine'))).toMatchObject({
      ok: false,
      reason: 'not-found',
    });
    expect(await resolvePublicRef(bundled('magic-romak-2'))).toMatchObject({ ok: false });
  });

  it('opens a community layout from the community source, as the layout the id names', async () => {
    setCommunitySource(branchWith(communityDoc('my-board', 'My board')));
    expect(await resolvePublicRef(community('my-board'))).toEqual({
      ok: true,
      ref: 'community:my-board',
    });
  });

  it('keeps a community alias valid once the layout is bundled under the same id', async () => {
    setCommunitySource(branchWith());
    expect(await resolvePublicRef(community('graphite'))).toEqual({ ok: true, ref: 'graphite' });
  });

  it('prefers the community layout while it is still there', async () => {
    setCommunitySource(branchWith(communityDoc('graphite', 'Graphite copy')));
    expect(await resolvePublicRef(community('graphite'))).toEqual({
      ok: true,
      ref: 'community:graphite',
    });
  });

  it('says not found for a removed layout with no successor', async () => {
    setCommunitySource(branchWith());
    expect(await resolvePublicRef(community('gone'))).toEqual({
      ok: false,
      reason: 'not-found',
      name: 'community:gone',
    });
  });

  it('says unavailable, not not-found, when the community source cannot be read', async () => {
    setCommunitySource(async () => {
      throw new Error('offline');
    });
    expect(await resolvePublicRef(community('gone'))).toMatchObject({
      ok: false,
      reason: 'unavailable',
    });
  });
});
