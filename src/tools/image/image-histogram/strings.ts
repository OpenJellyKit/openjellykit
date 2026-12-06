import { formatFixed, formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const pct = (share: number) => `${formatFixed(share * 100, share > 0 && share < 0.001 ? 3 : 2)}%`;

export const s = defineStrings('image/image-histogram', {
  scale: 'Height scale',
  linear: 'Linear',
  logarithmic: 'Logarithmic',
  linearWord: 'linear',
  logarithmicWord: 'logarithmic',
  scaleHelp: 'Logarithmic makes small counts visible next to a tall peak.',
  dropTitle: 'Drop a photo here',
  emptyTitle: 'No image yet',
  emptyText:
    'Choose or drop a photo to see its luminance and colour histograms, clipping and exposure figures.',
  reading: 'Reading the image…',
  clear: 'Choose another image',
  downloadCsv: 'Download counts (CSV)',
  histogramsTitle: 'Histograms',
  luminance: 'Luminance',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',
  shadowsEnd: '0',
  highlightsEnd: '255',
  histogramAlt: (channel: string, mean: number, median: number, scale: string) =>
    `${channel} histogram, ${scale} scale: mean ${formatNumber(mean, 1)}, median ${median} on a scale of 0 to 255.`,
  measured: (pixels: number, width: number, height: number) =>
    `Measured ${formatNumber(pixels, 0)} visible pixels of a ${width} × ${height} image.`,
  animatedNote: 'This image is animated: only its first frame was measured.',
  transparentNote: (share: number) =>
    `${pct(share)} of the pixels are fully transparent and were left out.`,
  exposureTitle: 'Exposure',
  meanBrightness: 'Mean brightness',
  medianBrightness: 'Median brightness',
  contrast: 'Contrast (standard deviation)',
  tonalRange: 'Tonal range',
  rangeValue: (min: number, max: number) => `${min} – ${max}`,
  outOf255: 'On a scale of 0 to 255.',
  stopsFromMiddle: (stops: number) =>
    stops === 0
      ? 'Median is at middle grey.'
      : `Median is ${formatFixed(Math.abs(stops), 1)} ${Math.abs(stops) === 1 ? 'stop' : 'stops'} ${stops > 0 ? 'above' : 'below'} middle grey.`,
  zonesTitle: 'Tonal zones (luminance)',
  zone: 'Zone',
  share: 'Share of pixels',
  shadows: 'Shadows (0–63)',
  midtones: 'Midtones (64–191)',
  highlights: 'Highlights (192–255)',
  channelsTitle: 'Channels',
  channel: 'Channel',
  mean: 'Mean',
  median: 'Median',
  min: 'Min',
  max: 'Max',
  atBlack: 'At 0',
  atWhite: 'At 255',
  percent: (share: number) => pct(share),
  clippedHighlights: (channel: string, share: number) =>
    `${channel}: ${pct(share)} of pixels are at the maximum (255), so detail there is lost (clipped highlights).`,
  clippedShadows: (channel: string, share: number) =>
    `${channel}: ${pct(share)} of pixels are at 0, so detail there is lost (crushed shadows).`,
  noClipping: 'No channel has 0.5% or more of its pixels at 0 or 255: no significant clipping.',
  measuredWithClipping: (pixels: number, width: number, height: number, places: number) =>
    `Measured ${formatNumber(pixels, 0)} visible pixels of a ${width} × ${height} image. Clipping found in ${places === 1 ? '1 place' : `${places} places`}.`,
  mostlyDark:
    'Most tones sit in the shadows: the picture is dark overall, by intent or underexposure.',
  mostlyBright:
    'Most tones sit in the highlights: the picture is bright overall, by intent or overexposure.',
  narrowRange: (min: number, max: number) =>
    `The darkest and brightest tones are only ${max - min} levels apart: the picture looks flat or hazy, and Levels could stretch it.`,
});
