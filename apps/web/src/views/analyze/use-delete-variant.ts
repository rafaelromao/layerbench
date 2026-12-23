import { messageOf } from '@layerbench/core';
import { useCallback } from 'react';
import { useCommunity } from '../../community/community.js';
import { toast } from '../../state/toasts.js';
import { useCollection, useStorage } from '../../storage/use-storage.js';
import { type Base, baseNow } from '../../variants/base.js';
import { deleteVariant } from '../../variants/variants.js';

/**
 * Delete variant: it asks first, and says what came of it. It gives the layout to open in the
 * variant's place, or none where that is gone; or nothing, where the variant is still there, as one
 * saved since `version`, which the editor read, is. What the variant is of is listed when it is asked
 * for, as that may have been renamed in another tab since the variant was opened: `known` stands in
 * for a variant that is not listed.
 */
export function useDeleteVariant(): (
  id: string,
  variant: { name: string; known: string | null; version: string | null },
) => Promise<{ base: Base | null } | null> {
  const storage = useStorage();
  const variants = useCollection('variants');
  const custom = useCollection('layouts');
  return useCallback(
    async (id, { name, known, version }) => {
      const [own, layouts] = await Promise.all([
        storage.list('variants').catch(() => variants.entries),
        storage.list('layouts').catch(() => custom.entries),
      ]);
      const ref = own.find((v) => v.id === id)?.base ?? known ?? '';
      const community = useCommunity.getState().layouts;
      const base = baseNow(ref, { community, custom: layouts });
      const stays = base ? ` ${base.name} stays as it is.` : '';
      if (!window.confirm(`Delete ${name}?${stays}`)) return null;
      try {
        await deleteVariant(storage, id, { name, version });
      } catch (e) {
        toast.error(`Delete failed: ${messageOf(e)}`);
        return null;
      }
      void variants.refresh();
      toast.info(`Deleted ${name}`);
      return { base };
    },
    [storage, variants.refresh, variants.entries, custom.entries],
  );
}
