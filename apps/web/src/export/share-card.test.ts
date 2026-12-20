import { afterEach, describe, expect, it, vi } from 'vitest';
import { textWidth } from '../components/fit-label.js';
import { shortLabel } from '../components/format.js';
import { SUMMARY_IDS } from '../components/Metrics.js';
import { creditOf } from './credits.js';
import {
  CARD_WIDTH,
  type CardBoard,
  type CardLayer,
  canCopyImage,
  cardWidth,
  composeCard,
  copyImage,
  ellipsize,
  inlineBoard,
  MAX_PIXELS,
  type Palette,
  pngScale,
  renderPng,
  svgDataUrl,
  wrapLines,
} from './share-card.js';
import type { SummaryCell } from './summary.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A computed style that has only these properties. */
const css = (values: Record<string, string>) =>
  ({ getPropertyValue: (p: string) => values[p] ?? '' }) as CSSStyleDeclaration;

/** A small board, as `Keyboard` draws one: a key with a cap, a tooltip and a legend. */
function board(viewBox = '0 0 800 300'): SVGSVGElement {
  const host = document.createElement('div');
  host.innerHTML = `
    <svg id="kb" class="lb-keyboard w-full" viewBox="${viewBox}" role="group" aria-label="Keyboard layout"
         style="--lb-board-units: 12">
      <g class="lb-key" data-key="a" role="button" tabindex="0" aria-label="Key a"
         transform="translate(10 20) rotate(0)">
        <rect class="lb-key-cap" x="-30" y="-30" width="60" height="60" rx="9"
              style="fill: color-mix(in oklab, var(--lb-key-bg) 50%, var(--lb-heat) 50%)" />
        <title>a tooltip</title>
        <text class="lb-key-tap" x="0" y="1" text-anchor="middle" font-size="22">a</text>
      </g>
    </svg>`;
  return host.querySelector('svg') as SVGSVGElement;
}

const palette: Palette = {
  background: 'rgb(1, 1, 1)',
  border: 'rgb(2, 2, 2)',
  text: 'rgb(250, 250, 250)',
  warning: 'rgb(200, 100, 0)',
  good: 'rgb(0, 160, 0)',
  ok: 'rgb(220, 150, 0)',
  bad: 'rgb(200, 0, 0)',
  heat: ['rgb(10, 10, 10)', 'rgb(40, 40, 60)', 'rgb(70, 70, 120)', 'rgb(100, 100, 180)', 'blue'],
};

/** A layer as the card draws it: a board with its name and share of the typing. */
function cardLayer(over: Partial<CardLayer> = {}): CardLayer {
  return { svg: board(), name: 'Alpha 1', share: '91.2% of presses', ...over };
}

function cardBoard(over: Partial<CardBoard> = {}): CardBoard {
  return {
    tag: null,
    credit: creditOf({ name: 'Romak', author: 'Ana' }, { unsaved: false, editor: '' }),
    layers: [cardLayer()],
    omitted: 0,
    summary: [],
    ...over,
  };
}

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

describe('inlineBoard', () => {
  it('writes each element’s computed paint onto it', () => {
    const source = board();
    const copy = inlineBoard(source, (el) =>
      el.tagName === 'rect'
        ? css({ fill: 'rgb(9, 8, 7)', 'stroke-width': '1.5px' })
        : el.tagName === 'text'
          ? css({ fill: 'white', 'font-family': 'monospace', 'font-size': '22px' })
          : css({}),
    );
    const rect = copy.querySelector('rect');
    expect(rect?.getAttribute('style')).toBe('fill:rgb(9, 8, 7);stroke-width:1.5px');
    expect(copy.querySelector('text')?.getAttribute('style')).toBe(
      'fill:white;font-family:monospace;font-size:22px',
    );
  });

  it('leaves the page’s own board as it was', () => {
    const source = board();
    const before = source.outerHTML;
    inlineBoard(source, () => css({ fill: 'red' }));
    expect(source.outerHTML).toBe(before);
  });

  it('keeps the geometry and drops what only the page uses', () => {
    const copy = inlineBoard(board(), () => css({ fill: 'red' }));
    expect(copy.getAttribute('viewBox')).toBe('0 0 800 300');
    expect(copy.querySelector('g')?.getAttribute('transform')).toBe('translate(10 20) rotate(0)');
    expect(copy.querySelector('rect')?.getAttribute('width')).toBe('60');
    expect(copy.querySelector('text')?.getAttribute('text-anchor')).toBe('middle');
    for (const el of [copy, ...copy.querySelectorAll('*')]) {
      for (const name of el.getAttributeNames()) {
        expect(name).not.toMatch(/^(class|id|role|tabindex|focusable|aria-.*|data-.*)$/);
      }
    }
  });

  it('drops tooltips, which an image has no use for', () => {
    expect(inlineBoard(board(), () => css({})).querySelector('title')).toBeNull();
  });

  it('puts no style on an element whose computed style has no paint', () => {
    const copy = inlineBoard(board(), () => css({}));
    expect(copy.querySelector('g')?.hasAttribute('style')).toBe(false);
  });
});

describe('ellipsize and wrapLines', () => {
  it('leaves what fits', () => {
    expect(ellipsize('Romak', 500, 20)).toBe('Romak');
  });

  it('cuts what does not, with an ellipsis, to the width', () => {
    const cut = ellipsize('A very long layout name indeed', 150, 20);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThan('A very long layout name indeed'.length);
  });

  it('wraps on words', () => {
    const lines = wrapLines('one two three four five six', 130, 20, 5);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('one two three four five six');
  });

  it('keeps to the lines allowed, the last ending in an ellipsis', () => {
    const lines = wrapLines('word '.repeat(80), 300, 20, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith('…')).toBe(true);
  });
});

describe('composeCard', () => {
  it('makes a well-formed SVG the width of the card, as tall as what it holds', () => {
    const card = composeCard({
      boards: [cardBoard()],
      heat: 'Usage',
      heatNote: null,
      settings: 'English · Default rules',
      palette,
    });
    expect(card.width).toBe(CARD_WIDTH);
    expect(card.height).toBeGreaterThan(400);
    const doc = parse(card.svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    const root = doc.documentElement;
    expect(root.getAttribute('width')).toBe(String(CARD_WIDTH));
    expect(root.getAttribute('height')).toBe(String(card.height));
    expect(root.getAttribute('viewBox')).toBe(`0 0 ${CARD_WIDTH} ${card.height}`);
  });

  it('says the layout, its author, the layer and its share, the heat, the settings and whose tool it is', () => {
    const { svg } = composeCard({
      boards: [
        cardBoard({
          credit: creditOf(
            { name: 'Romak', author: 'Ana', link: 'https://example.com/r' },
            { unsaved: false, editor: '' },
          ),
        }),
      ],
      heat: 'Usage',
      heatNote: null,
      settings: 'English · Default rules',
      palette,
    });
    const text = parse(svg).documentElement.textContent ?? '';
    for (const part of [
      'Romak',
      'by Ana · example.com/r',
      'Alpha 1 · 91.2% of presses',
      'Usage',
      'none',
      'busiest key',
      'English · Default rules',
      'Made with LayerBench',
    ]) {
      expect(text).toContain(part);
    }
    // No link was chosen: no address, not even the homepage.
    expect(text).not.toContain('layerbench.github.io');
  });

  it('names who made the edits of a version nobody has saved, and marks it unsaved', () => {
    const edited = creditOf({ name: 'Romak', author: 'Ana' }, { unsaved: true, editor: '@bia' });
    const { svg } = composeCard({
      boards: [cardBoard({ credit: edited })],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const text = parse(svg).documentElement.textContent ?? '';
    expect(text).toContain('Unsaved edits by @bia');
    expect(text).toContain('unsaved');
    // The author is still credited, beside the editor: the edits are not theirs.
    expect(text).toContain('by Ana');
  });

  it('says nothing of edits, and has no pill, for a version that is saved', () => {
    const { svg } = composeCard({
      boards: [cardBoard()],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const text = parse(svg).documentElement.textContent ?? '';
    expect(text).not.toMatch(/edits|unsaved/i);
    expect(svg).not.toContain(palette.warning);
  });

  it('puts the board in the card at its width, as tall as its own proportions', () => {
    const { svg } = composeCard({
      boards: [cardBoard({ layers: [cardLayer({ svg: board('0 0 600 200') })] })],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const nested = [...parse(svg).documentElement.getElementsByTagName('svg')].find((s) =>
      s.hasAttribute('viewBox'),
    ) as Element;
    expect(nested.getAttribute('x')).toBe('48');
    expect(nested.getAttribute('width')).toBe(String(CARD_WIDTH - 96));
    expect(Number(nested.getAttribute('height'))).toBeCloseTo((CARD_WIDTH - 96) / 3, 1);
  });

  it('draws two layouts one under the other, each with its tag and credit', () => {
    const one = composeCard({
      boards: [cardBoard()],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const two = composeCard({
      boards: [
        cardBoard({ tag: 'A' }),
        cardBoard({
          tag: 'B',
          credit: creditOf({ name: 'QWERTY' }, { unsaved: true, editor: '' }),
        }),
      ],
      heat: 'Usage',
      heatNote: 'one scale for both layouts',
      settings: '',
      palette,
    });
    expect(two.height).toBeGreaterThan(one.height + 300);
    const text = parse(two.svg).documentElement.textContent ?? '';
    expect(text).toContain('A · Romak');
    expect(text).toContain('B · QWERTY');
    expect(text).toContain('Unsaved edits');
    expect(text).toContain('one scale for both layouts');
  });

  it('is well formed whatever the names hold', () => {
    const credit = creditOf(
      { name: 'Q & A <b>"x"</b>', author: "O'Neil & Sons" },
      { unsaved: true, editor: '<@me>' },
    );
    const { svg } = composeCard({
      boards: [cardBoard({ credit })],
      heat: 'Usage',
      heatNote: null,
      settings: 'a < b & c',
      palette,
    });
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    const text = doc.documentElement.textContent ?? '';
    expect(text).toContain('Q & A <b>"x"</b>');
    expect(text).toContain("O'Neil & Sons");
    expect(text).toContain('Unsaved edits by <@me>');
  });

  it('holds a long name, settings and note to the card', () => {
    const { svg } = composeCard({
      boards: [
        cardBoard({
          credit: creditOf(
            { name: 'N'.repeat(300), author: 'A'.repeat(300) },
            { unsaved: true, editor: 'E'.repeat(40) },
          ),
        }),
      ],
      heat: 'H'.repeat(100),
      heatNote: 'note '.repeat(60),
      settings: 'setting · '.repeat(100),
      palette,
    });
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    const text = doc.documentElement.textContent ?? '';
    expect(text).not.toContain('N'.repeat(300));
    expect(text).toContain('…');
  });
});

describe('composeCard with text that is not plain', () => {
  const hostile = (name: string, edits = '') =>
    composeCard({
      boards: [
        cardBoard({
          credit: creditOf({ name, author: name }, { unsaved: edits !== '', editor: edits }),
          layers: [cardLayer({ name })],
        }),
      ],
      heat: name,
      heatNote: name,
      settings: name,
      palette,
    });

  it('draws a name with control characters, which an image document cannot hold', () => {
    const { svg } = hostile('Bad\u0000\u0007name\u0085\u001f');
    expect(parse(svg).getElementsByTagName('parsererror')).toHaveLength(0);
    expect(parse(svg).documentElement.textContent).toContain('Bad name');
  });

  it('draws a name with a lone surrogate, which would make the data address throw', () => {
    const { svg } = hostile('Half \ud83d pair');
    expect(() => svgDataUrl(svg)).not.toThrow();
    expect(parse(svg).getElementsByTagName('parsererror')).toHaveLength(0);
  });

  it('keeps a whole emoji, whose two halves are not lone', () => {
    const { svg } = hostile('Fast \u{1f680} board');
    expect(parse(svg).documentElement.textContent).toContain('\u{1f680}');
  });

  it('takes out the marks that change which way a line reads', () => {
    // A right-to-left override would draw what follows it backwards.
    const { svg } = hostile('Romak\u202e kamoR', '@a\u2066b\u2069');
    const text = parse(svg).documentElement.textContent ?? '';
    expect(text).not.toMatch(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/);
    expect(text).toContain('Romak kamoR');
  });
});

describe('text as long as a link can carry', () => {
  /** What a time budget allows: the work is that of what fits, which is a few milliseconds. */
  const BUDGET_MS = 1500;
  const HUGE = 100_000;

  it('is cut to fit in time that does not grow with its length', () => {
    // The first is small enough for a quadratic cut to fail it, not hang the run; the rest are not.
    for (const text of [
      'a'.repeat(8_000),
      'a'.repeat(1_000_000),
      'é '.repeat(500_000),
      '\u{1f680}'.repeat(300_000),
    ]) {
      const started = performance.now();
      const cut = ellipsize(text, 800, 42);
      expect(performance.now() - started).toBeLessThan(BUDGET_MS);
      expect(cut.endsWith('…')).toBe(true);
      expect(cut.length).toBeLessThan(80);
    }
  });

  it('keeps text that fits whole, and cuts only what does not', () => {
    expect(ellipsize('Romak', 800, 42)).toBe('Romak');
    expect(ellipsize('', 800, 42)).toBe('');
    // No room even for the ellipsis: what is left is the ellipsis.
    expect(ellipsize('Romak', 1, 42)).toBe('…');
  });

  it('does not cut a character in half, or leave a space before the ellipsis', () => {
    const cut = ellipsize('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} '.repeat(5000), 400, 42);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut).not.toMatch(/ …$/);
    expect(cut).not.toMatch(/[\ud800-\udbff]…$/);
  });

  it('makes the whole card in time, whatever field the text is in', () => {
    const long = 'N'.repeat(HUGE);
    const credit = creditOf(
      { name: long, author: long, link: `https://example.com/${'p'.repeat(HUGE)}` },
      { unsaved: true, editor: long },
    );
    const started = performance.now();
    const { svg } = composeCard({
      boards: [cardBoard({ credit, layers: [cardLayer({ name: long, share: long })] })],
      heat: long,
      heatNote: long,
      settings: `${'word '.repeat(HUGE / 5)}`,
      palette,
    });
    expect(performance.now() - started).toBeLessThan(BUDGET_MS);
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    // The card holds a line of each, not the text: it stays a card, not a megabyte.
    expect(svg.length).toBeLessThan(200_000);
    expect(doc.documentElement.textContent).not.toContain('N'.repeat(500));
  });

  it('wraps a settings line of one word as long as a link can carry', () => {
    const started = performance.now();
    const lines = wrapLines('w'.repeat(1_000_000), 1104, 22, 2);
    expect(performance.now() - started).toBeLessThan(BUDGET_MS);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('…')).toBe(true);
  });
});

describe('several layers of a layout', () => {
  const names = ['Alpha 1', 'Alpha 2', 'Numbers'];
  const layers = names.map((name, i) =>
    cardLayer({ name, share: `${90 - 40 * i}.0% of presses`, svg: board() }),
  );
  const compose = (over: Partial<CardBoard> = {}) =>
    composeCard({
      boards: [cardBoard({ layers, ...over })],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
  const one = composeCard({
    boards: [cardBoard()],
    heat: 'Usage',
    heatNote: null,
    settings: '',
    palette,
  });

  it('heads each board with which layer it is, in order, and its share of the typing', () => {
    const text = parse(compose().svg).documentElement.textContent ?? '';
    const at = names.map((n, i) => text.indexOf(`${i + 1} / 3 · ${n}`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const share of ['90.0% of presses', '50.0% of presses', '10.0% of presses']) {
      expect(text).toContain(share);
    }
  });

  it('stacks the boards one under another, each at the width of the card’s content', () => {
    const boards = [...parse(compose().svg).documentElement.getElementsByTagName('svg')].filter(
      (el) => el.hasAttribute('viewBox') && el.hasAttribute('x'),
    );
    expect(boards).toHaveLength(3);
    const ys = boards.map((b) => Number(b.getAttribute('y')));
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(new Set(ys).size).toBe(3);
    for (const b of boards) expect(b.getAttribute('x')).toBe('48');
  });

  it('is as much taller as the boards it adds, and no caption sits under a board', () => {
    const three = compose();
    // Two more boards, each with its heading.
    expect(three.height).toBeGreaterThan(one.height + 2 * 300);
    const text = parse(three.svg).documentElement.textContent ?? '';
    // A caption under a board names its layer and share together: with headings it would repeat them.
    expect(text).not.toContain('Alpha 1 · 90.0% of presses');
  });

  it('puts the Summary once, after the last layer', () => {
    const summary: SummaryCell[] = [
      { id: 'effort', label: 'Effort', value: '6.55', band: 'good', quality: 'good' },
    ];
    const text = parse(compose({ summary }).svg).documentElement.textContent ?? '';
    expect(text.match(/Effort/g)).toHaveLength(1);
    expect(text.indexOf('Effort')).toBeGreaterThan(text.indexOf('3 / 3 · Numbers'));
  });

  it('says how many layers the card could not hold, after the last one', () => {
    const many = parse(compose({ omitted: 8 }).svg).documentElement.textContent ?? '';
    expect(many).toContain('8 more layers not drawn');
    expect(parse(compose({ omitted: 1 }).svg).documentElement.textContent).toContain(
      '1 more layer not drawn',
    );
    expect(parse(compose({ omitted: 0 }).svg).documentElement.textContent).not.toContain(
      'not drawn',
    );
  });

  it('draws one layer as it always did: no heading, its name and share under the board', () => {
    const text = parse(one.svg).documentElement.textContent ?? '';
    expect(text).toContain('Alpha 1 · 91.2% of presses');
    expect(text).not.toContain('1 / 1');
  });

  it('is well formed and cut to a line, whatever the layers are called', () => {
    const long = 'N'.repeat(500);
    const { svg } = compose({
      layers: [
        cardLayer({ name: long, share: long }),
        cardLayer({ name: 'A & <B>', share: '"x"' }),
      ],
    });
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.textContent).not.toContain('N'.repeat(100));
  });
});

describe('two layouts side by side', () => {
  const names = ['Alpha 1', 'Alpha 2', 'Numbers'];
  const layers = (height = 300) =>
    names.map((name, i) =>
      cardLayer({ name, share: `${90 - 40 * i}.0% of presses`, svg: board(`0 0 800 ${height}`) }),
    );
  const credit = (name: string, unsaved = false) =>
    creditOf({ name, author: 'Ana' }, { unsaved, editor: '' });
  const spec = (boards: CardBoard[], over: { sideBySide?: boolean; link?: string } = {}) => ({
    boards,
    heat: 'Usage',
    heatNote: 'one scale for both layouts',
    settings: 'English · letters only',
    palette,
    ...over,
  });
  const two = (a: Partial<CardBoard> = {}, b: Partial<CardBoard> = {}) => [
    cardBoard({ tag: 'A', credit: credit('Romak'), layers: layers(), ...a }),
    cardBoard({ tag: 'B', credit: credit('QWERTY'), layers: layers(), ...b }),
  ];
  const compose = (boards: CardBoard[] = two()) => composeCard(spec(boards, { sideBySide: true }));
  const boardsOf = (svg: string) =>
    [...parse(svg).documentElement.getElementsByTagName('svg')].filter(
      (el) => el.hasAttribute('viewBox') && el.hasAttribute('x'),
    );
  const textOf = (svg: string, content: string) =>
    [...parse(svg).getElementsByTagName('text')].find((t) => t.textContent === content);

  it('is as wide as two columns, each as wide as a layout is alone, and says so', () => {
    expect(cardWidth(1)).toBe(CARD_WIDTH);
    expect(cardWidth(2)).toBe(48 * 2 + 2 * (CARD_WIDTH - 96) + 56);
    const card = compose();
    expect(card.width).toBe(cardWidth(2));
    const root = parse(card.svg).documentElement;
    expect(root.getAttribute('width')).toBe(String(cardWidth(2)));
    expect(root.getAttribute('viewBox')).toBe(`0 0 ${cardWidth(2)} ${card.height}`);
  });

  it('draws each board at the width it has alone, in a column of its layout', () => {
    const boards = boardsOf(compose().svg);
    expect(boards).toHaveLength(6);
    const xs = new Set(boards.map((b) => b.getAttribute('x')));
    expect([...xs].sort()).toEqual(['1208', '48']);
    for (const b of boards) expect(b.getAttribute('width')).toBe(String(CARD_WIDTH - 96));
  });

  it('puts each layout’s name and credit at the head of its own column', () => {
    const { svg } = compose([...two({}, { credit: credit('QWERTY', true) })]);
    expect(textOf(svg, 'A · Romak')?.getAttribute('x')).toBe('48');
    expect(textOf(svg, 'B · QWERTY')?.getAttribute('x')).toBe('1208');
    // The pill of an unsaved version is at the right edge of its own column, not of the card.
    const pill = [...parse(svg).getElementsByTagName('rect')].find(
      (r) => r.getAttribute('rx') === '19',
    );
    const right = Number(pill?.getAttribute('x')) + Number(pill?.getAttribute('width'));
    expect(right).toBe(1208 + CARD_WIDTH - 96);
    expect(parse(svg).documentElement.textContent).toContain('Unsaved edits');
  });

  it('puts the same layer of each layout in a row, one beside the other', () => {
    const boards = boardsOf(compose().svg);
    const left = boards.filter((b) => b.getAttribute('x') === '48').map((b) => b.getAttribute('y'));
    const right = boards
      .filter((b) => b.getAttribute('x') === '1208')
      .map((b) => b.getAttribute('y'));
    expect(left).toHaveLength(3);
    expect(right).toEqual(left);
    expect(new Set(left).size).toBe(3);
  });

  it('heads every board with its place and share, and gives the rows the height of the taller board', () => {
    const tall = compose(two({}, { layers: layers(600) }));
    const text = parse(tall.svg).documentElement.textContent ?? '';
    for (const [i, n] of names.entries()) expect(text).toContain(`${i + 1} / 3 · ${n}`);
    const boards = boardsOf(tall.svg);
    const rows = [0, 1, 2].map((row) => ({
      a: boards.filter((b) => b.getAttribute('x') === '48')[row],
      b: boards.filter((b) => b.getAttribute('x') === '1208')[row],
    }));
    for (const { a, b } of rows) expect(a?.getAttribute('y')).toBe(b?.getAttribute('y'));
    // B's boards are the taller (1104 x 600/800 = 828 against 414): the next row starts below them.
    const step = Number(rows[1]?.a?.getAttribute('y')) - Number(rows[0]?.a?.getAttribute('y'));
    expect(step).toBeCloseTo(42 + (1104 * 600) / 800 + 20, 1);
  });

  it('is a card as tall as one layout’s, not two: that is what side by side is for', () => {
    const stacked = composeCard(spec(two()));
    const side = compose();
    const alone = composeCard(spec([two()[0] as CardBoard]));
    // The two layouts' three layers each, in the height of one layout's three.
    expect(side.height).toBeLessThan(stacked.height - 3 * 300);
    expect(Math.abs(side.height - alone.height)).toBeLessThanOrEqual(60);
  });

  it('leaves the column of a layout with fewer layers empty where it has none, and heads its one', () => {
    const one = cardLayer({ name: 'Base', share: '100.0% of presses' });
    const card = compose(two({}, { layers: [one] }));
    const boards = boardsOf(card.svg);
    expect(boards.filter((b) => b.getAttribute('x') === '48')).toHaveLength(3);
    expect(boards.filter((b) => b.getAttribute('x') === '1208')).toHaveLength(1);
    const text = parse(card.svg).documentElement.textContent ?? '';
    // As headed as its neighbour, not a caption under a board in a card of headings.
    expect(text).toContain('1 / 1 · Base');
    expect(text).not.toContain('Base · 100.0% of presses');
  });

  it('puts each layout’s Summary under its column, once, after the last row', () => {
    const summary: SummaryCell[] = [
      { id: 'effort', label: 'Effort', value: '6.55', band: 'good', quality: 'good' },
    ];
    const card = compose(two({ summary }, { summary }));
    const frames = [...parse(card.svg).getElementsByTagName('rect')].filter(
      (r) => r.getAttribute('rx') === '14',
    );
    expect(frames.map((f) => f.getAttribute('x')).sort()).toEqual(['1208', '48']);
    expect(frames[0]?.getAttribute('y')).toBe(frames[1]?.getAttribute('y'));
    const lastBoard = Math.max(...boardsOf(card.svg).map((b) => Number(b.getAttribute('y'))));
    expect(Number(frames[0]?.getAttribute('y'))).toBeGreaterThan(lastBoard);
    expect(frames[0]?.getAttribute('width')).toBe(String(CARD_WIDTH - 96));
  });

  it('says what each layout left out, in its own column', () => {
    const { svg } = compose(two({ omitted: 4 }, { omitted: 1 }));
    expect(textOf(svg, '4 more layers not drawn')?.getAttribute('x')).toBe('48');
    expect(textOf(svg, '1 more layer not drawn')?.getAttribute('x')).toBe('1208');
  });

  it('keeps the scale, the settings and the credit to LayerBench to the width of the whole card', () => {
    const { svg } = compose();
    expect(textOf(svg, 'Made with LayerBench')?.getAttribute('x')).toBe('48');
    const link = 'https://layerbench.github.io/?share=Ab3dE9';
    const linked = composeCard(spec(two(), { sideBySide: true, link }));
    expect(textOf(linked.svg, link)?.getAttribute('x')).toBe(String(cardWidth(2) - 48));
    const gradient = [...parse(svg).getElementsByTagName('rect')].find(
      (r) => r.getAttribute('fill') === 'url(#lb-heat-scale)',
    );
    expect(
      Number(gradient?.getAttribute('x')) + Number(gradient?.getAttribute('width')),
    ).toBeLessThanOrEqual(cardWidth(2) - 48);
    // The panel is as wide as the card, with its corners rounded.
    const panel = parse(svg).documentElement.getElementsByTagName('rect')[0];
    expect(panel?.getAttribute('width')).toBe(String(cardWidth(2) - 3));
  });

  it('is the card it was without the option, for one layout, which has nothing beside it', () => {
    const alone = [two()[0] as CardBoard];
    const asked = composeCard(spec(alone, { sideBySide: true }));
    const plain = composeCard(spec(alone));
    expect(asked.width).toBe(CARD_WIDTH);
    expect(asked.svg).toBe(plain.svg);
  });

  it('is well formed and cut to its column, whatever the layers and layouts are called', () => {
    const long = 'N'.repeat(500);
    const { svg } = compose(
      two(
        { credit: credit(long), layers: [cardLayer({ name: long, share: long }), cardLayer()] },
        { credit: credit('A & <B>'), layers: [cardLayer({ name: '"x"', share: long })] },
      ),
    );
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.textContent).not.toContain('N'.repeat(100));
  });

  it('is drawn at the size of the screen or more, for two layouts of five layers each', () => {
    const five = Array.from({ length: 5 }, (_, i) => cardLayer({ name: `Layer ${i + 1}` }));
    const card = compose(two({ layers: five }, { layers: five }));
    expect(pngScale(card.width, card.height)).toBeGreaterThanOrEqual(1);
  });
});

describe('the card as a panel', () => {
  const compose = () =>
    composeCard({
      boards: [cardBoard()],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });

  it('has a rounded border in the page’s border colour, round the whole card', () => {
    const { svg, width, height } = compose();
    const panel = [...parse(svg).documentElement.getElementsByTagName('rect')].find(
      (r) => r.getAttribute('rx') === '24',
    ) as Element;
    expect(panel.getAttribute('stroke')).toBe(palette.border);
    expect(Number(panel.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(2);
    expect(panel.getAttribute('fill')).toBe(palette.background);
    // Inside the card's edge, so no half of the border is cut off by it.
    const half = Number(panel.getAttribute('stroke-width')) / 2;
    expect(Number(panel.getAttribute('x'))).toBe(half);
    expect(Number(panel.getAttribute('y'))).toBe(half);
    expect(Number(panel.getAttribute('width'))).toBe(width - 2 * half);
    expect(Number(panel.getAttribute('height'))).toBe(height - 2 * half);
  });

  it('leaves no square background behind it, so the corners are clear', () => {
    const { svg, width, height } = compose();
    const fills = [...parse(svg).documentElement.getElementsByTagName('rect')].filter(
      (r) =>
        Number(r.getAttribute('width')) >= width - 4 &&
        Number(r.getAttribute('height')) >= height - 4,
    );
    // The panel is the one thing as large as the card, and it is round.
    expect(fills).toHaveLength(1);
    expect(fills[0]?.getAttribute('rx')).toBe('24');
  });

  it('keeps everything inside the roundness of its corners', () => {
    // The writing and the board start 48 pixels in, past a 24 pixel corner.
    const { svg } = compose();
    const root = parse(svg).documentElement;
    // The card's own writing, not the board's, whose positions are the keys' own.
    const xs = [...root.getElementsByTagName('text')]
      .filter((t) => (t.closest('svg') as Element | null) === root)
      .map((t) => Number(t.getAttribute('x')));
    expect(xs.length).toBeGreaterThan(5);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(48);
  });
});

describe('the Summary table under a board', () => {
  const cell = (id: string, over: Partial<SummaryCell> = {}): SummaryCell => ({
    id,
    label: id.toUpperCase(),
    value: '1.23%',
    band: 'good',
    quality: 'good',
    ...over,
  });
  /** The real summary captions, including the longest, and representative full values and bands. */
  const full = SUMMARY_IDS.map((id, i) =>
    cell(id, {
      label: shortLabel(id, id),
      value: id === 'effort' ? '1054.23' : '25.42%',
      band: ['very high', 'very low', 'mid high'][i % 3],
    }),
  );
  const compose = (summary: SummaryCell[]) =>
    composeCard({
      boards: [cardBoard({ summary })],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });

  it('draws every number of the Summary, with its caption, value and band', () => {
    const { svg } = compose([
      cell('effort', { label: 'Effort', value: '6.55', band: 'good' }),
      cell('sfb', { label: 'SFB', value: '0.84%', band: 'very good' }),
    ]);
    const text = parse(svg).documentElement.textContent ?? '';
    for (const part of ['Effort', '6.55', 'SFB', '0.84%', 'very good']) {
      expect(text).toContain(part);
    }
  });

  it('puts seventeen metrics in three rows of at most seven, without squeezing the text', () => {
    expect(full).toHaveLength(17);
    const none = compose([]);
    const one = compose(full.slice(0, 7));
    const two = compose(full.slice(0, 14));
    const three = compose(full);
    expect(one.height).toBeGreaterThan(none.height + 80);
    expect(two.height - one.height).toBe(88);
    expect(three.height - two.height).toBe(88);
    // One frame, and one rule between each pair of rows.
    expect(three.svg.match(/rx="14"/g)).toHaveLength(1);
    expect(one.svg).not.toMatch(/<line[^>]*stroke-width="1.5"/);
    expect(three.svg.match(/<line[^>]*stroke-width="1.5"/g)).toHaveLength(2);
  });

  it('keeps the real summary captions, four-digit Effort and long band names intact', () => {
    const { svg } = compose(full);
    const labels = Array.from(parse(svg).querySelectorAll('text'), (node) => node.textContent);
    for (const metric of full) {
      expect(labels, metric.id).toContain(metric.label);
      expect(labels, metric.id).toContain(metric.value);
      expect(labels, metric.id).toContain(metric.band);
    }
  });

  it('draws nothing for a layout with no Summary, as the page draws none', () => {
    const { svg } = compose([]);
    expect(svg).not.toContain('rx="14"');
    expect(svg).not.toContain('<circle');
  });

  it('marks each band by how it rates the number, in the palette’s colours, and in words too', () => {
    const { svg } = compose([
      cell('a', { band: 'excellent', quality: 'good' }),
      cell('b', { band: 'fair', quality: 'ok' }),
      cell('c', { band: 'poor', quality: 'bad' }),
      cell('d', { band: 'plain', quality: 'neutral' }),
    ]);
    for (const colour of [palette.good, palette.ok, palette.bad]) {
      expect(svg).toContain(`fill="${colour}"`);
    }
    const text = parse(svg).documentElement.textContent ?? '';
    for (const word of ['excellent', 'fair', 'poor', 'plain']) expect(text).toContain(word);
    expect(svg.match(/<circle/g)).toHaveLength(4);
  });

  it('draws no dot for a rule that has no band', () => {
    const { svg } = compose([cell('a', { band: '', quality: 'neutral' })]);
    expect(svg).not.toContain('<circle');
  });

  it('writes the values in the board’s monospace', () => {
    const { svg } = compose([cell('a', { value: '9.87' })]);
    expect(svg).toMatch(/font-family="ui-monospace[^"]*"[^>]*>9\.87</);
  });

  it('is well formed and cut to its cells, whatever the rule set calls things', () => {
    const long = 'N'.repeat(500);
    const { svg } = compose([cell('a', { label: long, value: long, band: long })]);
    const doc = parse(svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.textContent).not.toContain('N'.repeat(100));
    const hostile = compose([cell('a', { label: 'A & <B>', band: '"x"' })]);
    expect(parse(hostile.svg).getElementsByTagName('parsererror')).toHaveLength(0);
  });

  it('is under each board when two are compared', () => {
    const { svg } = composeCard({
      boards: [
        cardBoard({ tag: 'A', summary: [cell('effort', { label: 'Effort', value: '1.11' })] }),
        cardBoard({ tag: 'B', summary: [cell('effort', { label: 'Effort', value: '2.22' })] }),
      ],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const text = parse(svg).documentElement.textContent ?? '';
    expect(text.indexOf('1.11')).toBeGreaterThan(text.indexOf('A · '));
    expect(text.indexOf('2.22')).toBeGreaterThan(text.indexOf('B · '));
    expect(text.indexOf('1.11')).toBeLessThan(text.indexOf('B · '));
  });
});

describe('the source of a layout with a long author', () => {
  it('stays on the card: the author is held to a share of the line', () => {
    const credit = creditOf(
      { name: 'Romak', author: 'A'.repeat(300), link: 'https://example.com/romak' },
      { unsaved: false, editor: '' },
    );
    const { svg } = composeCard({
      boards: [cardBoard({ credit })],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      palette,
    });
    const text = parse(svg).documentElement.textContent ?? '';
    expect(text).toContain('example.com/romak');
    expect(text).toContain('…');
  });
});

describe('a card no canvas can hold', () => {
  it('is drawn at twice its size, and smaller where that would pass what a canvas holds', () => {
    expect(pngScale(1200, 1000)).toBe(2);
    // 1200 by 4000 at twice its size is 38 million pixels: drawn smaller, to the limit.
    const scale = pngScale(1200, 4000) as number;
    expect(scale).toBeGreaterThan(1.5);
    expect(scale).toBeLessThan(2);
    expect(1200 * scale * 4000 * scale).toBeLessThanOrEqual(MAX_PIXELS * 1.0001);
  });

  it('still draws a Compare of two tall boards with their Summaries, at the size of the screen or more', () => {
    // Two near-square boards (about 1100 by 1000 each), their credits, tables and the footer.
    expect(pngScale(1200, 2 * (1000 + 52 + 38 + 38 + 200) + 400)).toBeGreaterThanOrEqual(1);
  });

  it('is refused where not even half its size fits, which is a board of no real shape', () => {
    expect(pngScale(1200, 10_000_000)).toBeNull();
    const edge = Math.floor(MAX_PIXELS / (0.5 * 0.5 * 1200));
    expect(pngScale(1200, edge)).not.toBeNull();
    expect(pngScale(1200, edge + 1000)).toBeNull();
  });

  it('is refused before an image is made for it, and says why', async () => {
    // A board one key wide and ten thousand tall: far past what a browser gives a canvas.
    const tall = {
      svg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      width: 1200,
      height: 10_000_000,
    };
    await expect(renderPng(tall)).rejects.toThrow(/too large/);
  });
});

describe('the canvas a PNG is drawn on', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // A GPU canvas can leave a card as large as this one blank, with no error: the PNG is then
  // transparent, which most viewers show black. No test machine has the GPU to show it.
  it('is drawn on the CPU', async () => {
    vi.stubGlobal(
      'Image',
      class {
        onload = () => {};
        set src(_: string) {
          queueMicrotask(() => this.onload());
        }
      },
    );
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob()));

    await renderPng({ svg: '<svg/>', width: 1200, height: 3824 });

    expect(getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
  });
});

describe('the clipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  /** A `ClipboardItem` as a browser makes one: what it was given, by type. */
  class FakeClipboardItem {
    constructor(readonly types: Record<string, Blob>) {}
  }

  function withClipboard(write: (items: FakeClipboardItem[]) => Promise<void>) {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
  }

  it('is offered where the browser has both a clipboard that writes and a clipboard item', () => {
    withClipboard(async () => {});
    expect(canCopyImage()).toBe(true);
  });

  it('is not offered without a clipboard item, or without one that writes', () => {
    withClipboard(async () => {});
    vi.stubGlobal('ClipboardItem', undefined);
    expect(canCopyImage()).toBe(false);
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true });
    expect(canCopyImage()).toBe(false);
  });

  it('puts the PNG on it as image/png, which is what a post or a chat pastes', async () => {
    const written: FakeClipboardItem[][] = [];
    withClipboard(async (items) => {
      written.push(items);
    });
    const png = new Blob(['png'], { type: 'image/png' });
    await copyImage(png);
    expect(written).toHaveLength(1);
    expect(written[0]).toHaveLength(1);
    expect(Object.keys(written[0]?.[0]?.types ?? {})).toEqual(['image/png']);
    expect(written[0]?.[0]?.types['image/png']).toBe(png);
  });

  it('lets the browser’s refusal reach the caller, which says so', async () => {
    withClipboard(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    await expect(copyImage(new Blob(['png'], { type: 'image/png' }))).rejects.toThrow('denied');
  });
});

describe('svgDataUrl', () => {
  it('is a data address a page with `img-src data:` may show', () => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><text>é & </text></svg>');
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(url.slice(url.indexOf(',') + 1))).toContain('é & ');
    expect(SVG_NS).toContain('svg');
  });
});

describe('the link in the footer', () => {
  const textOf = (svg: string, content: string) =>
    [...parse(svg).getElementsByTagName('text')].find((t) => t.textContent === content);
  const make = (link?: string | null) =>
    composeCard({
      boards: [cardBoard()],
      heat: 'Usage',
      heatNote: null,
      settings: '',
      link,
      palette,
    });

  it('prints a short link whole, beside the credit', () => {
    const link = 'https://layerbench.github.io/?share=Ab3dE9';
    const el = textOf(make(link).svg, link);
    expect(el?.getAttribute('x')).toBe(String(CARD_WIDTH - 48));
    expect(el?.getAttribute('font-size')).toBe('24');
  });

  it('puts a long static path on a line of its own, whole and inside the card', () => {
    const link = `https://layerbench.github.io/compare/community-${'a'.repeat(40)}/community-${'b'.repeat(40)}/`;
    const plainCard = make(null);
    const card = make(link);
    const el = textOf(card.svg, link);
    expect(el?.getAttribute('x')).toBe('48');
    expect(Number(el?.getAttribute('font-size'))).toBeLessThanOrEqual(24);
    expect(textWidth(link, Number(el?.getAttribute('font-size')))).toBeLessThanOrEqual(
      CARD_WIDTH - 96,
    );
    expect(card.height).toBeGreaterThan(plainCard.height);
  });

  it('prints no address at all without a link', () => {
    for (const none of [undefined, null, '']) {
      expect(make(none).svg).not.toContain('layerbench.github.io');
    }
  });

  it('keeps the credit and the link inside the card, above its bottom padding', () => {
    const short = 'https://layerbench.github.io/?share=Ab3dE9';
    const long = `https://layerbench.github.io/compare/community-${'a'.repeat(40)}/community-${'b'.repeat(40)}/`;
    for (const link of [null, short, long]) {
      const { svg, height } = make(link);
      const texts = [...parse(svg).getElementsByTagName('text')].filter((t) =>
        [link, 'Made with LayerBench'].includes(t.textContent),
      );
      expect(texts.length).toBe(link ? 2 : 1);
      for (const t of texts) {
        // The baseline, with room for descenders, leaves the card's padding below it.
        expect(Number(t.getAttribute('y')) + 8).toBeLessThanOrEqual(height - 48);
      }
    }
  });
});
