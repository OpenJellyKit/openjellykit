import { describe, expect, it } from 'vitest';
import {
  clamp,
  formatBytes,
  formatChange,
  formatDuration,
  formatFixed,
  formatNumber,
  pluralize,
} from './format';

describe('formatBytes', () => {
  it('uses the largest sensible unit', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatBytes(1.25 * 1024 ** 3)).toBe('1.25 GB');
    expect(formatBytes(150.4 * 1024)).toBe('150 KB');
    expect(formatBytes(3 * 1024 ** 5)).toBe('3072 TB');
  });

  it('moves up a unit when rounding reaches 1024', () => {
    expect(formatBytes(1023.4)).toBe('1023 B');
    expect(formatBytes(1023.6)).toBe('1 KB');
    expect(formatBytes(1048570)).toBe('1 MB');
    expect(formatBytes(1048575)).toBe('1 MB');
    expect(formatBytes(1048576)).toBe('1 MB');
    expect(formatBytes(1024 ** 3 - 1)).toBe('1 GB');
    expect(formatBytes(1023.4 * 1024)).toBe('1023 KB');
    expect(formatBytes(1024 ** 5 - 1)).toBe('1024 TB');
  });

  it('shows a dash for nonsense', () => {
    expect(formatBytes(-1)).toBe('–');
    expect(formatBytes(Number.NaN)).toBe('–');
  });
});

describe('numbers', () => {
  it('groups thousands and limits decimals', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
    expect(formatNumber(0.5, 0)).toBe('1');
    expect(formatNumber(12, 4)).toBe('12');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('–');
  });

  it('keeps a fixed number of decimals for money', () => {
    expect(formatFixed(1199.1)).toBe('1,199.10');
    expect(formatFixed(5, 0)).toBe('5');
    expect(formatFixed(-0.005, 2)).toMatch(/^-0\.01$|^0\.00$/);
  });

  it('never shows a negative zero', () => {
    expect(formatFixed(-0.001)).toBe('0.00');
    expect(formatFixed(-1e-12)).toBe('0.00');
    expect(formatFixed(-0, 0)).toBe('0');
    expect(formatNumber(-0.001)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(-0.4, 0)).toBe('0');
    expect(formatFixed(-0.01)).toBe('-0.01');
    expect(formatNumber(-1234.5)).toBe('-1,234.5');
  });

  it('pluralises', () => {
    expect(pluralize(1, 'file')).toBe('1 file');
    expect(pluralize(0, 'file')).toBe('0 files');
    expect(pluralize(2, 'match', 'matches')).toBe('2 matches');
    expect(pluralize(1500, 'row')).toBe('1,500 rows');
  });

  it('clamps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-5, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});

describe('formatChange', () => {
  it('reports shrinkage and growth with a sign', () => {
    expect(formatChange(1000, 250)).toBe('−75%');
    expect(formatChange(1000, 1200)).toBe('+20%');
    expect(formatChange(1000, 1000)).toBe('0%');
    expect(formatChange(1000, 955)).toBe('−4.5%');
  });

  it('is empty when there is nothing to compare', () => {
    expect(formatChange(0, 100)).toBe('');
    expect(formatChange(100, Number.NaN)).toBe('');
  });
});

describe('formatDuration', () => {
  it('formats seconds as a clock', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725.4)).toBe('1:02:05');
    expect(formatDuration(-1)).toBe('–');
  });
});
