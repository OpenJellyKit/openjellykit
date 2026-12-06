import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildReadme,
  codeBlock,
  headingAnchor,
  linkText,
  npmPath,
  readmeBlocks,
  shieldsText,
  spdxId,
} from './logic';
import meta from './meta';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);
const build = (patch: Partial<Options>) => buildReadme({ ...base, ...patch });

describe('buildReadme', () => {
  it('builds every section from the sample', () => {
    const readme = build({});
    expect(
      readme.startsWith(
        '# tiny-cache\n\n[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)\n\nA small',
      ),
    ).toBe(true);
    expect(readme).toContain('## Features\n\n- Expire entries');
    expect(readme).toContain('## Installation\n\n```bash\nnpm install tiny-cache\n```');
    expect(readme).toContain(
      "## Usage\n\n```javascript\nimport { createCache } from 'tiny-cache';",
    );
    expect(readme).toContain(`## Contributing\n\n${s.contributingText}`);
    expect(readme).toContain(`## License\n\n${s.licenseLineBy(s.mit, 'Ada Example')}`);
    expect(readme.endsWith('\n')).toBe(true);
  });

  it('drops empty sections and badges that were turned off', () => {
    const readme = build({
      name: '',
      description: ' ',
      features: '\n \n',
      install: '',
      usage: '',
      contributing: false,
      license: 'none',
    });
    expect(readme).toBe(`# ${s.untitled}\n`);
    expect(build({ licenseBadge: false })).not.toContain('shields.io');
  });

  it('turns feature lines into bullets, keeping one bullet each', () => {
    expect(build({ features: '- fast\n* small\n\n  typed  ' })).toContain(
      '## Features\n\n- fast\n- small\n- typed\n',
    );
  });

  it('writes a table of contents that links to the headings', () => {
    const readme = build({ toc: true });
    expect(readme).toContain(
      '## Table of contents\n\n- [Features](#features)\n- [Installation](#installation)\n- [Usage](#usage)\n- [Contributing](#contributing)\n- [License](#license)',
    );
    expect(readme.indexOf('## Table of contents')).toBeLessThan(readme.indexOf('## Features'));
  });

  it('adds an npm badge for scoped and plain names', () => {
    expect(build({ npmBadge: true, name: '@acme/ui-kit' })).toContain(
      '[![npm version](https://img.shields.io/npm/v/@acme/ui-kit.svg)](https://www.npmjs.com/package/@acme/ui-kit)',
    );
  });

  it('builds the file and the preview from the same parts', () => {
    const blocks = readmeBlocks({ ...base, npmBadge: true, toc: true });
    expect(blocks.map((block) => block.kind)).toEqual([
      'title',
      'badges',
      'text',
      'section',
      'section',
      'section',
      'section',
      'section',
      'section',
    ]);
    const badges = blocks[1];
    expect(badges?.kind === 'badges' && badges.badges.map((badge) => badge.alt)).toEqual([
      'License: MIT',
      'npm version',
    ]);
    const contents = blocks[3];
    expect(contents?.kind === 'section' && contents.body).toEqual({
      kind: 'links',
      items: [
        { text: 'Features', anchor: 'features' },
        { text: 'Installation', anchor: 'installation' },
        { text: 'Usage', anchor: 'usage' },
        { text: 'Contributing', anchor: 'contributing' },
        { text: 'License', anchor: 'license' },
      ],
    });
  });

  it('shows the link text of its own sentences in the preview', () => {
    expect(linkText(s.licenseLine(s.mit))).toBe(
      'Released under the MIT License. See LICENSE for the full text.',
    );
    expect(linkText('no links [here')).toBe('no links [here');
  });

  it('names every license by its SPDX id and full name', () => {
    expect(spdxId('apache')).toBe('Apache-2.0');
    expect(spdxId('none')).toBe('');
    expect(build({ license: 'apache' })).toContain('license-Apache--2.0-blue.svg');
    expect(build({ license: 'gpl3', author: '' })).toContain(s.licenseLine(s.gpl3));
  });

  it('keeps Unicode and markdown in names and text', () => {
    const readme = build({ name: 'café 😀', description: '**Bold** _text_', author: '日本 Ltd.' });
    expect(readme.startsWith('# café 😀\n')).toBe(true);
    expect(readme).toContain('**Bold** _text_');
    expect(readme).toContain('日本 Ltd.');
  });

  it('handles the largest inputs the form allows', () => {
    const readme = build({ usage: 'x'.repeat(10_000), features: 'f\n'.repeat(2_000) });
    expect(readme.length).toBeGreaterThan(14_000);
  });
});

describe('codeBlock', () => {
  it('uses a fence longer than any backtick run inside', () => {
    expect(codeBlock('a', 'js')).toBe('```js\na\n```');
    expect(codeBlock('```\ninner\n```', '')).toBe('````\n```\ninner\n```\n````');
    expect(codeBlock('x``````y', 'md')).toBe('```````md\nx``````y\n```````');
  });

  it('keeps leading indentation and drops trailing blank lines', () => {
    expect(codeBlock('  indented\n\n\n', 'py')).toBe('```py\n  indented\n```');
  });
});

describe('helpers', () => {
  it('builds GitHub heading anchors', () => {
    expect(headingAnchor('Table of contents')).toBe('table-of-contents');
    expect(headingAnchor('What’s new?')).toBe('whats-new');
    expect(headingAnchor('Café & Co')).toBe('café--co');
  });

  it('escapes shields.io separators', () => {
    expect(shieldsText('BSD-3-Clause')).toBe('BSD--3--Clause');
    expect(shieldsText('a_b c')).toBe('a__b%20c');
  });

  it('encodes npm names for a URL path', () => {
    expect(npmPath('left-pad')).toBe('left-pad');
    expect(npmPath('@scope/name')).toBe('@scope/name');
    expect(npmPath('we ird?')).toBe('we%20ird%3F');
  });
});

describe('review probes', () => {
  const values = (patch: Partial<Options>): Options => ({ ...defaultValues(fields), ...patch });

  it('names every license in a grammatical sentence', () => {
    for (const { value: license } of fields.license.options) {
      if (license === 'none') continue;
      const readme = buildReadme(values({ license, author: '' }));
      expect(readme).not.toMatch(/the the /i);
    }
    expect(buildReadme(values({ license: 'unlicense', author: '' }))).toContain(
      'Released under the Unlicense.',
    );
  });

  it('keeps a usage example with its own fences intact, and Unicode names', () => {
    const readme = buildReadme(
      values({ name: 'Café ☕', usage: '````md\n```js\nx\n```\n````', usageLanguage: 'text' }),
    );
    expect(readme.startsWith('# Café ☕\n')).toBe(true);
    expect(readme).toContain('`````\n````md\n```js\nx\n```\n````\n`````');
  });
});

describe('search result', () => {
  it('has a page title of 30 to 65 characters with the site name', () => {
    // The page title adds " · " and the site's eight-letter name, which tools may not import.
    const full = `${meta.title} · ${'x'.repeat(8)}`;
    expect(full.length).toBeGreaterThanOrEqual(30);
    expect(full.length).toBeLessThanOrEqual(65);
  });
});
