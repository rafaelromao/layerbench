import { describe, expect, it } from 'vitest';
import { DEFAULT_SOFT, normalizeText } from '../corpus/normalize.js';
import { compileLayout } from '../layout/compile.js';
import type { Layout } from '../layout/types.js';
import { bundledLayout, classicLayout } from '../layouts/index.js';
import { simulate } from '../sim/resolver.js';
import {
  layoutLanguageCoverage,
  layoutLanguages,
  producibleSymbols,
  unreachableThumbSymbols,
} from './coverage.js';
import {
  declaredLanguages,
  languageGaps,
  languageKeep,
  languageProfile,
  languageSoft,
  languagesToJudge,
  lettersMissing,
} from './profiles.js';

/**
 * Qwerty as written, its letters alone: built here, so a change proposed to the Library's, which
 * makes it a document, moves nothing in this file.
 */
const plainQwerty = () =>
  compileLayout(
    classicLayout({
      id: 'qwerty',
      name: 'Qwerty',
      rows: 'q w e r t y u i o p\na s d f g h j k l ;\nz x c v b n m , . /',
    }),
  );

describe('language profiles', () => {
  it('reads a layout that declares no language as one for English', () => {
    expect(declaredLanguages(undefined)).toEqual(['en']);
    expect(declaredLanguages([])).toEqual(['en']);
    expect(declaredLanguages([''])).toEqual(['en']);
    expect(declaredLanguages(['pt', 'en'])).toEqual(['pt', 'en']);
    // On its card as well: a layout saved without languages shows English, and what it lacks.
    const qwerty = bundledLayout('qwerty') as Layout;
    const unset = compileLayout({ ...qwerty, languages: undefined });
    expect(layoutLanguages(unset).map((c) => c.tag)).toEqual(['en']);
  });

  it('matches an exact tag, then falls back to the base language', () => {
    expect(languageProfile('pt')?.name).toBe('Português');
    expect(languageProfile('pt-BR')?.tag).toBe('pt');
    expect(languageProfile('pt-PT')?.tag).toBe('pt');
    expect(languageProfile('es')?.required).toContain('ñ');
    expect(languageProfile('klingon')).toBeUndefined();
    expect(languageProfile(undefined)).toBeUndefined();
  });

  it("holds a layout to the text's languages, then to its own, each once", () => {
    expect(languagesToJudge('en', ['pt', 'en'])).toEqual(['en', 'pt']);
    expect(languagesToJudge('pt+en', ['es'])).toEqual(['pt', 'en', 'es']);
    expect(languagesToJudge(undefined, ['fr'])).toEqual(['fr']);
    expect(languagesToJudge('pt', ['pt-BR'])).toEqual(['pt']);
  });

  it('needs a to z of a text, and none of the letters its language has past them', () => {
    const plain = producibleSymbols(plainQwerty());
    expect(lettersMissing('en', plain, ['ü', '—', 'ı'])).toEqual([]);
    expect(lettersMissing('pt', plain, ['ã', 'ç'])).toEqual([]);
    expect(lettersMissing('en+de', plain, ['ä', 'ß'])).toEqual([]);
    // Lost by an edit, before the text is typed again.
    const less = new Set([...plain].filter((c) => c !== 'f'));
    expect(lettersMissing('en', less, [])).toEqual(['f']);
    expect(lettersMissing('pt', less, [])).toEqual(['f']);
  });

  it('has a letter it types only in some places, and one whose capital it does not type', () => {
    // A layout with no Shift leaves the capitals out of a text that has them, and types the letters.
    const plain = plainQwerty();
    const text = normalizeText('The Fox', { caseMode: 'model' });
    const { coverage } = simulate(plain, text, { caseMode: 'model', crossWord: 'reset' });
    const untyped = [...coverage.unproducible.keys()];
    expect(untyped).toEqual(expect.arrayContaining(['T', 'F']));
    expect(lettersMissing('en', producibleSymbols(plain), untyped)).toEqual([]);
    // One whose only `q` is in `qu` leaves out the word that has it alone.
    expect(lettersMissing('en', producibleSymbols(plain), ['q'])).toEqual([]);
  });

  it('goes by what was left out of a text of no known language, a to z alone', () => {
    const none = new Set<string>();
    expect(lettersMissing(undefined, none, [])).toEqual([]);
    expect(lettersMissing('code', none, ['q', 'ñ', '{'])).toEqual(['q']);
  });

  it('contributes each component language of a mixed corpus', () => {
    expect(languageKeep('es')).toEqual(['¿', '¡']);
    expect(languageKeep('en+es').sort()).toEqual(['¡', '¿']);
    expect(languageKeep('en')).toEqual([]);
  });

  /**
   * Keeping a mark in the stream without softening it would be worse than dropping it: an
   * unproducible symbol ends the word it is in, so every Spanish question would fragment the
   * n-grams *and* report `¿` beside the letters the layout genuinely cannot write.
   */
  it("treats a language's own punctuation the way it treats ? and !", () => {
    const es = normalizeText('¿Cómo estás? ¡Bien!', {
      caseMode: 'fold',
      keepAlso: languageKeep('es'),
    });
    expect(es).toBe('¿cómo estás? ¡bien!');

    const compiled = plainQwerty();
    const hard = simulate(compiled, es, { caseMode: 'fold', crossWord: 'reset' });
    expect([...hard.coverage.unproducible.keys()]).toEqual(expect.arrayContaining(['¿', '¡']));

    const soft = simulate(compiled, es, {
      caseMode: 'fold',
      crossWord: 'reset',
      softSymbols: [...DEFAULT_SOFT, ...languageSoft('es')],
    });
    // Still unwritten, but reported as punctuation this board lacks rather than a missing letter —
    // joining `?` and `!` when this layout has no reachable way to type them.
    expect([...soft.coverage.unproducible.keys()]).toEqual(['ó', 'á']);
    expect([...soft.coverage.softDropped.keys()].sort()).toEqual(['!', '?', '¡', '¿']);
  });
});

describe('layout coverage', () => {
  const magic = compileLayout(bundledLayout('magic-romak')!);
  const qwerty = plainQwerty();

  it('finds every accent Magic Romak can type', () => {
    const p = producibleSymbols(magic);
    for (const c of ['á', 'ã', 'ç', 'é', 'í', 'ó', 'õ', 'ú', 'â', 'ê', 'ô', 'à']) {
      expect(p.has(c), c).toBe(true);
    }
  });

  it('reports Portuguese as fully covered by Magic Romak and not by Qwerty without accents', () => {
    expect(layoutLanguageCoverage(magic, 'pt')?.missingRequired).toEqual([]);
    expect(layoutLanguageCoverage(qwerty, 'pt')?.missingRequired.length).toBeGreaterThan(0);
  });

  it('writes every language but what its keymap has no key for', () => {
    // Alpha 2 carries the Portuguese set, and the dead keys on its combos make the other accents. Its
    // keymap has no `œ`, `ß`, French quotes, `¿` or `¡`.
    const missing = (tag: string) => {
      const c = layoutLanguageCoverage(magic, tag);
      return [tag, c?.missingRequired, c?.missingPunctuation];
    };
    for (const tag of ['en', 'pt', 'it']) expect(missing(tag)).toEqual([tag, [], []]);
    expect(missing('es')).toEqual(['es', [], ['¿', '¡']]);
    expect(missing('fr')).toEqual(['fr', ['œ'], ['«', '»']]);
    expect(missing('de')).toEqual(['de', ['ß'], []]);
  });

  it('names the characters a language still needs on a layout without them', () => {
    expect(layoutLanguageCoverage(qwerty, 'es')?.missingRequired).toEqual([
      'ñ',
      'á',
      'é',
      'í',
      'ó',
      'ú',
      'ü',
    ]);
  });

  it('has nothing to say about a language it does not know', () => {
    expect(layoutLanguageCoverage(magic, 'klingon')).toBeUndefined();
  });
});

describe('languages a layout cannot write', () => {
  const plain = new Set('abcdefghijklmnopqrstuvwxyz');
  const gaps = (text: string | undefined, own?: string[], types = plain) => {
    const { fromText, languages } = languageGaps(types, text, own);
    return { fromText, tags: languages.map((c) => c.tag) };
  };

  it('is each of the text’s, before any the layout says it is for', () => {
    expect(gaps('pt+es', ['de'])).toEqual({ fromText: true, tags: ['pt', 'es'] });
    expect(gaps('en+pt')).toEqual({ fromText: true, tags: ['pt'] });
  });

  it('is else the first that fails of its own', () => {
    expect(gaps('en', ['en', 'es', 'de'])).toEqual({ fromText: false, tags: ['es'] });
    expect(gaps(undefined, ['de'])).toEqual({ fromText: false, tags: ['de'] });
  });

  it('is none where it writes them all, or no language of either is known', () => {
    expect(gaps('en', ['en'])).toEqual({ fromText: false, tags: [] });
    expect(gaps('code', ['xx'])).toEqual({ fromText: false, tags: [] });
    expect(gaps('de', [], new Set([...plain, ...'äöüß'])).tags).toEqual([]);
  });
});

describe('text classes', () => {
  const raw = 'Ligue 2 vezes: "olá!" — custa $5 (50%).';

  it('drops digits and symbols by default', () => {
    expect(normalizeText(raw, { caseMode: 'fold' })).toBe('ligue vezes olá! - custa .');
  });

  it('keeps digits on request', () => {
    expect(normalizeText(raw, { caseMode: 'fold', textClass: 'letters+digits' })).toBe(
      'ligue 2 vezes olá! - custa 5 50.',
    );
  });

  it('keeps the symbol layer punctuation, and folds curly quotes onto the straight one', () => {
    expect(normalizeText(raw, { caseMode: 'fold', textClass: 'letters+digits+symbols' })).toBe(
      'ligue 2 vezes: "olá!" - custa $5 (50%).',
    );
  });

  it("keeps a language's own punctuation when asked", () => {
    const es = '¿Cómo estás? ¡Bien!';
    expect(normalizeText(es, { caseMode: 'fold' })).toBe('cómo estás? bien!');
    expect(normalizeText(es, { caseMode: 'fold', keepAlso: ['¿', '¡'] })).toBe(
      '¿cómo estás? ¡bien!',
    );
  });
});

describe('blocked thumb mapping diagnostics', () => {
  it('distinguishes Polyglot-style held accents from missing and reachable characters', () => {
    for (const symbol of ['ß', 'ç']) {
      for (const kind of ['mo', 'sl', 'tog'] as const) {
        const layout: Layout = {
          format: 'layerbench/layout@1',
          name: 'Accent thumbs',
          hostLocale: 'symbols',
          geometry: { preset: '3x6+3' },
          keys: { space: 'L1' },
          layers: [
            {
              id: 'base',
              bindings: { L0: { kind, layer: 'accent' }, L1: { kind: 'kp', symbol: ' ' } },
            },
            {
              id: 'accent',
              bindings: {
                L1: { kind: 'kp', symbol },
                R1: { kind: 'kp', symbol: 'é' },
              },
            },
          ],
        };
        const compiled = compileLayout(layout);
        const missing = unreachableThumbSymbols(compiled);
        expect(missing.has(symbol)).toBe(kind === 'mo');
        expect(missing.has('é')).toBe(false);
        expect(missing.has('ψ')).toBe(false);
        const report = simulate(compiled, symbol, { caseMode: 'fold', crossWord: 'reset' });
        expect(report.coverage.unproducible.has(symbol)).toBe(kind === 'mo');

        const alternative = compileLayout({
          ...layout,
          layers: [
            layout.layers[0],
            {
              ...layout.layers[1],
              bindings: { ...layout.layers[1].bindings, R1: { kind: 'kp', symbol } },
            },
          ],
        });
        expect(unreachableThumbSymbols(alternative).has(symbol)).toBe(false);
      }
    }
  });
});
