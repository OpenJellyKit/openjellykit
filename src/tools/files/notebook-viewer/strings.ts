import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const SAMPLE_CHART = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160">',
  '<rect width="320" height="160" fill="#ffffff"/>',
  '<line x1="40" y1="130" x2="300" y2="130" stroke="#555"/>',
  '<rect x="60" y="62" width="40" height="68" fill="#3b82c4"/>',
  '<rect x="130" y="40" width="40" height="90" fill="#3b82c4"/>',
  '<rect x="200" y="84" width="40" height="46" fill="#3b82c4"/>',
  '<text x="80" y="148" font-size="12" text-anchor="middle" fill="#333">Mon</text>',
  '<text x="150" y="148" font-size="12" text-anchor="middle" fill="#333">Tue</text>',
  '<text x="220" y="148" font-size="12" text-anchor="middle" fill="#333">Wed</text>',
  '<text x="160" y="22" font-size="13" text-anchor="middle" fill="#111">Cups sold per day</text>',
  '</svg>',
].join('');

const SAMPLE = JSON.stringify(
  {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' },
      language_info: { name: 'python', version: '3.12.4', file_extension: '.py' },
    },
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: [
          '# Coffee stand sales\n',
          '\n',
          'Three days of sales from the stand by the library. The goal is to see **which day** sold best\n',
          'and whether the price change on Tuesday made a difference.\n',
          '\n',
          '- Prices are in euros\n',
          '- Counts are cups, not orders',
        ],
      },
      {
        cell_type: 'code',
        execution_count: 1,
        metadata: {},
        source: [
          'sales = {"Mon": 34, "Tue": 45, "Wed": 23}\n',
          'price = {"Mon": 2.50, "Tue": 2.20, "Wed": 2.50}\n',
          'for day, cups in sales.items():\n',
          '    print(f"{day}: {cups} cups, {cups * price[day]:.2f} EUR")',
        ],
        outputs: [
          {
            output_type: 'stream',
            name: 'stdout',
            text: [
              'Mon: 34 cups, 85.00 EUR\n',
              'Tue: 45 cups, 99.00 EUR\n',
              'Wed: 23 cups, 57.50 EUR\n',
            ],
          },
        ],
      },
      {
        cell_type: 'code',
        execution_count: 2,
        metadata: {},
        source: ['best = max(sales, key=sales.get)\n', 'best, sales[best]'],
        outputs: [
          {
            output_type: 'execute_result',
            execution_count: 2,
            metadata: {},
            data: { 'text/plain': ["('Tue', 45)"] },
          },
        ],
      },
      {
        cell_type: 'code',
        execution_count: 3,
        metadata: {},
        source: ['plot_bars(sales, title="Cups sold per day")'],
        outputs: [
          {
            output_type: 'display_data',
            metadata: {},
            data: { 'image/svg+xml': [SAMPLE_CHART], 'text/plain': ['<Figure size 320x160>'] },
          },
        ],
      },
      {
        cell_type: 'markdown',
        metadata: {},
        source: ['Tuesday sold the most cups even at the lower price. Next, compare weeks:'],
      },
      {
        cell_type: 'code',
        execution_count: 4,
        metadata: {},
        source: ['sales["Thu"]'],
        outputs: [
          {
            output_type: 'error',
            ename: 'KeyError',
            evalue: "'Thu'",
            traceback: [
              '\u001b[0;31m---------------------------------------------------------------------------\u001b[0m',
              '\u001b[0;31mKeyError\u001b[0m                                  Traceback (most recent call last)',
              'Cell \u001b[0;32mIn[4], line 1\u001b[0m\n\u001b[0;32m----> 1\u001b[0m sales[\u001b[38;5;124m"Thu"\u001b[39m]',
              "\u001b[0;31mKeyError\u001b[0m: 'Thu'",
            ],
          },
        ],
      },
    ],
  },
  null,
  1,
);

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/notebook-viewer', {
  dropTitle: 'Drop a Jupyter notebook (.ipynb)',
  dropHint: 'It is read on this device. Nothing in it is run.',
  sample: 'Open a sample notebook',
  sampleName: 'coffee-sales.ipynb',
  sampleText: SAMPLE,
  close: 'Close notebook',
  showCode: 'Show code',
  showOutputs: 'Show outputs',
  emptyTitle: 'No notebook open',
  emptyHint: 'Choose an .ipynb file to read its text, code and saved results.',
  opening: 'Opening the notebook',
  summaryTitle: 'Notebook',
  language: 'Language',
  kernel: 'Kernel',
  format: 'Format',
  formatValue: (version: string) => `nbformat ${version}`,
  cellsLabel: 'Cells',
  cellBreakdown: (code: number, markdown: number) =>
    `${pluralize(code, 'code cell')}, ${pluralize(markdown, 'text cell')}`,
  outputsLabel: 'Saved outputs',
  unknown: 'Not stated',
  downloadCode: 'Download code',
  cellsRegion: 'Cells',
  input: (count: string) => `In [${count}]`,
  output: (count: string) => `Out [${count}]`,
  rawCell: 'Raw',
  outputImage: (count: string) => `Image output of cell ${count}`,
  errorTitle: (name: string, value: string) => (value ? `${name}: ${value}` : name),
  stderr: 'Error stream',
  truncated: 'This output is longer than 100,000 characters; only the start is shown.',
  unshown: (mime: string) => `An output of type ${mime} that this viewer does not run.`,
  remoteImage: '[image from the web, not loaded]',
  remoteImageNamed: (alt: string) => `[image from the web, not loaded: ${alt}]`,
  showMore: (count: number) => `Show ${pluralize(count, 'more cell')}`,
  hiddenCells: (count: number) => `${pluralize(count, 'more cell')} below.`,
  noCells: 'This notebook has no cells.',

  empty: 'This file is empty.',
  notJson: 'This is not a Jupyter notebook: the file is not valid JSON.',
  notNotebook: 'This is JSON, but not a Jupyter notebook: it has no list of cells.',
});
