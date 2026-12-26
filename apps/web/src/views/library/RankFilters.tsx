import { CATEGORY_NAMES, type CorpusManifest, LANGUAGE_PROFILES } from '@layerbench/core';
import { Switch, SwitchGroup } from '../../components/FeatureSwitches.js';
import type { SortKey } from '../../engine/use-summaries.js';
import { useLibraryName } from '../../state/library-name.js';
import { useSession } from '../../state/session.js';
import type { Params } from '../../url/params.js';
import { SettingsFields } from '../AnalysisSelects.js';
import type { BoardChoice, CategoryChoice, LanguageChoice } from './listing.js';

export const SORTS: [SortKey, string][] = [
  ['effort', 'Effort'],
  ['sfb', 'SFB'],
  ['name', 'Name'],
  ['home_row', 'Home row'],
];

/**
 * Whether the bundled layouts, the custom ones and the community ones are listed, with how many
 * there are of each. Any of them can be left out; with all three out nothing is listed, and the
 * Library says so.
 */
function SourceFilter({
  bundled,
  custom,
  community,
}: {
  bundled: number;
  custom: number;
  community: number;
}) {
  const hideBundled = useSession((s) => s.hideBundled);
  const setHideBundled = useSession((s) => s.setHideBundled);
  const hideCustom = useSession((s) => s.hideCustom);
  const setHideCustom = useSession((s) => s.setHideCustom);
  const hideCommunity = useSession((s) => s.hideCommunity);
  const setHideCommunity = useSession((s) => s.setHideCommunity);
  return (
    <SwitchGroup legend="Layouts">
      <Switch
        label="Bundled layouts"
        count={bundled}
        checked={!hideBundled}
        onChange={(on) => setHideBundled(!on)}
      />
      <Switch
        label="Custom layouts"
        count={custom}
        checked={!hideCustom}
        onChange={(on) => setHideCustom(!on)}
      />
      <Switch
        label="Community layouts"
        count={community}
        checked={!hideCommunity}
        onChange={(on) => setHideCommunity(!on)}
      />
    </SwitchGroup>
  );
}

/** The part of a name the layouts listed have. Kept for the visit alone: see `useLibraryName`. */
function NameFilter() {
  const name = useLibraryName((s) => s.name);
  const setName = useLibraryName((s) => s.setName);
  return (
    <label className="form-control">
      <span className="label-text">Name</span>
      <input
        type="search"
        className="input input-sm input-bordered w-full"
        placeholder="Any part of a layout’s name"
        autoComplete="off"
        spellCheck={false}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </label>
  );
}

/** Checkboxes for the categories whose layouts are listed, with one for all of them. */
function CategoryFilter({ categories }: { categories: CategoryChoice[] }) {
  const hidden = useSession((s) => s.hiddenCategories);
  const showCategories = useSession((s) => s.showCategories);
  const ids = categories.map((c) => c.id);
  return (
    <SwitchGroup
      legend="Categories"
      all={{
        shown: ids.filter((id) => !hidden.includes(id)).length,
        total: ids.length,
        onChange: (on) => showCategories(ids, on),
      }}
    >
      {categories.map((c) => (
        <Switch
          key={c.id}
          label={CATEGORY_NAMES[c.id]}
          count={c.count}
          checked={!hidden.includes(c.id)}
          onChange={(on) => showCategories([c.id], on)}
        />
      ))}
    </SwitchGroup>
  );
}

/**
 * Checkboxes for the languages whose layouts are listed, with one for all of them and one for none:
 * a layout stays listed while a language it declares is ticked.
 */
function LanguageFilter({ languages }: { languages: LanguageChoice[] }) {
  const hidden = useSession((s) => s.hiddenLanguages);
  const showLanguages = useSession((s) => s.showLanguages);
  const tags = languages.map((l) => l.tag);
  return (
    <SwitchGroup
      legend="Languages"
      all={{
        shown: tags.filter((tag) => !hidden.includes(tag)).length,
        total: tags.length,
        onChange: (on) => showLanguages(tags, on),
        none: true,
      }}
    >
      {languages.map((l) => (
        <Switch
          key={l.tag}
          label={LANGUAGE_PROFILES[l.tag]?.name ?? l.tag}
          count={l.count}
          checked={!hidden.includes(l.tag)}
          onChange={(on) => showLanguages([l.tag], on)}
        />
      ))}
    </SwitchGroup>
  );
}

/** All board presets stay selectable, including those with no layouts. */
function BoardFilter({ boards }: { boards: BoardChoice[] }) {
  const hidden = useSession((s) => s.hiddenBoards);
  const showBoards = useSession((s) => s.showBoards);
  const ids = boards.map((b) => b.id);
  return (
    // Board names are long: one to a line on a phone, two from 640px.
    <SwitchGroup
      legend="Boards"
      columns="grid-cols-1 sm:grid-cols-2"
      all={{
        shown: ids.filter((id) => !hidden.includes(id)).length,
        total: ids.length,
        onChange: (on) => showBoards(ids, on),
      }}
    >
      {boards.map((b) => (
        <Switch
          key={b.id}
          label={b.label}
          count={b.count}
          checked={!hidden.includes(b.id)}
          onChange={(on) => showBoards([b.id], on)}
        />
      ))}
    </SwitchGroup>
  );
}

/**
 * What the Library ranks and lists by, drawn in its Rank and filter dialog: a part of the name of the
 * layouts listed, first as the one most reached for, the text, rules and switches they are scored with,
 * whether bundled, custom and community layouts are listed, and which categories, languages and boards
 * are. The order stays on the page, beside it.
 */
export function RankFilters({
  params,
  onChange,
  corpora,
  boards,
  categories,
  languages,
  bundledCount,
  customCount,
  communityCount,
}: {
  params: Params;
  onChange: (patch: Partial<Params>) => void;
  corpora: CorpusManifest[];
  boards: BoardChoice[];
  categories: CategoryChoice[];
  languages: LanguageChoice[];
  /** How many bundled layouts there are, listed or not. */
  bundledCount: number;
  /** How many custom layouts there are, listed or not. */
  customCount: number;
  /** How many community layouts there are, listed or not. */
  communityCount: number;
}) {
  return (
    <>
      <NameFilter />
      <div className="lb-toolbar flex flex-row flex-wrap items-end gap-3">
        <SettingsFields params={params} onChange={onChange} corpora={corpora} verb="Rank" />
      </div>
      <SourceFilter bundled={bundledCount} custom={customCount} community={communityCount} />
      <CategoryFilter categories={categories} />
      <LanguageFilter languages={languages} />
      <BoardFilter boards={boards} />
    </>
  );
}
