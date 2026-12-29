import { describe, expect, it } from 'vitest';
import { type PageMeta, renderPage } from './page.js';

const BEFORE = '<!doctype html>\n<html lang="en">\n  ';
const AFTER = `
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/app.js"></script>
  </body>
</html>
`;
const SHELL = `${BEFORE}<head>
    <meta charset="UTF-8" />
    <title>Shell title</title>
    <meta name="description" content="Shell description" />
    <link rel="canonical" href="https://shell.test/" />
    <meta property="og:title" content="Shell title" />
    <meta property="og:image" content="https://shell.test/card.jpg" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:image" content="https://shell.test/card.jpg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>${AFTER}`;

/**
 * What `String.prototype.replace` reads in a replacement string: the match, what is before it and
 * after it, a group, a dollar.
 */
const SEQUENCES = "$& $` $' $1 $$";

const meta: PageMeta = {
  title: `Dollar ${SEQUENCES} — LayerBench`,
  description: `Dollar ${SEQUENCES} by O'Neil: a keyboard layout.`,
  url: 'https://site.test/layout/dollar$&/',
  image: 'https://site.test/preview/layout/dollar$&.png',
  imageAlt: `Dollar ${SEQUENCES} base layer on a keyboard.`,
};

const read = (page: string) => new DOMParser().parseFromString(page, 'text/html');
const content = (doc: Document, selector: string) =>
  [...doc.querySelectorAll(selector)].map(
    (e) => e.getAttribute('content') ?? e.getAttribute('href'),
  );

describe('renderPage', () => {
  it('writes a name holding replacement patterns as written', () => {
    const page = renderPage(SHELL, meta);
    const doc = read(page);
    expect(doc.title).toBe(meta.title);
    expect(content(doc, 'meta[name="description"]')).toEqual([meta.description]);
    expect(content(doc, 'meta[property="og:title"]')).toEqual([meta.title]);
    expect(content(doc, 'meta[property="og:description"]')).toEqual([meta.description]);
    expect(content(doc, 'meta[property="og:image:alt"]')).toEqual([meta.imageAlt]);
    expect(content(doc, 'meta[name="twitter:title"]')).toEqual([meta.title]);
    expect(content(doc, 'meta[name="twitter:description"]')).toEqual([meta.description]);
    expect(content(doc, 'meta[name="twitter:image:alt"]')).toEqual([meta.imageAlt]);
    // As HTML has it: `esc` turns the `&` and `'` of the sequences into references, and nothing
    // else.
    expect(page).toContain('<title>Dollar $&amp; $` $&#39; $1 $$ — LayerBench</title>');
    expect(page).toContain(
      '<meta property="og:image:alt" content="Dollar $&amp; $` $&#39; $1 $$ base layer on a keyboard." />',
    );
  });

  it('keeps the shell outside its metadata', () => {
    const page = renderPage(SHELL, meta);
    expect(page.startsWith(`${BEFORE}<head>\n    <meta charset="UTF-8" />\n`)).toBe(true);
    expect(page.endsWith(`</head>${AFTER}`)).toBe(true);
    const doc = read(page);
    expect(doc.querySelectorAll('meta[charset="UTF-8"]')).toHaveLength(1);
    expect(content(doc, 'meta[name="viewport"]')).toEqual([
      'width=device-width, initial-scale=1.0',
    ]);
    expect(doc.querySelectorAll('#root')).toHaveLength(1);
    expect(doc.querySelector('script[type="module"]')?.getAttribute('src')).toBe('/assets/app.js');
  });

  it('replaces the shell’s own title, description, canonical link and card tags', () => {
    const page = renderPage(SHELL, meta);
    expect(page).not.toContain('Shell');
    expect(page).not.toContain('shell.test');
    const doc = read(page);
    expect(doc.querySelectorAll('title')).toHaveLength(1);
    expect(content(doc, 'link[rel="canonical"]')).toEqual([meta.url]);
    expect(content(doc, 'meta[property="og:url"]')).toEqual([meta.url]);
    expect(content(doc, 'meta[property="og:image"]')).toEqual([meta.image]);
    expect(content(doc, 'meta[name="twitter:image"]')).toEqual([meta.image]);
    expect(content(doc, 'meta[name="twitter:card"]')).toEqual(['summary_large_image']);
  });

  it('refuses a shell with no head', () => {
    expect(() => renderPage('<!doctype html><body></body>', meta)).toThrow(
      'The app shell has no head',
    );
  });
});
