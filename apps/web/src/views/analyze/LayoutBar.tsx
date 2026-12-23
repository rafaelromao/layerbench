import {
  type CorpusManifest,
  type IndexEntry,
  isLayoutLink,
  LANGUAGE_PROFILES,
  type LanguageVerdict,
  type Layout,
  messageOf,
  toCanonicalJson,
  withAddedLanguages,
} from '@layerbench/core';
import { useState } from 'react';
import { track } from '../../analytics/client.js';
import {
  BAR_BUTTON,
  BAR_BUTTON_NEXT,
  BAR_ICON_BUTTON,
  BAR_SETTINGS,
  IconOrWords,
} from '../../components/bar-button.js';
import { Switch, SwitchGroup } from '../../components/FeatureSwitches.js';
import { durationBucket } from '../../contract/events.js';
import { addedText, verdictText } from '../../engine/measure-languages.js';
import { ProposedBadge } from '../../proposals/ProposedBadge.js';
import { SyncNote } from '../../storage/SyncNote.js';
import type { Params } from '../../url/params.js';
import type { ShareOffer } from '../../url/share-offer.js';
import { SampleSelect, SettingsFields } from '../AnalysisSelects.js';
import { TextAreaField, TextField } from '../edit/inspector/controls.js';
import { LayoutOptions } from '../LayoutOptions.js';
import { SettingsDialog, settingsSummary } from '../SettingsDialog.js';
import { ShareButton } from '../ShareButton.js';
import type { AnalysisSettingsState } from '../useAnalysisSettings.js';

/**
 * The layout in hand and what it is measured on. In sight: its name, whether it is saved, whether a
 * change proposed from it is open, the ways to save it, over itself or as a copy, the way to submit
 * a custom layout to the Library, which layout this is, what the numbers are made with, and the way
 * to compare it. The languages it is for are chips in the Summary, above the numbers.
 * In the Settings dialog: its author, description and link, the languages it is for, the text and
 * rules the numbers come from, the switches, and whether the board draws the combos that type.
 */
export function LayoutBar({
  layout,
  dirty,
  saving,
  onMeta,
  onMeasureLanguages,
  onSave,
  onCancel,
  onSubmit,
  onSaveAsCopy,
  onPromote,
  onDeleteVariant,
  onNewVariant,
  copiesOnSave,
  proposal,
  proposalMerged,
  layoutRef,
  onPick,
  custom,
  variants,
  corpora,
  params,
  settings,
  onParams,
  onCompare,
  onShareLink,
  showCombos,
}: {
  layout: Layout;
  dirty: boolean;
  saving: boolean;
  onMeta: (meta: {
    name?: string;
    author?: string;
    description?: string;
    link?: string;
    languages?: string[];
  }) => void;
  /**
   * Measure the languages the layout performs well in, adding them as an edit that Undo takes back;
   * what it found, or why it could not.
   */
  onMeasureLanguages: () => Promise<LanguageVerdict[]>;
  onSave: () => void;
  /** Give the layout back its saved state; absent when there is no saved state to give back. */
  onCancel?: () => void;
  /** Propose it as a community layout; absent for a layout that is not a custom one. */
  onSubmit?: () => void;
  /** Save a copy of it, as it is now, under a name asked for, and open that. */
  onSaveAsCopy: () => void;
  /** Make a custom layout of the variant open, which is asked for in place of a copy; absent for any other. */
  onPromote?: () => void;
  /** Delete the variant open; absent for any other layout. */
  onDeleteVariant?: () => void;
  /** Keep it, as it is now, as a variant; absent for a layout stored nowhere, which can have none. */
  onNewVariant?: () => void;
  /** Saving makes a copy, as this layout is not one of the user's custom layouts yet. */
  copiesOnSave: boolean;
  /** The pull request of the change proposed from this custom layout, while it is open. */
  proposal?: string;
  /** The change is merged, and this app, built before, does not have it yet. */
  proposalMerged?: boolean;
  /** The layout the link names, for the picker. */
  layoutRef: string;
  onPick: (layoutRef: string) => void;
  /** The custom layouts in the Library, offered beside the bundled ones. */
  custom: IndexEntry[];
  /** The variants kept here, each listed with the layout it is of. */
  variants: IndexEntry[];
  corpora: CorpusManifest[];
  params: Params;
  /** What the numbers are made on, as far as their rule set is read. */
  settings: AnalysisSettingsState;
  onParams: (overrides: Partial<Params>) => void;
  onCompare: () => void;
  onShareLink: () => Promise<ShareOffer | null>;
  /** Whether the board draws the combos that type; absent when the layout has none. */
  showCombos?: { on: boolean; onChange: (on: boolean) => void };
}) {
  // Where the name has a line to itself, over the buttons, which then share out theirs.
  const own = onSubmit || onDeleteVariant;
  const nameLine = proposal
    ? 'max-md:basis-full'
    : own
      ? 'max-sm:basis-full'
      : 'max-[22.5rem]:basis-full';
  const share = own ? 'max-sm:grow' : 'max-[22.5rem]:grow';
  return (
    <section
      className="lb-editor-bar card bg-base-100 border border-base-300 gap-1 sm:gap-3 px-2 sm:px-3 py-2"
      aria-label="Layout"
    >
      {/* The name and the ways to keep it, and what comes with an edit takes room from the name,
          never moving a button. On a phone the unsaved badge is a dot and Save as copy says Copy. A
          layout that comes with the app has its buttons beside its name but on the narrowest phone;
          a custom layout has Submit too, and a variant Promote and Delete, so on a phone theirs take
          a line of their own under the name, edited or not, and share it out. A change proposed
          takes more room still, which only a desk has. */}
      <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
        <div className={`flex flex-1 items-center gap-1 sm:gap-2 ${nameLine}`}>
          <TextField
            label="Name"
            value={layout.name}
            mono={false}
            className="input-ghost font-semibold text-base flex-1 w-16 min-w-16 px-1"
            onCommit={(name) => {
              if (name.trim()) onMeta({ name: name.trim() });
            }}
          />
          {proposal && <ProposedBadge href={proposal} size="sm" merged={proposalMerged} />}
          {dirty && (
            <span
              className="badge badge-warning badge-sm shrink-0 max-sm:size-2.5 max-sm:p-0"
              title="Unsaved changes"
            >
              <span className="max-sm:sr-only">unsaved</span>
            </span>
          )}
          {/* Only while there is something to discard; Undo takes it back, so it does not ask. */}
          {dirty && onCancel && (
            <button
              type="button"
              className={BAR_BUTTON}
              title="Discard the unsaved changes; Undo brings them back"
              disabled={saving}
              onClick={onCancel}
            >
              Cancel
            </button>
          )}
        </div>
        <button
          type="button"
          className={`${dirty ? BAR_BUTTON_NEXT : BAR_BUTTON} ${share}`}
          title={copiesOnSave ? 'Save a copy in your custom layouts' : 'Keep it in the Library'}
          disabled={saving}
          onClick={onSave}
        >
          Save
        </button>
        {/* Second to Save, which keeps the edits in the layout itself. */}
        {onPromote ? (
          <button
            type="button"
            className={`${BAR_BUTTON} ${share}`}
            title="Make a custom layout of its own of this variant, and open it"
            disabled={saving}
            onClick={onPromote}
          >
            Promote
          </button>
        ) : (
          <button
            type="button"
            className={`${BAR_BUTTON} ${share}`}
            title="Save a copy of it under a new name, and open the copy"
            disabled={saving}
            onClick={onSaveAsCopy}
            aria-label="Save as copy"
          >
            <span className="max-sm:hidden">Save as copy</span>
            <span className="sm:hidden">Copy</span>
          </button>
        )}
        {onSubmit && (
          <button
            type="button"
            className={`${BAR_BUTTON} ${share}`}
            title="Propose it by a pull request: for the Library's community layouts, or as a change to the Library's layout that goes by its name"
            onClick={onSubmit}
          >
            Submit
          </button>
        )}
        {/* In Submit's place, which a variant has not: one is submitted once it is promoted. */}
        {onDeleteVariant && (
          <button
            type="button"
            className={`${BAR_BUTTON} ${share}`}
            aria-label="Delete variant"
            title="Delete this variant, and open the layout it is a variant of"
            disabled={saving}
            onClick={onDeleteVariant}
          >
            <span className="max-sm:hidden">Delete variant</span>
            <span className="sm:hidden">Delete</span>
          </button>
        )}
        {/* Another way to keep it, beside it rather than over it. Last, so on a phone its square is
            over the ones of the row below. */}
        {onNewVariant && (
          <button
            type="button"
            className={BAR_ICON_BUTTON}
            aria-label="New variant"
            title="Keep this layout as it is now as a variant, beside the layout itself, and open it"
            disabled={saving}
            onClick={onNewVariant}
          >
            <IconOrWords icon={<path d="M12 5v14M5 12h14" />}>New variant</IconOrWords>
          </button>
        )}
      </div>
      {/* Where what was just saved is: kept in this browser only, or not sent for a reason. */}
      <SyncNote />
      {/* On a phone the picker shows the layout's name without a caption, and the buttons are squares
          that fit beside it on the narrowest one. The picker keeps a width its names can be read in,
          and at a desk gives way to the buttons before they would be drawn over each other: in a
          window that narrow it is the browser's own, as on a phone, which ends a long name in an
          ellipsis before the arrow. */}
      <div id="analyze-toolbar" className="flex flex-wrap items-end gap-1 sm:flex-nowrap sm:gap-3">
        <label className="form-control min-w-36 flex-1 sm:min-w-0 sm:flex-initial">
          <span className="label-text text-xs max-sm:sr-only">Layout</span>
          <select
            name="layout"
            aria-label="Layout"
            className="select select-sm select-bordered w-full max-md:appearance-none sm:min-w-48"
            value={layoutRef}
            onChange={(e) => onPick(e.target.value)}
          >
            <LayoutOptions
              custom={custom}
              variants={variants}
              current={layoutRef}
              currentName={layout.name}
            />
          </select>
        </label>
        <div className="flex shrink-0 items-center gap-1 max-sm:ml-auto sm:min-w-min sm:flex-1 sm:gap-2">
          <div className="sm:min-w-min sm:flex-1">
            <SettingsDialog summary={settingsSummary(settings, corpora)} bar={BAR_SETTINGS}>
              <fieldset className="grid gap-2">
                <legend className="float-left col-span-full text-xs font-semibold">
                  This layout
                </legend>
                <div className="form-control min-w-0 sm:max-w-xs">
                  <span className="label-text text-xs" aria-hidden="true">
                    Author
                  </span>
                  <TextField
                    label="Author"
                    value={layout.author ?? ''}
                    mono={false}
                    className="w-full"
                    onCommit={(author) => onMeta({ author })}
                  />
                </div>
                <div className="form-control min-w-0">
                  <span className="label-text text-xs" aria-hidden="true">
                    Description
                  </span>
                  <TextAreaField
                    label="Description"
                    value={layout.description ?? ''}
                    className="w-full"
                    onCommit={(description) => onMeta({ description })}
                  />
                </div>
                {/* A layout opened anew is a Workbench, and so a Link field, of its own. */}
                <LinkField link={layout.link ?? ''} onChange={(link) => onMeta({ link })} />
                <LanguagesField
                  layout={layout}
                  languages={layout.languages ?? []}
                  onChange={(languages) => onMeta({ languages })}
                  onMeasure={onMeasureLanguages}
                />
              </fieldset>
              <h3 className="text-xs font-semibold">What the numbers are made with</h3>
              <div className="lb-toolbar flex flex-row flex-wrap items-end gap-3">
                <SettingsFields
                  params={params}
                  onChange={onParams}
                  corpora={corpora}
                  verb="Analyze"
                  afterCounts={
                    <SampleSelect
                      value={params.sample}
                      onChange={(sample) => onParams({ sample })}
                    />
                  }
                  afterSwitches={
                    showCombos && (
                      <SwitchGroup legend="On the board">
                        <Switch
                          label="Combos"
                          title="Draw the combos that type on the board"
                          checked={showCombos.on}
                          onChange={showCombos.onChange}
                        />
                      </SwitchGroup>
                    )
                  }
                />
              </div>
            </SettingsDialog>
          </div>
          <button
            type="button"
            className={BAR_ICON_BUTTON}
            aria-label="Compare"
            title="Compare"
            onClick={onCompare}
          >
            <IconOrWords icon={<path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4" />}>
              Compare
            </IconOrWords>
          </button>
          <ShareButton createTarget={onShareLink} />
        </div>
      </div>
    </section>
  );
}

/**
 * Where the layout comes from: the author's keymap, firmware or page. Optional; one given is an
 * http(s) URL, and anything else stays in the field, said wrong, and is not kept.
 */
function LinkField({ link, onChange }: { link: string; onChange: (link: string) => void }) {
  const [wrong, setWrong] = useState(false);
  // A link set another way, by Undo, is not the one said wrong.
  const [shown, setShown] = useState(link);
  if (shown !== link) {
    setShown(link);
    setWrong(false);
  }
  return (
    // Typing again takes the warning away until the link is left again.
    <div className="form-control min-w-0 sm:max-w-md" onInput={() => setWrong(false)}>
      <span className="label-text text-xs" aria-hidden="true">
        Link <span className="opacity-60">(optional)</span>
      </span>
      <div className="flex items-center gap-2">
        <TextField
          label="Link"
          value={link}
          mono={false}
          placeholder="https://…"
          className={`w-full ${wrong ? 'input-error' : ''}`}
          tidy={(text) => text.trim()}
          invalid={wrong}
          // Escape puts the link back as it was, which is no longer wrong.
          onKeyDown={(e) => {
            if (e.key === 'Escape') setWrong(false);
          }}
          onCommit={(given) => {
            const ok = !given || isLayoutLink(given);
            setWrong(!ok);
            if (ok) onChange(given);
          }}
        />
        {link && !wrong && (
          <a
            className="link text-xs shrink-0"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the link (opens in a new tab)"
          >
            Open
          </a>
        )}
      </div>
      {wrong && (
        <p role="alert" className="text-xs text-error">
          A link is one address starting with http:// or https://.
        </p>
      )}
    </div>
  );
}

/** The layout as an analysis reads it, whatever languages it is for. */
function layoutWithoutLanguages(layout: Layout): string {
  return JSON.stringify(toCanonicalJson({ ...layout, languages: [] }));
}

/**
 * The languages the layout is for. Analyze and the Library hold it to them, as well as to the
 * text's: one that is for Spanish and has no `ñ` is told so on any text. A tag with no profile here,
 * written into the JSON, is kept as it is. "Measure languages" adds each language the layout types
 * and performs well in, and says which it added and why not the others.
 */
function LanguagesField({
  layout,
  languages,
  onChange,
  onMeasure,
}: {
  layout: Layout;
  languages: string[];
  onChange: (languages: string[]) => void;
  onMeasure: () => Promise<LanguageVerdict[]>;
}) {
  const known = Object.values(LANGUAGE_PROFILES);
  const others = languages.filter((tag) => !known.some((p) => p.tag === tag));
  const toggle = (tag: string, on: boolean) => {
    const chosen = known.map((p) => p.tag).filter((t) => (t === tag ? on : languages.includes(t)));
    onChange([...chosen, ...others]);
  };
  const [measuring, setMeasuring] = useState(false);
  /**
   * What the last measurement came to: what it found and the languages the layout had once they
   * were added, or why it failed; and the layout it was of, without its languages.
   */
  const [outcome, setOutcome] = useState<
    | { kind: 'found'; layout: string; verdicts: LanguageVerdict[]; languages: string[] }
    | { kind: 'failed'; layout: string; error: string }
    | null
  >(null);
  const measure = async () => {
    const measured = layoutWithoutLanguages(layout);
    const started = Date.now();
    setMeasuring(true);
    try {
      const verdicts = await onMeasure();
      track('analysis_completed', {
        language: 'mixed',
        duration: durationBucket(Date.now() - started),
      });
      setOutcome({
        kind: 'found',
        layout: measured,
        verdicts,
        // The languages as the edit leaves them: as they are when it adds none.
        languages: verdicts.some((v) => v.kind === 'added')
          ? withAddedLanguages(languages, verdicts)
          : languages,
      });
    } catch (e) {
      track('operation_failed', { operation: 'analysis', category: 'other' });
      setOutcome({
        kind: 'failed',
        layout: measured,
        error: messageOf(e),
      });
    } finally {
      setMeasuring(false);
    }
  };
  // What was found is said while it is still so: the Effort and the letters are the layout's as it
  // was measured, and the languages are those it left. Another edit, Undo included, leaves it
  // saying what is no longer the case.
  const current = outcome && outcome.layout === layoutWithoutLanguages(layout) ? outcome : null;
  const failed = current?.kind === 'failed' ? current.error : null;
  const shown =
    current?.kind === 'found' &&
    current.languages.length === languages.length &&
    current.languages.every((t, i) => languages[i] === t)
      ? current.verdicts
      : null;
  return (
    <fieldset className="form-control min-w-0">
      <legend className="label-text text-xs">Languages it is for</legend>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {known.map((p) => (
          <label key={p.tag} className="label cursor-pointer gap-1.5 py-0">
            <input
              type="checkbox"
              className="checkbox checkbox-xs"
              checked={languages.includes(p.tag)}
              onChange={(e) => toggle(p.tag, e.target.checked)}
            />
            <span className="label-text text-xs">{p.name}</span>
          </label>
        ))}
        <button
          type="button"
          className="btn btn-xs btn-outline"
          title="Add each language it types whose news text it performs well in: its Effort there is in the better half of the bundled layouts'"
          disabled={measuring}
          onClick={measure}
        >
          {measuring ? 'Measuring…' : 'Measure languages'}
        </button>
      </div>
      {failed !== null && (
        <p role="alert" className="text-xs text-error">
          {failed}
        </p>
      )}
      {shown && (
        <div role="status" className="mt-1 grid gap-0.5 text-xs">
          <p className="font-semibold">{addedText(shown)}</p>
          <ul className="grid gap-0.5">
            {shown.map((v) => {
              const line = verdictText(v);
              return line === null ? null : <li key={v.tag}>{line}</li>;
            })}
          </ul>
        </div>
      )}
    </fieldset>
  );
}
