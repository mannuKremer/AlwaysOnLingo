import { Component, computed, inject } from '@angular/core';
import { Look } from '../api/types';
import { LookStore } from './look-store';

interface Tile {
  size: [number, number];
  svg: string;
}

const STROKE = 'fill="none" stroke="black" stroke-width="2" stroke-linecap="round"';

/** Each pattern is a black shape on a transparent tile, used as a mask over the accent color,
 * so it follows the palette in light and dark mode without knowing any color itself. */
const PATTERNS: Record<Exclude<Look['pattern'], 'none'>, Tile> = {
  dots: { size: [22, 22], svg: '<circle cx="11" cy="11" r="2"/>' },
  waves: { size: [48, 24], svg: `<path ${STROKE} d="M0 12 Q12 2 24 12 T48 12"/>` },
  bubbles: {
    size: [72, 72],
    svg: `<g ${STROKE}><circle cx="16" cy="18" r="9"/><circle cx="50" cy="44" r="5"/><circle cx="26" cy="58" r="3"/><circle cx="60" cy="12" r="3"/></g>`,
  },
  stripes: { size: [18, 18], svg: `<path ${STROKE} d="M-2 4 L4 -2 M0 18 L18 0 M14 20 L20 14"/>` },
  triangles: { size: [28, 28], svg: '<path d="M14 7 L20 18 L8 18 Z"/>' },
  grid: {
    size: [26, 26],
    svg: '<path fill="none" stroke="black" stroke-width="1" d="M26 0 H0 V26"/>',
  },
};

function svgUrl(width: number, height: number, body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The look's pattern and emoji, faint, behind the whole page. Draws nothing for the site's own look. */
@Component({
  selector: 'app-look-backdrop',
  host: { class: 'pointer-events-none fixed inset-0 -z-10', 'aria-hidden': 'true' },
  templateUrl: './look-backdrop.html',
})
export class LookBackdrop {
  private readonly store = inject(LookStore);

  protected readonly pattern = computed(() => {
    const name = this.store.look()?.pattern;
    const tile = name && name !== 'none' ? PATTERNS[name] : undefined;
    if (!tile) {
      return null;
    }
    const [width, height] = tile.size;
    const url = svgUrl(width, height, tile.svg);
    return {
      'mask-image': url,
      '-webkit-mask-image': url,
      'mask-size': `${width}px ${height}px`,
      '-webkit-mask-size': `${width}px ${height}px`,
    };
  });

  protected readonly motif = computed(() => {
    const motif = this.store.look()?.motif;
    if (!motif) {
      return null;
    }
    // Two emoji per tile, offset, so the repeat reads as scattered rather than as a grid.
    const text = (x: number, y: number) =>
      `<text x="${x}" y="${y}" font-size="26" text-anchor="middle" dominant-baseline="central">${escapeXml(motif)}</text>`;
    return { 'background-image': svgUrl(140, 140, text(35, 35) + text(105, 105)) };
  });
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
