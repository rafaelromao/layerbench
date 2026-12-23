import { type IndexEntry, nameTaken } from '@layerbench/core';
import { useId, useState } from 'react';
import { NameDialog, type TakenLayout } from '../../components/NameDialog.js';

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

/**
 * Promote: what to call the custom layout the variant becomes, and whether the variant stays beside
 * it. What goes into it is what the editor shows.
 */
export function PromoteDialog({
  variantName,
  dirty,
  initialName,
  initialRemove,
  taken,
  onSubmit,
  onClose,
}: {
  variantName: string;
  dirty: boolean;
  initialName: string;
  /** What was chosen for the variant when a name was refused, asked again. */
  initialRemove: boolean;
  taken: (name: string) => TakenLayout | null;
  onSubmit: (name: string, remove: boolean) => void;
  onClose: () => void;
}) {
  const group = useId();
  const [remove, setRemove] = useState(initialRemove);
  const choice = (label: string, value: boolean) => (
    <label className="label cursor-pointer justify-start gap-2 py-0.5">
      <input
        type="radio"
        name={group}
        className="radio radio-sm"
        checked={remove === value}
        onChange={() => setRemove(value)}
      />
      <span className="label-text text-xs">{label}</span>
    </label>
  );
  return (
    <NameDialog
      title={`Promote ${variantName}`}
      intro={`Makes a custom layout of its own of this variant${
        dirty ? ', with its unsaved changes' : ''
      }, and opens it.`}
      nameLabel="Name of the custom layout"
      initialName={initialName}
      submitLabel="Promote"
      taken={taken}
      neverOverwrites
      onSubmit={(name) => onSubmit(name, remove)}
      onClose={onClose}
    >
      <fieldset className="flex flex-col items-start">
        <legend className="label-text text-xs">And the variant</legend>
        {choice('Keep the variant', false)}
        {choice('Remove the variant', true)}
      </fieldset>
    </NameDialog>
  );
}
