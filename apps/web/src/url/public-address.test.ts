import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { createAppRouter } from '../router.js';
import { type AddressPort, syncPublicAddress } from './public-address.js';

const catalog = {
  layouts: ['qwerty', 'colemak', 'community:abc'],
  compares: ['qwerty/colemak', 'colemak/qwerty', 'qwerty/community:abc'],
};

/** A router on a path, and an address bar that shows what the router wrote, as a browser does. */
async function open(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    basepath: '/',
  });
  await router.load();
  const bar = { href: router.state.location.publicHref };
  const port: AddressPort = { current: () => bar.href, replace: (href) => (bar.href = href) };
  const sync = (opts: { held?: boolean; catalog?: typeof catalog | null } = {}) =>
    syncPublicAddress({
      router,
      port,
      held: opts.held ?? false,
      catalog: opts.catalog === undefined ? catalog : opts.catalog,
    });
  /** A navigation of the router: it writes its own long address, then the sync runs. */
  const go = async (search: Record<string, string>, to = '/analyze') => {
    await router.navigate({ to, search: search as never, replace: true });
    bar.href = router.state.location.publicHref;
  };
  return { router, bar, sync, go };
}

describe('the public address of an Analyze view', () => {
  it('shows the public path of an unchanged public layout, in place', async () => {
    const { bar, sync, router } = await open('/analyze?layout=qwerty');
    const index = router.history.location.state;
    expect(sync()).toBe('/layout/qwerty/');
    expect(bar.href).toBe('/layout/qwerty/');
    // The router never hears of it: its own location stays Analyze.
    expect(router.state.location.pathname).toBe('/analyze');
    expect(router.history.location.state).toBe(index);
  });

  it('shows the community syntax', async () => {
    const { bar, sync } = await open('/analyze?layout=community%3Aabc');
    sync();
    expect(bar.href).toBe('/layout/community:abc/');
  });

  it('shows a public path only for a page the catalog has published', async () => {
    const { bar, sync } = await open('/analyze?layout=qwerty');
    expect(sync({ catalog: null })).toBeNull();
    expect(bar.href).toBe('/analyze?layout=qwerty');
    expect(sync({ catalog: { layouts: [], compares: [] } })).toBeNull();
  });

  it('goes back to the long address as a setting changes, and to the public path when it is the default again', async () => {
    const { bar, sync, go } = await open('/analyze?layout=qwerty');
    sync();
    await go({ layout: 'qwerty', heat: 'sfb' });
    expect(sync()).toBeNull();
    expect(bar.href).toBe('/analyze?heat=sfb&layout=qwerty');
    await go({ layout: 'qwerty' });
    sync();
    expect(bar.href).toBe('/layout/qwerty/');
  });

  it('does not keep the public path for a layout with an edit not yet in the link', async () => {
    const { bar, sync } = await open('/analyze?layout=qwerty');
    sync();
    expect(bar.href).toBe('/layout/qwerty/');
    // The link still names qwerty; the editor holds an unsaved change.
    expect(sync({ held: true })).toBe('/analyze?layout=qwerty');
    expect(bar.href).toBe('/analyze?layout=qwerty');
    sync({ held: false });
    expect(bar.href).toBe('/layout/qwerty/');
  });

  it('keeps a layer other than the first, and an inline or custom layout, on the long address', async () => {
    const { bar, sync, go } = await open('/analyze?layout=qwerty&layer=1');
    expect(sync()).toBeNull();
    await go({ layout: 'custom:mine' });
    expect(sync()).toBeNull();
    expect(bar.href).toBe('/analyze?layout=custom%3Amine');
  });

  it('leaves alone an address it did not write: OAuth parameters and other fragments', async () => {
    const { bar, sync } = await open('/analyze?layout=qwerty');
    bar.href = '/analyze?layout=qwerty&code=abc&state=xyz';
    expect(sync()).toBeNull();
    expect(bar.href).toBe('/analyze?layout=qwerty&code=abc&state=xyz');
    bar.href = '/analyze?layout=qwerty#section';
    expect(sync()).toBeNull();
    expect(bar.href).toBe('/analyze?layout=qwerty#section');
  });

  it('does nothing for the Library, the Guide or any other route', async () => {
    for (const path of ['/library', '/guide', '/rules', '/corpus']) {
      const { bar, sync } = await open(path);
      expect(sync()).toBeNull();
      expect(bar.href).toBe(path);
    }
  });

  it('shows a share link opened on a public layout as any such view: the marker is not kept', async () => {
    const { bar, sync } = await open('/analyze?layout=qwerty&share=1');
    sync();
    expect(bar.href).toBe('/layout/qwerty/');
  });
});

describe('the public address of a Compare view', () => {
  it('keeps the order of the layouts', async () => {
    const one = await open('/compare?layout=qwerty&b=colemak');
    one.sync();
    expect(one.bar.href).toBe('/compare/qwerty/colemak/');
    const other = await open('/compare?layout=colemak&b=qwerty');
    other.sync();
    expect(other.bar.href).toBe('/compare/colemak/qwerty/');
  });

  it('shows a community layout on either side, and none for an order without a page', async () => {
    const { bar, sync, go } = await open('/compare?layout=qwerty&b=community%3Aabc');
    sync();
    expect(bar.href).toBe('/compare/qwerty/community:abc/');
    await go({ layout: 'community:abc', b: 'qwerty' }, '/compare');
    expect(sync()).toBeNull();
    expect(bar.href).toBe('/compare?b=qwerty&layout=community%3Aabc');
  });

  it('goes long when either board is on another layer, and back on the first of both', async () => {
    const { bar, sync, go } = await open('/compare?layout=qwerty&b=colemak');
    sync();
    await go({ layout: 'qwerty', b: 'colemak', layerB: '1' }, '/compare');
    sync();
    expect(bar.href).toBe('/compare?b=colemak&layerB=1&layout=qwerty');
    await go({ layout: 'qwerty', b: 'colemak', layerA: '1' }, '/compare');
    sync();
    expect(bar.href).toBe('/compare?b=colemak&layerA=1&layout=qwerty');
    await go({ layout: 'qwerty', b: 'colemak', layerA: '0', layerB: '0' }, '/compare');
    sync();
    expect(bar.href).toBe('/compare/qwerty/colemak/');
  });

  it('goes long for an unsaved layout on one side', async () => {
    const { bar, sync } = await open('/compare?layout=qwerty&b=inline%3Aabc');
    expect(sync()).toBeNull();
    expect(bar.href).toContain('/compare?');
  });
});
