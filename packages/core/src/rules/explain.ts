import { sameFingerPairs } from './predicates.js';
import type { Rule, RuleSet } from './types.js';

/**
 * What the card of a rule's number shows, in words, one part for each thing that can be on it: null
 * for one the rule never has. A card says only the parts it draws.
 */
export interface RuleExplanation {
  /** What the rule counts. */
  counts: string;
  /** What its number is, and what it is a share of. */
  number: string;
  /** Whose the finger bars are. */
  fingers: string | null;
}

/** What a rule counts, one and many of it, by how many keys it reads. */
const SEQUENCES = {
  1: ['press', 'presses'],
  2: ['pair', 'pairs'],
  3: ['trigram', 'trigrams'],
} as const;

/** Whose the finger bars are, as `evalNgram` credits them. */
function fingersOf(rule: Rule): string {
  const n = rule.ngram?.n ?? 2;
  const [one, many] = SEQUENCES[n];
  const share = `Each bar is a finger's share of the ${many} counted.`;
  if (sameFingerPairs(rule.where, n).length > 0) return share;
  return `${share} A ${one} counts for the finger that ends it, not for every finger in it.`;
}

/** What a rule's card shows, read from the rule as the engine reads it. */
export function explainRule(rule: Rule, _ruleSet: RuleSet): RuleExplanation {
  return {
    counts: rule.description ?? '',
    number: 'A percentage of the trigrams typed by fingers alone, no thumb or space in them.',
    fingers: fingersOf(rule),
  };
}
