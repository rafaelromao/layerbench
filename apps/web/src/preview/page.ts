import { esc } from './card.js';

export interface PageMeta {
  title: string;
  description: string;
  /** The page's own absolute URL, with its trailing slash: what makes each ordered view distinct. */
  url: string;
  image: string;
  imageAlt: string;
}

const HEAD_TAG =
  /<title>[\s\S]*?<\/title>|<link\b[^>]*\brel="canonical"[^>]*>|<meta\b[^>]*?(?:\bname="(?:description|twitter:[^"]*)"|\bproperty="og:[^"]*")[^>]*>/g;

/**
 * The built app's entry document with its metadata replaced by this page's: the same scripts and
 * styles, so the browser starts the app, and specific title, description, Open Graph and card tags
 * in the HTML itself, for crawlers that never run JavaScript.
 */
export function renderPage(shell: string, meta: PageMeta): string {
  if (!shell.includes('</head>')) throw new Error('The app shell has no head');
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${esc(meta.url)}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${esc(meta.url)}" />`,
    `<meta property="og:image" content="${esc(meta.image)}" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(meta.imageAlt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(meta.title)}" />`,
    `<meta name="twitter:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:image" content="${esc(meta.image)}" />`,
    `<meta name="twitter:image:alt" content="${esc(meta.imageAlt)}" />`,
  ].join('\n    ');
  // A replacer, so a `$` in a name is the name's, not a pattern.
  return shell.replace(HEAD_TAG, '').replace('</head>', () => `    ${tags}\n  </head>`);
}
