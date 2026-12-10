import { describe, expect, it } from 'vitest';
import { parseBatch, parseEvent, routeName } from './events.js';

const ids = new Set(['qwerty', 'colemak']);

describe('analytics wire contract', () => {
  it('rebuilds allowed events and rejects any unknown keys or values', () => {
    const value = {
      name: 'layout_opened',
      dimensions: { layoutType: 'bundled', publicId: 'qwerty' },
    };
    expect(parseEvent(value, ids)).toEqual(value);
    expect(parseEvent({ ...value, url: '#private' }, ids)).toBeNull();
    expect(
      parseEvent({ ...value, dimensions: { ...value.dimensions, corpus: 'private' } }, ids),
    ).toBeNull();
    expect(
      parseEvent({ name: 'feature_opened', dimensions: { feature: 'secret' } }, ids),
    ).toBeNull();
    expect(parseEvent({ name: 'toString', dimensions: {} }, ids)).toBeNull();
  });

  it('requires public IDs to be in the catalog, and never accepts a custom ID', () => {
    expect(
      parseEvent(
        { name: 'layout_opened', dimensions: { layoutType: 'bundled', publicId: 'private' } },
        ids,
      ),
    ).toBeNull();
    expect(
      parseEvent(
        { name: 'layout_opened', dimensions: { layoutType: 'custom', publicId: 'qwerty' } },
        ids,
      ),
    ).toBeNull();
    expect(
      parseEvent(
        { name: 'layout_opened', dimensions: { layoutType: 'custom', publicId: '' } },
        ids,
      ),
    ).not.toBeNull();
    expect(
      parseEvent(
        {
          name: 'comparison_opened',
          dimensions: {
            aType: 'bundled',
            aPublicId: 'qwerty',
            bType: 'custom',
            bPublicId: 'private',
          },
        },
        ids,
      ),
    ).toBeNull();
  });

  it('validates whole batches before accepting any event', () => {
    const event = { name: 'rules_customized', dimensions: {} };
    expect(parseBatch({ version: 1, events: [event] }, ids)).not.toBeNull();
    expect(parseBatch({ version: 2, events: [event] }, ids)).toBeNull();
    expect(parseBatch({ version: 1, events: [] }, ids)).toBeNull();
    expect(parseBatch({ version: 1, events: Array(21).fill(event) }, ids)).toBeNull();
    expect(parseBatch({ version: 1, events: [event, { name: 'private' }] }, ids)).toBeNull();
  });

  it('reduces paths to approved route categories', () => {
    expect(routeName('/')).toBe('library');
    expect(routeName('/layout/private-id/')).toBe('analyze');
    expect(routeName('/compare/private-id/another/')).toBe('compare');
    expect(routeName('/guide/anything')).toBe('guide');
    expect(routeName('/secret')).toBe('other');
  });
});
