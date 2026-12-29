import { catalogRules } from './catalog.js';
import type { Rule, RuleSet } from './types.js';

/** A rule given an id of its own: the one it was written with, and the one it has now. */
export interface RenumberedRule {
  from: string;
  to: string;
  /** What the rule is called, when that says more than its id. */
  label?: string;
}

/** `id`, counted on from the number it ends in, or from 2, to the first that is not `taken`. */
function nextId(id: string, taken: ReadonlySet<string>): string {
  // Nine digits at most, so that counting on is exact and comes to an end.
  const [, base = id, last = '1'] = /^(.*)_(\d{1,9})$/s.exec(id) ?? [];
  let n = Number(last) + 1;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/**
 * The ids a number is read by: a built-in rule's, which the app looks up by name (the summary, the
 * rulers), and the two each ratio of the set names, on or off, as the engine reads them.
 */
function readById(ruleSet: RuleSet): Set<string> {
  const ids = new Set(catalogRules().map((r) => r.id));
  for (const { aggregate, aggregate_opts: parts } of ruleSet.rules)
    if (aggregate === 'ratio') ids.add(parts?.numerator ?? '').add(parts?.denominator ?? '');
  return ids;
}

/**
 * A rule set in which each rule after the first of one id has an id of its own, and which rules
 * those are. Two of an id a number is read by (`readById`) keep it, as which of them is meant is
 * not known. The rules keep their order, and the same set gives the same ids every time.
 */
export function withOwnIds(ruleSet: RuleSet): { ruleSet: RuleSet; renumbered: RenumberedRule[] } {
  const named = readById(ruleSet);
  const taken = new Set([...named, ...ruleSet.rules.map((r) => r.id)]);
  const seen = new Set<string>();
  const renumbered: RenumberedRule[] = [];
  const rules = ruleSet.rules.map((rule): Rule => {
    if (named.has(rule.id) || !seen.has(rule.id)) {
      seen.add(rule.id);
      return rule;
    }
    const id = nextId(rule.id, taken);
    taken.add(id);
    // The Composer labels a rule given no label by its id.
    const byId = rule.label === undefined || rule.label === rule.id;
    renumbered.push({ from: rule.id, to: id, ...(!byId && { label: rule.label }) });
    return { ...rule, id, ...(rule.label === rule.id && { label: id }) };
  });
  return { ruleSet: { ...ruleSet, rules }, renumbered };
}
