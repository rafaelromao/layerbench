import type { Predicate, Rule, RuleSet, RuleSetFault } from '@layerbench/core';

/**
 * A predicate written back out as text. The rule table shows this so a reader can see what a rule
 * actually tests without opening the document.
 */
export function describeWhere(where: Predicate | null | undefined): string {
  if (!where) return '';
  if ('all' in where && Array.isArray(where.all)) {
    return `all(${where.all.map(describeWhere).join(' ')})`;
  }
  if ('any' in where && Array.isArray(where.any)) {
    return `any(${where.any.map(describeWhere).join(' ')})`;
  }
  if ('none' in where && Array.isArray(where.none)) {
    return `none(${where.none.map(describeWhere).join(' ')})`;
  }
  return Object.entries(where)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' ');
}

/** How a rule turns what it matched into its number, and what it is a share of when not of all. */
export function describeAggregate(rule: Rule): string {
  const aggregate = rule.aggregate ?? 'percent_of_ngrams';
  const of = rule.aggregate_opts?.of;
  return of ? `${aggregate} of ${describeWhere(of)}` : aggregate;
}

/** What a rule reads, in one line: the n-gram shape, or the statistic it pulls. */
export function describeSource(rule: Rule): string {
  const source = rule.source ?? 'ngram';
  if (source === 'ngram' && rule.ngram) {
    return `n=${rule.ngram.n} skip=${JSON.stringify(rule.ngram.skip ?? 0)}`;
  }
  if (source === 'stat') return `stat=${rule.stat ?? '?'}`;
  if (source === 'run') return `run by ${rule.run?.by ?? 'hand'}`;
  if (source === 'travel') return `travel ${rule.travel_mode ?? 'continuous'}`;
  return source;
}

/** A path in a document, as its faults name it: `bands.bounds[1]`. */
function pathText(path: readonly (string | number)[]): string {
  return path.map((k, i) => (typeof k === 'number' ? `[${k}]` : i > 0 ? `.${k}` : k)).join('');
}

/** A problem of a rule set: the rule it is in, if one, and where and what it is, in words. */
export interface Problem {
  /** The rule's place in the set, or null for a problem of the set as a whole. */
  rule: number | null;
  /** The field it is in, in the rule when it is in one: `bands.bounds[1]`. */
  field: string;
  /** Where it is and what is wrong, for the list of the set's problems. */
  text: string;
}

/** The problems of a set as an editor lists them: each fault, named by its rule and field. */
export function describeFaults(ruleSet: RuleSet, faults: readonly RuleSetFault[]): Problem[] {
  return faults.map(({ path, message }) => {
    const [top, index, ...rest] = path;
    const rule = top === 'rules' && typeof index === 'number' ? ruleSet.rules[index] : undefined;
    if (!rule) {
      const field = pathText(path);
      return { rule: null, field, text: field ? `${field}: ${message}` : message };
    }
    const field = pathText(rest);
    return {
      rule: index as number,
      field,
      text: `${rule.label ?? rule.id}${field ? `, ${field}` : ''}: ${message}`,
    };
  });
}
