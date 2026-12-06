import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildCss,
  dataUri,
  describeNoise,
  noiseSvg,
  previewStyle,
  toDataUri,
  uriBytes,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('noiseSvg', () => {
  it('writes the default grain filter', () => {
    expect(noiseSvg(base)).toBe(
      "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'>" +
        "<filter id='n' x='0' y='0' width='100%' height='100%'>" +
        "<feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' seed='1' stitchTiles='stitch'/>" +
        "<feColorMatrix type='saturate' values='0'/>" +
        "</filter><rect width='100%' height='100%' filter='url(#n)' opacity='0.35'/></svg>",
    );
  });

  it('honours every option', () => {
    const svg = noiseSvg({
      ...base,
      type: 'turbulence',
      frequency: 0.15,
      octaves: 6,
      seed: 99999,
      opacity: 100,
      monochrome: false,
      tile: 32,
    });
    expect(svg).toContain("width='32' height='32'");
    expect(svg).toContain(
      "type='turbulence' baseFrequency='0.15' numOctaves='6' seed='99999' stitchTiles='stitch'",
    );
    expect(svg).toContain("opacity='1'");
    expect(svg).not.toContain('feColorMatrix');
  });

  it('clamps values from an edited link instead of writing nonsense', () => {
    const svg = noiseSvg({ ...base, octaves: 40, tile: 9000, seed: -5, opacity: Number.NaN });
    expect(svg).toContain("numOctaves='6'");
    expect(svg).toContain("width='512'");
    expect(svg).toContain("seed='0'");
    expect(svg).toContain("opacity='0.35'");
  });

  it('rounds floating-point frequency steps', () => {
    expect(noiseSvg({ ...base, frequency: 0.1 + 0.2 })).toContain("baseFrequency='0.3'");
  });
});

describe('toDataUri', () => {
  it('encodes only what a CSS url() cannot hold, and round-trips', () => {
    const svg = noiseSvg(base);
    const uri = toDataUri(svg);
    expect(uri.startsWith('data:image/svg+xml,%3Csvg ')).toBe(true);
    expect(uri).toContain('url(%23n)');
    expect(uri).toContain("width='100%25'");
    expect(uri).not.toMatch(/[<>#"]/);
    expect(decodeURIComponent(uri.slice('data:image/svg+xml,'.length))).toBe(svg);
  });

  it('flattens line breaks and escapes stray quotes and percent signs', () => {
    expect(toDataUri('<a b="1%">\n</a>')).toBe('data:image/svg+xml,%3Ca b=%221%25%22%3E %3C/a%3E');
    expect(toDataUri('')).toBe('data:image/svg+xml,');
  });

  it('keeps non-ASCII text intact so it decodes back', () => {
    const svg = '<text>Grain — 粒子 ✨</text>';
    expect(decodeURIComponent(toDataUri(svg).slice(19))).toBe(svg);
  });
});

describe('css', () => {
  it('writes a single rule with the blend mode', () => {
    const css = buildCss(base);
    expect(css.split('\n')).toEqual([
      'background-color: #d9c9a8;',
      `background-image: url("${dataUri(base)}");`,
      'background-size: 200px 200px;',
      'background-blend-mode: overlay;',
    ]);
  });

  it('leaves the blend line out for normal', () => {
    expect(buildCss({ ...base, blend: 'normal' })).not.toContain('blend-mode');
  });

  it('gives the preview the same values', () => {
    const style = previewStyle({ ...base, tile: 64, blend: 'multiply' });
    expect(style.backgroundSize).toBe('64px 64px');
    expect(style.backgroundBlendMode).toBe('multiply');
    expect(style.backgroundImage).toBe(`url("${dataUri({ ...base, tile: 64 })}")`);
  });

  it('stays compact', () => {
    expect(uriBytes(base)).toBe(400);
    expect(uriBytes(base)).toBe(dataUri(base).length);
  });

  it('describes the texture', () => {
    expect(describeNoise(base)).toBe('Grain texture at 35% strength over #d9c9a8');
  });
});
