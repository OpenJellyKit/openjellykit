import { code } from '@/lib/strings';
import { EMPTY, hexToColor, type Drawing } from './logic';

/** Starting palettes, chosen for this tool. */
export const PALETTES = {
  basic: [
    '#000000',
    '#ffffff',
    '#808080',
    '#c0c0c0',
    '#d62839',
    '#f2742b',
    '#f5c518',
    '#7bc043',
    '#2e8b57',
    '#3fa7d6',
    '#2952a3',
    '#6a4c93',
    '#e75a9b',
    '#8b5a2b',
    '#f3d9a4',
    '#23303f',
  ],
  earth: ['#2b1d14', '#5a3a22', '#8a5a35', '#b98552', '#d9b38c', '#6b7d3a', '#9aa65b', '#e8dcc4'],
  greys: ['#000000', '#242424', '#494949', '#6d6d6d', '#929292', '#b6b6b6', '#dbdbdb', '#ffffff'],
} as const;

export type PaletteName = keyof typeof PALETTES;

/** The sample: a 16 × 16 heart with a highlight and a shaded edge. One letter per pixel. */
const HEART = [
  code`................`,
  code`................`,
  code`...kkkk..kkkk...`,
  code`..krrrrkkrrrrk..`,
  code`.krppprrrrrrrrk.`,
  code`.krpprrrrrrrrrk.`,
  code`.krprrrrrrrrrrk.`,
  code`.krrrrrrrrrrrdk.`,
  code`..krrrrrrrrrdk..`,
  code`...krrrrrrrdk...`,
  code`....krrrrrdk....`,
  code`.....krrrdk.....`,
  code`......krdk......`,
  code`.......kk.......`,
  code`................`,
  code`................`,
];

const HEART_COLORS: Record<string, string> = {
  k: '#3b0d1a',
  r: '#e11d48',
  p: '#fda4af',
  d: '#9f1239',
};

export const SAMPLE_ROWS: readonly string[] = HEART;

export function sampleDrawing(): Drawing {
  const width = 16;
  const height = HEART.length;
  const pixels = new Int32Array(width * height).fill(EMPTY);
  HEART.forEach((row, y) => {
    [...row].forEach((letter, x) => {
      const hex = HEART_COLORS[letter];
      if (hex) pixels[y * width + x] = hexToColor(hex);
    });
  });
  return { width, height, layers: [{ id: 1, visible: true, pixels }], active: 0 };
}
