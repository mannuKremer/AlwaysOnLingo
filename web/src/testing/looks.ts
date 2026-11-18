import { Look } from '../app/api/types';

/** A complete look for tests, shared by the unit tests of look.ts and of the look session. */
export const palette = {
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
