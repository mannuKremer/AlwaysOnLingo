import { Look } from './app/api/types';
import { applyLook, lookCss, readLook, storeLook } from './look';

const palette = {
  paper: '#fbf3e4',
  surface: '#ffffff',
  line: '#e6dcc5',
  ink: '#3b2614',
  muted: '#7a5c3e',
  accent: '#8c4a12',
  accent_soft: '#fbf1d9',
  magenta: '#9a3a04',
  on_accent: '#ffffff',
  mint: '#1f8364',
  ember: '#c55017',
  edge: '#a8876a',
};

export const falafel: Look = {
  name: 'Falafel stand',
  light: palette,
  dark: { ...palette, paper: '#1e140b', ink: '#f6e7cf', on_accent: '#000000' },
  pattern: 'bubbles',
  motif: '🧆',
  corners: 'round',
};

describe('look', () => {
  beforeEach(() => {
    localStorage.clear();
    applyLook(null);
  });

  it('writes the color and radius tokens for both modes', () => {
    const css = lookCss(falafel);
    expect(css).toContain('html:not(.dark) { --color-paper: #fbf3e4;');
    expect(css).toContain('--color-accent-soft: #fbf1d9;');
    expect(css).toContain('--color-on-accent: #ffffff;');
    expect(css).toContain('html.dark { --color-paper: #1e140b;');
    expect(css).toContain('--radius-3xl: 2rem;');
  });

  it('never writes a value that is not a hex color', () => {
    const tampered = { ...falafel, light: { ...palette, ink: 'red; } body { display: none' } };
    const css = lookCss(tampered);
    expect(css).not.toContain('display');
    expect(css.split('\n')[0]).not.toContain('--color-ink');
  });

  it('keeps soft corners as the defaults', () => {
    expect(lookCss({ ...falafel, corners: 'soft' })).not.toContain('--radius');
  });

  it('stores, reads and clears the look, and applies it to the page', () => {
    storeLook(falafel);
    expect(readLook()).toEqual(falafel);
    expect(document.getElementById('look')?.textContent).toContain('#fbf3e4');

    storeLook(null);
    expect(readLook()).toBeNull();
    expect(document.getElementById('look')).toBeNull();
  });

  it('reads a broken stored value as no look', () => {
    localStorage.setItem('look', '{not json');
    expect(readLook()).toBeNull();
  });
});
