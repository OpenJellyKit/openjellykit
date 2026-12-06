import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/app-icon-generator', {
  platforms: 'Platforms',
  both: 'iOS and Android',
  ios: 'iOS',
  android: 'Android',
  fit: 'Fit',
  contain: 'Whole picture',
  cover: 'Fill the square',
  fitHelp: 'For a picture that is not square: show all of it, or crop it to fill the icon.',
  padding: 'Padding',
  paddingHelp: 'Space around the picture on each side, as a share of the icon.',
  background: 'Background',
  backgroundHelp:
    'Fills transparent areas. iOS icons cannot be transparent, and Android uses it for the adaptive background layer.',
  makeIcons: 'Make app icons',
  dropImage: 'Drop a square image, ideally 1024 × 1024 px or larger',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  smallSource: (width: number, height: number) =>
    `${width} × ${height} px. Smaller than 1024 px, so the largest icons will be enlarged and may look soft.`,
  drawing: (done: number, total: number) => `Drawing icon ${done} of ${total}`,
  zipping: 'Packing the zip',
  encodeFailed: 'An icon could not be written. Try again, or try a different image.',
});
