import { defineStrings } from '@/lib/strings';

export const s = defineStrings('social/qr-code-generator', {
  content: 'Content',
  aLinkOrAnyText: 'A link or any text',
  errorCorrection: 'Error correction',
  low7: 'Low (7%)',
  medium15: 'Medium (15%)',
  quartile25: 'Quartile (25%)',
  high30: 'High (30%)',
  higherLevelsSurviveMore: 'Higher levels survive more damage but make a denser code.',
  imageSize: 'Image size',
  px: 'px',
  quietMargin: 'Quiet margin',
  modules: 'modules',
  patternColor: 'Pattern color',
  backgroundColor: 'Background color',
  qrCodeContaining: (text: string) => `QR code containing: ${text}`,
  downloadSvg: 'Download SVG',
  enterTheTextOr: 'Enter the text or link the code should contain.',
  thatIsTooMuch: 'That is too much text for a QR code.',
  shortenTheContentOr: 'Shorten the content or lower the error correction level.',
  theQrCodeCould: 'The QR code could not be created.',
  theTwoColorsAre: 'The two colors are too similar. Many cameras will not read this code.',
  thePatternIsLighter:
    'The pattern is lighter than the background. Some scanners cannot read inverted codes.',
  aMarginOfAt: 'A margin of at least 2 modules helps scanners find the code; 4 is the standard.',
  noQrCodeCanHold: (characters: string) =>
    `No QR code can hold more than ${characters} characters. Shorten the content.`,
  shortenTheContent: 'Shorten the content.',
});
