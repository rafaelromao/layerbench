// What the tests of variants share: variants put in storage as the app writes them.
import { bundledLayout, type Layout, type StorageAdapter, toCanonicalJson } from '@layerbench/core';
import { variantRef } from '../variants/ref.js';

/** A variant of the layout `base` names, stored as the app stores one: `from` copied, named `name`. */
export async function seedVariant(
  storage: StorageAdapter,
  id: string,
  {
    base,
    name,
    from = 'qwerty',
    ...extra
  }: { base: string; name: string; from?: string | Layout } & Partial<Layout>,
): Promise<void> {
  const layout = typeof from === 'string' ? (bundledLayout(from) as Layout) : from;
  await storage.put('variants', id, {
    base,
    layout: toCanonicalJson({ ...layout, ...extra, id: variantRef(id), name }),
  });
}

/** The variants stored, by name, each with its base. */
export async function variantsIn(
  storage: StorageAdapter,
): Promise<{ name: string; base: string }[]> {
  return (await storage.list('variants')).map(({ name, base }) => ({ name, base: base as string }));
}
