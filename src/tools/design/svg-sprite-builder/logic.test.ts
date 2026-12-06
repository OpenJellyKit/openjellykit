import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { buildSprite, cleanPrefix, idFromName, uniqueIds, usageSnippet } from './logic';
import { fields, type Options } from './options';
import { SAMPLE_ICONS } from './sample';
import { s } from './strings';

const base: Options = defaultValues(fields);
const plain: Options = { ...base, optimize: false };

const square = {
  name: 'Square.svg',
  text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000"/></svg>',
};

describe('ids', () => {
  it('come from file names, cleaned for URLs and CSS', () => {
    expect(idFromName('Arrow Left.svg', 'icon-')).toBe('icon-arrow-left');
    expect(idFromName('café_menu.SVG', '')).toBe('cafe_menu');
    expect(idFromName('icons/home.svg', 'i-')).toBe('i-home');
    expect(idFromName('日本.svg', 'x-')).toBe('x-icon');
    expect(idFromName('24px.svg', '')).toBe('icon-24px');
  });

  it('keep only safe characters in the prefix', () => {
    expect(cleanPrefix('my icons: ')).toBe('myicons');
    expect(cleanPrefix('<"ä">')).toBe('a');
  });

  it('are numbered when two files would share one', () => {
    expect(uniqueIds(['a.svg', 'A.svg', 'a.svg', 'a-2.svg'], '')).toEqual([
      'a',
      'a-2',
      'a-3',
      'a-2-2',
    ]);
  });
});

describe('usageSnippet', () => {
  it('points at the symbol in the page or in the sprite file', () => {
    expect(usageSnippet('icon-x', base)).toBe(
      '<svg class="icon" aria-hidden="true"><use href="#icon-x"/></svg>',
    );
    expect(usageSnippet('icon-x', { usage: 'external', spriteFile: ' /img/s"p.svg ' })).toBe(
      '<svg class="icon" aria-hidden="true"><use href="/img/s&quot;p.svg#icon-x"/></svg>',
    );
  });
});

describe('buildSprite', () => {
  it('turns each file into a symbol with its viewBox, inside one hidden SVG', async () => {
    const result = await buildSprite([square], plain);
    expect(result.sprite).toBe(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="0" height="0" style="position: absolute">',
        '  <symbol id="icon-square" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000"/></symbol>',
        '</svg>',
      ].join('\n'),
    );
    expect(result.icons).toEqual([
      expect.objectContaining({
        id: 'icon-square',
        file: 'Square.svg',
        snippet: '<svg class="icon" aria-hidden="true"><use href="#icon-square"/></svg>',
      }),
    ]);
    expect(result.notes).toEqual([]);
    expect(result.bytes).toBe(result.sprite.length);
  });

  it('keeps presentation attributes of the root, and drops sizes and namespaces', async () => {
    const [sun] = SAMPLE_ICONS;
    const result = await buildSprite([sun], plain);
    const symbol = result.sprite.split('\n')[1] ?? '';
    expect(symbol).toMatch(/^ {2}<symbol id="icon-sun" viewBox="0 0 24 24" /);
    expect(symbol).toContain('fill="none"');
    expect(symbol).toContain('stroke-width="2"');
    expect(symbol).not.toContain('xmlns');
  });

  it('prefixes each icon own IDs so two gradients named alike do not clash', async () => {
    const gradient = (color: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><defs><linearGradient id="g"><stop stop-color="${color}"/></linearGradient></defs><rect width="4" height="4" fill="url(#g)"/></svg>`;
    const result = await buildSprite(
      [
        { name: 'one.svg', text: gradient('#111111') },
        { name: 'two.svg', text: gradient('#222222') },
      ],
      plain,
    );
    expect(result.sprite).toContain('id="icon-one-g"');
    expect(result.sprite).toContain('fill="url(#icon-one-g)"');
    expect(result.sprite).toContain('id="icon-two-g"');
    expect(result.sprite).toContain('fill="url(#icon-two-g)"');
    expect(result.sprite).not.toContain('id="g"');
  });

  it('works out a viewBox from width and height, or notes a default', async () => {
    const [, , star] = SAMPLE_ICONS;
    const sized = await buildSprite([star], plain);
    expect(sized.sprite).toContain('<symbol id="icon-star" viewBox="0 0 24 24"');
    const unsized = await buildSprite(
      [{ name: 'bare.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>' }],
      plain,
    );
    expect(unsized.sprite).toContain('viewBox="0 0 300 150"');
    expect(unsized.notes).toEqual([s.noSize('bare.svg')]);
  });

  it('recolors with currentColor but keeps none and gradients', async () => {
    const [sun, drop] = SAMPLE_ICONS;
    const result = await buildSprite([square, sun, drop], { ...plain, currentColor: true });
    const [, first, second, third] = result.sprite.split('\n');
    expect(first).toContain('fill="currentColor"');
    expect(first).not.toContain('#ff0000');
    expect(second).toContain('fill="none"');
    expect(second).toContain('stroke="currentColor"');
    expect(third).toContain('fill="url(#icon-drop-fade)"');
    expect(third).toContain('stop-color="#38bdf8"');
  });

  it('turns style colors into currentColor too, and fills unfilled shapes', async () => {
    const styled = {
      name: 'styled.svg',
      text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path style="fill:#00ff00" d="M0 0h2v2z"/><path d="M0 0h1v1z"/></svg>',
    };
    const result = await buildSprite([styled], { ...plain, currentColor: true });
    expect(result.sprite).not.toContain('#00ff00');
    expect(result.sprite).toContain(
      '<symbol id="icon-styled" viewBox="0 0 2 2" fill="currentColor">',
    );
  });

  it('removes scripts and event handlers', async () => {
    const hostile = {
      name: 'hostile.svg',
      text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" onload="alert(1)"><script>alert(2)</script><rect width="1" height="1" onclick="alert(3)"/></svg>',
    };
    const result = await buildSprite([hostile], plain);
    expect(result.sprite).not.toMatch(/alert|script|onload|onclick/);
  });

  it('optimizes when asked, making the sprite smaller', async () => {
    const verbose = {
      name: 'verbose.svg',
      text: '<?xml version="1.0"?>\n<!-- made by an editor -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">\n  <metadata>lots</metadata>\n  <g>\n    <path d="M 0.000000 0.000000 L 10.000000 10.000000" stroke="#000000"/>\n  </g>\n</svg>',
    };
    const small = await buildSprite([verbose], base);
    const big = await buildSprite([verbose], plain);
    expect(small.bytes).toBeLessThan(big.bytes);
    expect(small.sprite).not.toContain('metadata');
    expect(small.sprite).toContain('viewBox="0 0 10 10"');
  });

  it('leaves out what is not an SVG, with a note, and fails only when nothing is left', async () => {
    const result = await buildSprite(
      [square, { name: 'notes.txt', text: 'hello' }, { name: 'html.svg', text: '<html></html>' }],
      plain,
    );
    expect(result.icons).toHaveLength(1);
    expect(result.notes).toEqual([s.notSvg('notes.txt'), s.notSvg('html.svg')]);
    await expect(buildSprite([{ name: 'a.txt', text: '' }], plain)).rejects.toThrow(s.noIcons);
    await expect(buildSprite([], plain)).rejects.toThrow(ToolError);
  });

  it('reports where broken markup breaks', async () => {
    const result = await buildSprite(
      [square, { name: 'broken.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>' }],
      plain,
    );
    expect(result.notes[0]).toMatch(/^broken\.svg was left out: its markup is broken at line 1/);
  });

  it('notes a renamed duplicate', async () => {
    const result = await buildSprite([square, { ...square, name: 'square.svg' }], plain);
    expect(result.icons.map((icon) => icon.id)).toEqual(['icon-square', 'icon-square-2']);
    expect(result.notes).toEqual([s.renamed('square.svg', 'icon-square-2')]);
  });

  it('handles a few hundred icons', async () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...square, name: `icon ${i}.svg` }));
    const result = await buildSprite(many, plain);
    expect(result.icons).toHaveLength(300);
    expect(new Set(result.icons.map((icon) => icon.id)).size).toBe(300);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(buildSprite([square], plain, controller.signal)).rejects.toThrow();
  });
});
