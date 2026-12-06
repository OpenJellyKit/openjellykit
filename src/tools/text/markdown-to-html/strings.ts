import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/markdown-to-html', {
  gfm: 'GitHub Flavored Markdown',
  gfmHelp: 'Tables, task lists, strikethrough and bare links.',
  breaks: 'Line breaks become <br>',
  output: 'Output',
  fragment: 'HTML fragment',
  document: 'Full page',
  inputLabel: 'Markdown',
  inputPlaceholder: 'Type or paste Markdown',
  outputLabel: 'HTML',
  removed:
    'Unsafe HTML in the Markdown (scripts, event handlers, styles, forms or frames) was removed.',
  converted: (bytes: number) => `Converted to ${formatBytes(bytes)} of HTML.`,
  sample:
    '# Release notes\n\nVersion **2.4** is out. Highlights:\n\n- Faster *search* across all projects\n- [x] Dark theme for the editor\n- [ ] Offline sync (next release)\n\n| Plan | Seats | Price |\n| --- | ---: | ---: |\n| Team | 10 | $40 |\n| Business | 50 | $180 |\n\n> Upgrading from 1.x? Read the [migration guide](https://example.com/migrate) first.\n\n```js\nconst client = createClient({ retries: 3 });\n```\n',
});
