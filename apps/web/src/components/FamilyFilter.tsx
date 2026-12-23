import { type Family, RULE_FAMILIES } from '@layerbench/core';
import { useSession } from '../state/session.js';
import { Switch, SwitchGroup } from './FeatureSwitches.js';

const FAMILY_TITLE: Record<Family, string> = {
  bigram: 'Bigrams',
  skipgram: 'Skipgrams',
  trigram: 'Trigrams',
  usage: 'Usage',
  effort: 'Effort',
  layer: 'Layers',
  other: 'Other',
};

/**
 * The families a report's metrics and a set's rules are grouped in, in the order their sections are
 * drawn. Other is a rule's that names none of the rest, or none at all, as the engine reports it.
 */
export const METRIC_FAMILIES: readonly (readonly [family: Family, title: string])[] =
  RULE_FAMILIES.map((family) => [family, FAMILY_TITLE[family]]);

/** Whether a family's metrics are shown: the choice its box made, here or in the other view. */
export function useFamilyShown(): (family: string) => boolean {
  const hidden = useSession((s) => s.hiddenFamilies);
  return (family) => !hidden.includes(family);
}

/**
 * Checkboxes for which families of metrics are shown, with one for all the boxes drawn. Other's box
 * is drawn only where a number is of that family, the six others always. The choice is the same in
 * Analyze and Compare, and kept in this browser.
 */
export function FamilyFilter({
  numbers,
  className = '',
}: {
  /** The numbers the page draws: Other's box is drawn only when one of them is of that family. */
  numbers: readonly { family: string }[];
  className?: string;
}) {
  const hidden = useSession((s) => s.hiddenFamilies);
  const showFamilies = useSession((s) => s.showFamilies);
  const other = numbers.some((n) => n.family === 'other');
  const families = METRIC_FAMILIES.filter(([family]) => family !== 'other' || other);
  // All stands for the boxes drawn and no other: where Other has no box, hiding it hides nothing,
  // so a choice kept from another page neither leaves All partly ticked nor is undone by it.
  const all = families.map(([family]) => family);
  const shownCount = all.filter((f) => !hidden.includes(f)).length;

  return (
    // "Show" on a line of its own and the boxes in columns under it: two to a line on the
    // narrowest phone, three on most, four on a tablet, and in one line at a desk, seven or, with
    // Other, eight. The classes are written whole, as Tailwind only builds the ones it finds.
    <SwitchGroup
      legend="Show"
      columns={
        other
          ? 'grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-8'
          : 'grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7'
      }
      className={className}
      all={{ shown: shownCount, total: all.length, onChange: (on) => showFamilies(all, on) }}
    >
      {families.map(([family, title]) => (
        <Switch
          key={family}
          label={title}
          checked={!hidden.includes(family)}
          onChange={(on) => showFamilies([family], on)}
        />
      ))}
    </SwitchGroup>
  );
}
