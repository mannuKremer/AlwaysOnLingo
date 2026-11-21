import type { Look, Palette } from './app/api/types';

const LOOK_KEY = 'look';
const STYLE_ID = 'look';
const HEX = /^#[0-9a-f]{6}$/i;

/** Palette fields and the color tokens they redefine (--color-<token> in styles.css). */
const TOKENS: Record<keyof Palette, string> = {
  paper: 'paper',
  surface: 'surface',
  line: 'line',
  ink: 'ink',
  muted: 'muted',
  accent: 'accent',
  accent_soft: 'accent-soft',
  magenta: 'magenta',
  on_accent: 'on-accent',
  mint: 'mint',
  ember: 'ember',
  edge: 'edge',
};

/** Corner radius tokens Tailwind reads for rounded-xl, -2xl and -3xl; 'soft' keeps the defaults. */
const CORNERS: Record<Look['corners'], Record<string, string>> = {
  sharp: { xl: '0.25rem', '2xl': '0.375rem', '3xl': '0.5rem' },
  soft: {},
  round: { xl: '1rem', '2xl': '1.5rem', '3xl': '2rem' },
};

/** The look the user kept, or null for the site's own. */
export function readLook(): Look | null {
  try {
    const stored = localStorage.getItem(LOOK_KEY);
    return stored ? (JSON.parse(stored) as Look) : null;
  } catch {
    return null;
  }
}

export function storeLook(look: Look | null): void {
  try {
    if (look) {
      localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    } else {
      localStorage.removeItem(LOOK_KEY);
    }
  } catch {
    // The look then lasts only for this visit.
  }
  applyLook(look);
}

/**
 * The CSS that redefines the color and radius tokens. Every value is checked again here, although the
 * service already did: the stored copy lives in the browser and is the only thing written into CSS.
 */
export function lookCss(look: Look): string {
  const colors = (palette: Palette) =>
    (Object.keys(TOKENS) as (keyof Palette)[])
      .filter((name) => HEX.test(palette[name] ?? ''))
      .map((name) => `--color-${TOKENS[name]}: ${palette[name]};`)
      .join(' ');
  const radius = Object.entries(CORNERS[look.corners] ?? {})
    .map(([size, value]) => `--radius-${size}: ${value};`)
    .join(' ');
  // Unlayered and more specific than the defaults in styles.css, so these win in both modes.
  return [
    `html:not(.dark) { ${colors(look.light)} ${radius} }`,
    `html.dark { ${colors(look.dark)} ${radius} }`,
  ].join('\n');
}

/** Writes the look into one <style> element, or removes it. Runs before the app starts (main.ts). */
export function applyLook(look: Look | null = readLook()): void {
  let style = document.getElementById(STYLE_ID);
  if (!look) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.append(style);
  }
  style.textContent = lookCss(look);
}
