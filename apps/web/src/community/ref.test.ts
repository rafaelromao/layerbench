import { describe, expect, it } from 'vitest';
import { communityId, communityRef, isCommunityRef } from './ref.js';

describe('the reference to a community layout', () => {
  it('names a community layout by its id, and reads the id back', () => {
    expect(communityRef('night-owl')).toBe('community:night-owl');
    expect(communityId(communityRef('night-owl'))).toBe('night-owl');
  });

  it('names none by anything else, or by what is not a document id', () => {
    for (const ref of ['qwerty', 'custom:mine', 'inline:abc', 'community:', 'community:../x']) {
      expect(communityId(ref)).toBeNull();
    }
  });

  it('is told by its prefix alone, whether or not what follows could be an id', () => {
    for (const ref of [communityRef('night-owl'), 'community:', 'community:../x'])
      expect(isCommunityRef(ref), ref).toBe(true);
    for (const ref of ['qwerty', 'custom:mine', 'inline:abc', 'Community:night-owl', ''])
      expect(isCommunityRef(ref), ref).toBe(false);
  });
});
