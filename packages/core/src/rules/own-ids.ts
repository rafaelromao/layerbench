import type { Rule, RuleSet } from './types.js';

/** A rule given an id of its own: the one it was written with, and the one it has now. */
export interface RenumberedRule {
  from: string;
  to: string;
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
 * A rule set in which each rule after the first of one id has an id of its own, and which rules
 * those are. The rules keep their order, and the same set gives the same ids every time.
 */
export function withOwnIds(ruleSet: RuleSet): { ruleSet: RuleSet; renumbered: RenumberedRule[] } {
  const taken = new Set(ruleSet.rules.map((r) => r.id));
  const seen = new Set<string>();
  const renumbered: RenumberedRule[] = [];
  const rules = ruleSet.rules.map((rule): Rule => {
    if (!seen.has(rule.id)) {
      seen.add(rule.id);
      return rule;
    }
    const id = nextId(rule.id, taken);
    taken.add(id);
    renumbered.push({ from: rule.id, to: id });
    return { ...rule, id };
  });
  return { ruleSet: { ...ruleSet, rules }, renumbered };
}
