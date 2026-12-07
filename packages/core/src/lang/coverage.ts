import type { CompiledLayout } from '../layout/compile.js';
import { blockedThumbs } from '../sim/activators.js';
import { enumerateProducers } from '../sim/producers.js';
import type { LanguageCoverage } from './profiles.js';
import { coverLanguage, declaredLanguages } from './profiles.js';

/**
 * Every single character the layout can type, in either case.
 *
 * This is theoretical, case-insensitive language coverage, built from the modeled-case producer
 * index. It includes plain keys, macros, adaptive branches and typing combos without proving their
 * modifier or layer prerequisites can be met in a particular typing state. Multi-character
 * producers contribute their graphemes; this does not guarantee they can type each in isolation.
 * Effective coverage for the selected corpus and analysis settings is the simulator's
 * unproducible/softDropped report, not this inventory.
 */
export function producibleSymbols(compiled: CompiledLayout): Set<string> {
  return inventory(compiled, false);
}

function inventory(compiled: CompiledLayout, includeBlockedThumbs: boolean): Set<string> {
  const out = new Set<string>();
  const index = enumerateProducers(compiled, 'model', includeBlockedThumbs);
  const add = (symbols: string) => {
    for (const g of symbols.normalize('NFC')) {
      out.add(g);
      out.add(g.toLowerCase());
    }
  };
  for (const [symbol, producers] of index.bySymbol) {
    if (producers.length > 0) add(symbol);
  }
  return out;
}

/**
 * Characters mapped on blocked thumbs with no other producer in the coverage inventory.
 * May enumerate producers a second time, so callers should memoize this layout diagnostic.
 */
export function unreachableThumbSymbols(
  compiled: CompiledLayout,
  producible = producibleSymbols(compiled),
): Set<string> {
  const hasBlockedBinding = compiled.layers.some((l) =>
    blockedThumbs(compiled, l.idx).some((pos) => {
      const kind = l.bindings[pos].kind;
      return kind !== 'trans' && kind !== 'none';
    }),
  );
  if (!hasBlockedBinding) return new Set();
  return new Set([...inventory(compiled, true)].filter((char) => !producible.has(char)));
}

/**
 * What the layout cannot type of a given language.
 *
 * This reflects the producer inventory, not a simulated typing path. A `dead_key` binding counts, with every letter it
 * composes with on the layout; a keycode-only `kp` does not, since producer enumeration knows
 * nothing of host locales. So a layout relying on the host's US-International or ABNT2 dead keys
 * still reports those accents as missing. Use simulation for effective missing characters.
 */
export function layoutLanguageCoverage(
  compiled: CompiledLayout,
  tag: string,
): LanguageCoverage | undefined {
  return coverLanguage(producibleSymbols(compiled), tag);
}

/**
 * Coverage for every language a layout declares (English when it declares none), plus any extra
 * tags asked about.
 */
export function layoutLanguages(
  compiled: CompiledLayout,
  extra: string[] = [],
): LanguageCoverage[] {
  const tags = new Set([...declaredLanguages(compiled.layout.languages), ...extra]);
  const producible = producibleSymbols(compiled);
  const out: LanguageCoverage[] = [];
  for (const tag of tags) {
    const c = coverLanguage(producible, tag);
    if (c) out.push(c);
  }
  return out;
}
