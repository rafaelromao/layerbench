import { compileLayout, type Layout, legend } from '@layerbench/core';

/** Bumped when the drawing of a card changes, so every image is made again. */
export const TEMPLATE_VERSION = 'cards-2';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const MONO = "'DejaVu Sans Mono', monospace";
const FONT = "'DejaVu Sans', 'Liberation Sans', Arial, sans-serif";

export function esc(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** At most `max` characters, counted as code points, with an ellipsis. */
export function clip(text: string, max: number): string {
  const chars = [...text.trim()];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

const n = (v: number) => v.toFixed(1);

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The base layer of a layout as keys on a board, fitted to `box`: its first layer's tap and hold legends,
 * and nothing that depends on analysis settings. Deterministic: the same layout gives the same
 * markup.
 */
export function illustration(layout: Layout, box: Box): string {
  const compiled = compileLayout(layout);
  const keys = compiled.positions.flatMap((p) => (p.key ? [{ ...p, key: p.key }] : []));
  if (keys.length === 0) return '';
  const half = (p: { key: { w: number; h: number } }) => ({ w: p.key.w / 2, h: p.key.h / 2 });
  const minX = Math.min(...keys.map((p) => p.x - half(p).w));
  const maxX = Math.max(...keys.map((p) => p.x + half(p).w));
  const minY = Math.min(...keys.map((p) => p.y - half(p).h));
  const maxY = Math.max(...keys.map((p) => p.y + half(p).h));
  const scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
  const offX = box.x + (box.w - (maxX - minX) * scale) / 2;
  const offY = box.y + (box.h - (maxY - minY) * scale) / 2;
  const base = compiled.layers[0];
  const parts: string[] = [];
  for (const p of keys) {
    const w = p.key.w * scale - 3;
    const h = p.key.h * scale - 3;
    const cx = offX + (p.x - minX) * scale;
    const cy = offY + (p.y - minY) * scale;
    const binding = base?.bindings[p.idx];
    const label = binding && legend(compiled, binding);
    const tap = clip(label?.tap || '', 4);
    const hold = clip(label?.hold || '', 5);
    const unit = Math.min(w, h);
    const size = Math.min(unit * 0.46, (w * 1.28) / Math.max(1, [...tap].length));
    const rot = p.key.rotation ? ` transform="rotate(${n(p.key.rotation)} ${n(cx)} ${n(cy)})"` : '';
    const plain = tap.length === 1 && tap !== '␣' ? '#343963' : '#222831';
    const fill = label?.layerIn === 'tap' ? '#6366f1' : plain;
    const holdSize = unit * (tap ? 0.21 : Math.min(0.52, 1.25 / Math.max(1, [...hold].length)));
    parts.push(
      `<g${rot}><rect x="${n(cx - w / 2)}" y="${n(cy - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(unit * 0.15)}" fill="${fill}" stroke="#687385" stroke-width="1.4"/>` +
        (tap
          ? `<text x="${n(cx)}" y="${n(cy + size * 0.32 - (hold ? unit * 0.1 : 0))}" font-size="${n(size)}" text-anchor="middle" fill="#f5f6ff" font-weight="bold" font-family="${MONO}">${esc(tap)}</text>`
          : '') +
        (hold
          ? `<text x="${n(cx)}" y="${n(cy + unit * (tap ? 0.37 : 0.15))}" font-size="${n(holdSize)}" text-anchor="middle" fill="${tap ? '#c3c7ee' : '#f5f6ff'}" font-family="${MONO}">${esc(hold)}</text>`
          : '') +
        '</g>',
    );
  }
  return parts.join('');
}

function frame(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" font-family="${FONT}">
    <rect width="1200" height="630" fill="#363c44"/>
    <path d="M0 104H1200" stroke="#20252c" stroke-width="2"/>
    <rect x="48" y="22" width="60" height="59" rx="13" fill="#3d3f9e"/>
    <rect x="48" y="22" width="60" height="51" rx="13" fill="#6366f1"/>
    <text x="78" y="57" text-anchor="middle" font-family="${MONO}" font-weight="bold" font-size="26" fill="#fff">LB</text>
    <text x="126" y="67" font-weight="bold" font-size="46" letter-spacing="-2" fill="#a5a7ff">Layer<tspan fill="#f4f7ff">Bench</tspan></text>
    <text x="1152" y="60" text-anchor="end" font-size="24" fill="#d6dce4">Keyboard layout analyzer for complex keymaps</text>
    ${body}</svg>`;
}

export const byline = (layout: Layout) => (layout.author ? `by ${clip(layout.author, 40)}` : '');

function panel(layout: Layout, art: string, x: number, width: number): string {
  const pair = width < 600;
  const name = clip(layout.name, pair ? 24 : 38);
  const author = clip(byline(layout), pair ? 32 : 42);
  const size = Math.min(pair ? 34 : 38, (pair ? 496 : 434) / ([...name].length * 0.81));
  const creditSize = Math.min(
    pair ? 21 : 24,
    (pair ? 496 : 434) / Math.max(1, [...author].length * 0.74),
  );
  const layer = clip(layout.layers[0]?.name || 'Base', pair ? 16 : 10);
  return `<rect x="${x}" y="128" width="${width}" height="474" rx="28" fill="none" stroke="#737d88" stroke-width="2"/>
    <text x="${x + 28}" y="${pair ? 188 : 570}" font-size="${n(size)}" font-weight="bold" fill="#f4f7ff">${esc(name)}</text>
    <text x="${pair ? x + 28 : x + width - 28}" y="${pair ? 224 : 569}" text-anchor="${pair ? 'start' : 'end'}" font-size="${n(creditSize)}" fill="#c1cad5">${esc(author)}</text>
    <text x="${x + width / 2}" y="${pair ? 536 : 554}" text-anchor="middle" font-size="24" fill="#eef1f9">${esc(layer)}</text>
    <text x="${x + width / 2}" y="${pair ? 567 : 583}" text-anchor="middle" font-size="19" fill="#c1cad5">1 / ${layout.layers.length}</text>
    ${art}`;
}

export function layoutCard(layout: Layout, art: string): string {
  return frame(panel(layout, art, 32, 1136));
}

export function compareCard(a: Layout, artA: string, b: Layout, artB: string): string {
  return frame(
    panel(a, artA, 24, 560) +
      panel(b, artB, 616, 560) +
      '<circle cx="600" cy="365" r="31" fill="#363c44" stroke="#737d88" stroke-width="2"/>' +
      '<text x="600" y="373" text-anchor="middle" font-size="24" font-weight="bold" fill="#c3c5ff">vs</text>',
  );
}

export const LAYOUT_ART: Box = { x: 58, y: 150, w: 1084, h: 374 };
export const COMPARE_ART_A: Box = { x: 48, y: 246, w: 506, h: 234 };
export const COMPARE_ART_B: Box = { ...COMPARE_ART_A, x: 646 };
