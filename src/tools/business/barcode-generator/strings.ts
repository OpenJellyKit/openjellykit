import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/barcode-generator', {
  format: 'Barcode type',
  code128: 'Code 128 (any text)',
  code39: 'Code 39 (capitals and digits)',
  ean13: 'EAN-13 (retail, 13 digits)',
  ean8: 'EAN-8 (small packs, 8 digits)',
  upca: 'UPC-A (retail, 12 digits)',
  value: 'Content',
  valueHelp: 'For EAN and UPC, leave off the last digit and it is worked out for you.',
  valuePlaceholder: 'Text or digits to encode',
  barWidth: 'Bar width',
  barWidthHelp: 'The width of the thinnest bar. Printers and scanners like 2 px or more.',
  barHeight: 'Bar height',
  px: 'px',
  margin: 'Quiet zone',
  marginHelp: 'Blank space either side. Scanners need about 10 bar widths.',
  modules: 'bar widths',
  showText: 'Show the digits or text under the bars',
  fontSize: 'Text size',
  dark: 'Bar color',
  light: 'Background color',
  downloadSvg: 'Download SVG',
  alt: (format: string, value: string) => `${format} barcode encoding ${value}`,
  nameCode128: 'Code 128',
  nameCode39: 'Code 39',
  nameEan13: 'EAN-13',
  nameEan8: 'EAN-8',
  nameUpca: 'UPC-A',
  enterValue: 'Enter the text or number the barcode should hold.',
  digitsOnly: (format: string) => `${format} holds digits only.`,
  wrongLength: (format: string, short: number, full: number) =>
    `${format} needs ${short} digits, or ${full} with the check digit.`,
  wrongCheck: (format: string, given: string, expected: string) =>
    `The last digit of this ${format} number should be ${expected}, not ${given}. Check the number, or leave the last digit off and it will be worked out.`,
  code39Characters: (characters: string) =>
    `Code 39 cannot hold ${characters}. It takes capital letters, digits, spaces and - . $ / + %.`,
  code128Characters: (characters: string) =>
    `Code 128 cannot hold ${characters}. It takes the printable characters of plain ASCII: English letters, digits, spaces and common punctuation.`,
  tooLong: (max: number) => `That is too long for one barcode. Keep it to ${max} characters.`,
  lowContrast: 'The two colors are too similar. Many scanners will not read this barcode.',
  inverted:
    'The bars are lighter than the background. Many scanners cannot read light bars on a dark background.',
  narrowMargin:
    'A quiet zone under 10 bar widths can stop scanners from finding where the barcode starts.',
  thinBars: 'Bars 1 px wide are fine on screen but often blur when printed. Use 2 px or more.',
});
