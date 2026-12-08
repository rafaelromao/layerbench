import type { PublishedCatalog } from '@layerbench/core';
import { useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { addressHeld, subscribeAddressHold } from '../url/address-hold.js';
import { syncPublicAddress } from '../url/public-address.js';
import { publishedCatalog } from '../url/published-catalog.js';

/**
 * Keeps the address bar readable: a public path for an unchanged public layout or comparison, the
 * ordinary long address for the rest. It renders nothing and only ever replaces the address in
 * place (`syncPublicAddress`).
 */
export function PublicAddress() {
  const router = useRouter();
  const { pathname, href } = useLocation();
  const status = useRouterState({ select: (s) => s.status });
  const held = useSyncExternalStore(subscribeAddressHold, addressHeld, addressHeld);
  const [catalog, setCatalog] = useState<PublishedCatalog | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another page asks again, as a catalog that was not there may be by now
  useEffect(() => {
    let current = true;
    void publishedCatalog().then((loaded) => {
      if (current) setCatalog(loaded);
    });
    return () => {
      current = false;
    };
  }, [pathname]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the location and status are what this reacts to
  useEffect(() => {
    syncPublicAddress({ router, catalog, held });
  }, [router, catalog, held, href, status]);

  return null;
}
