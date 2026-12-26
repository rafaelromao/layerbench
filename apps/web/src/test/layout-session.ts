// What the layout session's tests share: a session on a link and storage held in memory, and the
// layouts it is opened on.
import { bundledLayout, type Layout, type StorageAdapter, toCanonicalJson } from '@layerbench/core';
import { type Drafts, webDrafts } from '../layout-session/drafts.js';
import {
  createLayoutSession,
  type LayoutSession,
  type SessionState,
} from '../layout-session/session.js';
import { decodeInline } from '../url/inline.js';
import { MemoryLink } from './memory-link.js';
import { MemoryStorage } from './memory-storage.js';

/** A tab's session storage, in memory. */
export function mapStore() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

/** A custom copy of a bundled layout, under its own id and name. */
export async function seed(
  storage: StorageAdapter,
  from: string,
  id: string,
  extra: Partial<Layout> = {},
) {
  const layout = bundledLayout(from) as Layout;
  await storage.put('layouts', id, toCanonicalJson({ ...layout, id, ...extra }));
}

/** A session on the link `ref`, in a tab with `drafts`, on `storage`. */
export function session(
  ref: string,
  {
    storage = new MemoryStorage(),
    drafts = webDrafts(mapStore()),
  }: {
    storage?: StorageAdapter;
    drafts?: Drafts;
  } = {},
) {
  const link = new MemoryLink(ref);
  const s = createLayoutSession({ storage: () => storage, drafts, link }, { linkDelayMs: 5 });
  return { s, link, storage, drafts };
}

/** The state once the layout asked for has opened, or failed to. */
export function settled(s: LayoutSession): Promise<SessionState> {
  return new Promise((resolve) => {
    const check = () => {
      const state = s.getState();
      if (state.status === 'opening') return;
      unsubscribe();
      resolve(state);
    };
    const unsubscribe = s.subscribe(check);
    check();
  });
}

export async function opened(s: LayoutSession) {
  const state = await settled(s);
  if (state.status !== 'open') throw new Error(state.status === 'failed' ? state.error : 'opening');
  return state;
}

/** The layout a link carries whole, read back. */
export async function carried(ref: string): Promise<Layout | null> {
  if (!ref.startsWith('inline:')) return null;
  const decoded = await decodeInline(ref.slice('inline:'.length));
  return decoded.ok ? decoded.layout : null;
}

/** The layout with `ç` on its left home-row middle finger. */
export function withCedilla(layout: Layout): Layout {
  return {
    ...layout,
    layers: layout.layers.map((l, i) =>
      i === 0 ? { ...l, bindings: { ...l.bindings, LHM: { kind: 'kp', symbol: 'ç' } } } : l,
    ),
  };
}
