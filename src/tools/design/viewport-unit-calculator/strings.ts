import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/viewport-unit-calculator', {
  px: 'px',
  direction: 'Convert',
  toPx: 'Viewport units to px',
  fromPx: 'px to viewport units',
  value: 'Value',
  unit: 'Unit',
  width: 'Viewport width',
  height: 'Viewport height',
  formTitle: 'Value and viewport',
  resultTitle: 'Result',
  commonViewports: 'Common viewports',
  viewportButton: (name: string, width: number, height: number) => `${name} ${width} × ${height}`,
  phone: 'Phone',
  largePhone: 'Large phone',
  tablet: 'Tablet',
  laptop: 'Laptop',
  desktop: 'Desktop',
  fullHd: 'Full HD',
  viewportSize: (width: string, height: string) => `${width} × ${height}`,
  toPxSummary: (value: string, px: string, viewport: string) =>
    `${value} is ${px} in a ${viewport} viewport.`,
  fromPxSummary: (px: string, value: string, viewport: string) =>
    `${px} is ${value} in a ${viewport} viewport.`,
  inPixels: 'In pixels',
  allUnits: 'In every viewport unit',
  colUnit: 'Unit',
  colValue: 'Value',
  colPx: 'px',
  basedOn: 'Based on',
  vwMeans: '1% of the width',
  vhMeans: '1% of the height',
  vminMeans: '1% of the smaller side',
  vmaxMeans: '1% of the larger side',
  dimensionPositive: 'The viewport width and height must be greater than zero.',
  mobileNote:
    'On phones the visible height changes as the address bar hides and shows. vh usually means the largest height (lvh); svh and dvh use the smallest and the current one. Enter the height you are designing for.',
  scrollbarNote:
    'vw is measured including a vertical scrollbar where there is one, so 100vw can be wider than the page content on desktop browsers.',
});
