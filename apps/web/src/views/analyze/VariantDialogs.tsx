import { type IndexEntry, nameTaken } from '@layerbench/core';
import { NameDialog } from '../../components/NameDialog.js';

/**
 * New variant: what to call it. What goes into it is what the editor shows, so edits not saved go
 * with it, and the layout it is made beside stays as it was last saved.
 */
export function NewVariantDialog({
  baseName,
  layoutName,
  dirty,
  initialName,
  siblings,
  onSubmit,
  onClose,
}: {
  /** The layout it is a variant of. */
  baseName: string;
  /** The layout in the editor, which is that one or another variant of it. */
  layoutName: string;
  dirty: boolean;
  initialName: string;
  /** The variants the layout has already: two of one name could not be told apart. */
  siblings: readonly IndexEntry[];
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  return (
    <NameDialog
      title={`New variant of ${baseName}`}
      intro={
        dirty
          ? `Keeps this layout, with its unsaved changes, as a variant of ${baseName}, and opens it. ${layoutName} stays as it was.`
          : `Keeps a copy of this layout as a variant of ${baseName}, and opens it.`
      }
      nameLabel="Name of the variant"
      initialName={initialName}
      submitLabel="Create variant"
      taken={(name) => nameTaken(siblings, name, null)}
      takenBy={`A variant of ${baseName}`}
      neverOverwrites
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}
