import { BUNDLED_LAYOUTS, type IndexEntry } from '@layerbench/core';
import { Fragment, type ReactNode, useEffect } from 'react';
import { readCommunityOnce, useCommunity } from '../community/community.js';
import { communityRef } from '../community/ref.js';
import { customRef } from '../custom/ref.js';
import { useGroupedVariants, variantLabel } from '../variants/base.js';
import { variantRef } from '../variants/ref.js';

const byName = (a: { name: string; id?: string }, b: { name: string; id?: string }) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
  (a.id ?? '').localeCompare(b.id ?? '');

/** The bundled layouts in the order a picker lists them: by name. */
const BUNDLED_BY_NAME = [...BUNDLED_LAYOUTS].sort((a, b) =>
  byName({ name: a.name, id: a.id }, { name: b.name, id: b.id }),
);

/**
 * The options of a layout picker: the bundled layouts, the community ones, then the custom ones,
 * each group by name, with the variants of each right after it; those of a layout that is not there,
 * in a group of their own; and the layout the link names when it is none of these (one carried
 * inline, or not stored).
 */
export function LayoutOptions({
  custom,
  variants,
  current,
  currentName,
}: {
  custom: IndexEntry[];
  variants: IndexEntry[];
  /** The value the picker holds. */
  current: string;
  /** What to call it when no option is it. */
  currentName: string;
}) {
  const community = useCommunity((s) => s.layouts);
  // A picker offers them without the Library having been opened first.
  useEffect(() => {
    readCommunityOnce();
  }, []);
  const { of, alone } = useGroupedVariants(variants, custom);
  const listed =
    BUNDLED_LAYOUTS.some((l) => l.id === current) ||
    community.some((l) => communityRef(l.id as string) === current) ||
    custom.some((e) => customRef(e.id) === current) ||
    variants.some((v) => variantRef(v.id) === current);
  const communitySorted = [...community].sort(byName);
  const customSorted = [...custom].sort(byName);
  const options = (list: IndexEntry[], base: string | null): ReactNode =>
    list.map((v) => (
      <option key={v.id} value={variantRef(v.id)}>
        {variantLabel(v, base, list)}
      </option>
    ));
  /** A layout's option, called `label` where its name alone would not tell it, and its variants'. */
  const withVariants = (ref: string, name: string, label = name): ReactNode => (
    <Fragment key={ref}>
      <option value={ref}>{label}</option>
      {options(of.get(ref) ?? [], name)}
    </Fragment>
  );
  return (
    <>
      <optgroup label="Bundled">
        {BUNDLED_BY_NAME.map((l) => withVariants(l.id as string, l.name))}
      </optgroup>
      {communitySorted.length > 0 && (
        <optgroup label="Community">
          {/* Two community layouts can share a name too. */}
          {communitySorted.map((l) =>
            withVariants(
              communityRef(l.id as string),
              l.name,
              community.filter((o) => o.name === l.name).length > 1
                ? `${l.name} (${l.id})`
                : l.name,
            ),
          )}
        </optgroup>
      )}
      {customSorted.length > 0 && (
        <optgroup label="Custom">
          {/* Two custom layouts can share a name; their ids tell them apart. */}
          {customSorted.map((e) =>
            withVariants(
              customRef(e.id),
              e.name,
              custom.filter((o) => o.name === e.name).length > 1 ? `${e.name} (${e.id})` : e.name,
            ),
          )}
        </optgroup>
      )}
      {alone.length > 0 && (
        <optgroup label="Variants without their layout">{options(alone, null)}</optgroup>
      )}
      {!listed && <option value={current}>{currentName}</option>}
    </>
  );
}
