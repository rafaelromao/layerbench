import {
  catalogRule,
  catalogRules,
  type RenumberedRule,
  type Rule,
  type RuleSet,
} from '@layerbench/core';
import {
  buildRule,
  type ComposerPredicate,
  type ComposerState,
  coerceGlobal,
  NEW_COMPOSER,
  parseBounds,
} from './composer.js';

export interface RulesState {
  ruleSet: RuleSet;
  /** The definitions removed from this set, including any edits and preset-specific scoring. */
  removed: ReadonlyMap<string, Rule>;
  /** Where the current set came from: a preset id, or `custom:<id>`; null until one is loaded. */
  sourceRef: string | null;
  dirty: boolean;
  /**
   * The rules of the set that were given an id of their own as it was read, for the page to say so
   * until the set is saved with them. One removed is told of no more, even if a rule added later
   * takes its id.
   */
  renumbered: RenumberedRule[];
  composer: ComposerState;
  jsonText: string;
  jsonError: string | null;
  /** Why the Composer's last rule was not added, until the form changes. */
  composerError: string | null;
  notice: string | null;
}

export type RulesAction =
  | { type: 'load'; ruleSet: RuleSet; ref: string; renumbered?: RenumberedRule[] }
  // A rule is the one at `index` in the set: two may have one id, in a set saved before that was
  // refused, and each is changed or removed alone.
  | { type: 'toggleRule'; index: number }
  | { type: 'removeRule'; index: number }
  | { type: 'restoreRule'; id: string }
  | { type: 'setWeight'; index: number; value: string }
  | { type: 'setBounds'; index: number; value: string }
  | { type: 'setGlobal'; name: string; value: string }
  | { type: 'toggleScore' }
  | { type: 'composerChange'; patch: Partial<ComposerState> }
  | { type: 'composerSetPredicate'; index: number; patch: Partial<ComposerPredicate> }
  | { type: 'composerAddPredicate' }
  | { type: 'composerRemovePredicate'; index: number }
  | { type: 'composerAddRule' }
  | { type: 'exportJson' }
  | { type: 'jsonChange'; text: string }
  | { type: 'importJson'; ruleSet: RuleSet }
  | { type: 'jsonError'; error: string }
  | { type: 'saved'; ref: string }
  | { type: 'clearNotice' };

export function initialRulesState(
  ruleSet: RuleSet,
  ref: string | null,
  renumbered: RenumberedRule[] = [],
): RulesState {
  return {
    ruleSet,
    removed: new Map(),
    sourceRef: ref,
    dirty: false,
    renumbered,
    composer: NEW_COMPOSER,
    jsonText: '',
    jsonError: null,
    composerError: null,
    notice: null,
  };
}

function mapRule(state: RulesState, index: number, fn: (rule: Rule) => Rule): RulesState {
  return {
    ...state,
    dirty: true,
    ruleSet: {
      ...state.ruleSet,
      rules: state.ruleSet.rules.map((r, i) => (i === index ? fn(r) : r)),
    },
  };
}

export function rulesReducer(state: RulesState, action: RulesAction): RulesState {
  switch (action.type) {
    case 'load':
      return initialRulesState(action.ruleSet, action.ref, action.renumbered);

    case 'toggleRule':
      return mapRule(state, action.index, (r) => ({ ...r, enabled: r.enabled === false }));

    case 'removeRule': {
      const rule = state.ruleSet.rules[action.index];
      if (!rule) return state;
      const removed = new Map(state.removed);
      if (catalogRule(rule.id)) removed.set(rule.id, rule);
      return {
        ...state,
        removed,
        dirty: true,
        renumbered: state.renumbered.filter((r) => r.to !== rule.id),
        ruleSet: {
          ...state.ruleSet,
          rules: state.ruleSet.rules.filter((_, i) => i !== action.index),
        },
      };
    }

    case 'restoreRule': {
      const rule = removedBuiltIns(state).find((r) => r.id === action.id);
      if (!rule) return state;
      const removed = new Map(state.removed);
      removed.delete(action.id);
      return {
        ...state,
        removed,
        dirty: true,
        ruleSet: { ...state.ruleSet, rules: [...state.ruleSet.rules, rule] },
      };
    }

    case 'setWeight': {
      const weight = Number.parseFloat(action.value);
      return mapRule(state, action.index, (r) => ({
        ...r,
        score: { weight: Number.isFinite(weight) ? weight : 0 },
      }));
    }

    case 'setBounds': {
      // As typed, so the field and the set agree: bounds that do not ascend are a problem of the
      // set, named on the page, and keep it from being saved until they do.
      const bounds = parseBounds(action.value);
      return mapRule(state, action.index, (r) => {
        // An empty list means the metric has no bands at all, not bands with no bounds.
        if (bounds.length === 0) {
          const { bands: _bands, ...rest } = r;
          return rest;
        }
        // Names are by position, so they hold while they reach every category, as they do for as many
        // bounds or fewer. More bounds run past them, and what a name was said of is lost: the
        // standard names are then given by position again.
        const labels = r.bands?.labels;
        return {
          ...r,
          bands: {
            direction: r.bands?.direction ?? 'lower_is_better',
            bounds,
            ...(labels && labels.length > bounds.length ? { labels } : {}),
          },
        };
      });
    }

    case 'setGlobal':
      return {
        ...state,
        dirty: true,
        ruleSet: {
          ...state.ruleSet,
          globals: { ...state.ruleSet.globals, ...coerceGlobal(action.name, action.value) },
        },
      };

    case 'toggleScore':
      return {
        ...state,
        dirty: true,
        ruleSet: { ...state.ruleSet, score_enabled: !state.ruleSet.score_enabled },
      };

    case 'composerChange':
      return { ...state, composer: { ...state.composer, ...action.patch }, composerError: null };

    case 'composerSetPredicate':
      return {
        ...state,
        composer: {
          ...state.composer,
          predicates: state.composer.predicates.map((p, i) =>
            i === action.index ? { ...p, ...action.patch } : p,
          ),
        },
      };

    case 'composerAddPredicate':
      return {
        ...state,
        composer: {
          ...state.composer,
          predicates: [...state.composer.predicates, { type: 'same_finger', value: 'true' }],
        },
      };

    case 'composerRemovePredicate':
      return {
        ...state,
        composer: {
          ...state.composer,
          predicates: state.composer.predicates.filter((_, i) => i !== action.index),
        },
      };

    case 'composerAddRule': {
      const rule = buildRule(
        state.composer,
        state.ruleSet.rules.map((r) => r.id),
      );
      // Rules are told apart by their ids: one the set has already is not added.
      const taken = state.ruleSet.rules.find((r) => r.id === rule.id);
      if (taken)
        return {
          ...state,
          composerError: `Not added: the set has a rule ${rule.id} already (${taken.label ?? taken.id}). Give this one another id.`,
        };
      return {
        ...state,
        dirty: true,
        ruleSet: { ...state.ruleSet, rules: [...state.ruleSet.rules, rule] },
        composer: NEW_COMPOSER,
        composerError: null,
        notice: `Rule ${rule.id} added`,
      };
    }

    case 'exportJson':
      return { ...state, jsonText: JSON.stringify(state.ruleSet, null, 2), jsonError: null };

    case 'jsonChange':
      return { ...state, jsonText: action.text };

    case 'importJson':
      return {
        ...state,
        dirty: true,
        ruleSet: action.ruleSet,
        removed: new Map(),
        renumbered: [],
        jsonError: null,
      };

    case 'jsonError':
      return { ...state, jsonError: action.error };

    case 'saved':
      return { ...state, dirty: false, renumbered: [], sourceRef: action.ref };

    case 'clearNotice':
      return { ...state, notice: null };

    default:
      return state;
  }
}

/** Offer a rule as it was removed. A set opened without it can still add the catalog version. */
export function removedBuiltIns({ ruleSet, removed }: RulesState): Rule[] {
  const present = new Set(ruleSet.rules.map((r) => r.id));
  return catalogRules()
    .filter((r) => !present.has(r.id))
    .map((r) => removed.get(r.id) ?? r);
}
