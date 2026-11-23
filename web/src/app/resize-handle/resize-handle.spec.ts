import { describe, expect, it } from 'vitest';
import { resizedWidth } from './resize-handle';

const bounds = { start: 300, min: 200, max: 500 };

describe('resizedWidth', () => {
  it('follows the pointer: wider when the pane grows that way, narrower when it does not', () => {
    expect(resizedWidth(bounds, 50, 1)).toBe(350);
    expect(resizedWidth(bounds, 50, -1)).toBe(250);
    expect(resizedWidth(bounds, -50, -1)).toBe(350);
  });

  it('stops at the pane minimum and at the most it may take', () => {
    expect(resizedWidth(bounds, -500, 1)).toBe(200);
    expect(resizedWidth(bounds, 500, 1)).toBe(500);
    expect(resizedWidth(bounds, Infinity, 1)).toBe(500);
  });

  it('keeps the minimum when the other pane leaves no room at all', () => {
    expect(resizedWidth({ start: 250, min: 200, max: 150 }, 100, 1)).toBe(200);
  });

  it('rounds to whole pixels', () => {
    expect(resizedWidth(bounds, 10.6, 1)).toBe(311);
  });
});
