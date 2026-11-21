import { applyLook, lookCss, readLook, storeLook } from './look';
import { falafel, palette } from './testing/looks';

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
