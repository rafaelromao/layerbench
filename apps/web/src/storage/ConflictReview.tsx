import { type ComponentType, useEffect, useState } from 'react';
import { toast } from '../state/toasts.js';
import { review, useSync } from './auto-sync.js';

const fetchDialog = () =>
  import('./ConflictDialog.js').then((m): ComponentType => m.ConflictDialog);

/**
 * The dialog that settles conflicts, fetched once there is one: hardly a visit has any, and it is
 * code the first page does not wait for. It stays from then on, closing itself once they are
 * settled. It is part of every page, so one that cannot be fetched, as from a tab left open past a
 * deploy, is said and takes nothing else with it: both versions are kept until a choice is made.
 */
export function ConflictReview({ load = fetchDialog }: { load?: () => Promise<ComponentType> }) {
  const [Dialog, setDialog] = useState<ComponentType | null>(null);
  const any = useSync((s) => (s.last?.conflicts.length ?? 0) > 0);
  const reviewing = useSync((s) => s.reviewing);
  const wanted = any && reviewing && Dialog === null;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    load().then(
      (dialog) => {
        if (live) setDialog(() => dialog);
      },
      () => {
        if (!live) return;
        review(false);
        toast.error(
          'The dialog to choose between two versions could not be loaded. Both are kept: reload the page to choose.',
        );
      },
    );
    return () => {
      live = false;
    };
  }, [wanted, load]);
  return Dialog && <Dialog />;
}
