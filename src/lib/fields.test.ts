import { describe, expect, it } from 'vitest';
import {
  coerceValue,
  defaultValues,
  field,
  isVisible,
  narrowSelect,
  parseValues,
  serializeValues,
  startingValues,
  type Fields,
  type FieldValues,
} from './fields';

const fields = {
  mode: field.segmented('Mode', { fast: 'Fast', careful: 'Careful' }, 'fast'),
  size: field.number('Size', 10, { min: 1, max: 100 }),
  zoom: field.slider('Zoom', 100, { min: 50, max: 300, unit: '%' }),
  strict: field.toggle('Strict'),
  loose: field.toggle('Loose', true),
  label: field.text('Label', 'hello', { maxLength: 8 }),
  tint: field.color('Tint', '#0b7c78'),
  detail: field.select('Detail', { low: 'Low', high: 'High' }, 'low', {
    when: (values) => values.mode === 'careful',
  }),
} satisfies Fields;

type Values = FieldValues<typeof fields>;

describe('defaults', () => {
  it('collects the default of every field', () => {
    const values: Values = defaultValues(fields);
    expect(values).toEqual({
      mode: 'fast',
      size: 10,
      zoom: 100,
      strict: false,
      loose: true,
      label: 'hello',
      tint: '#0b7c78',
      detail: 'low',
    });
  });

  it('builds select options from a value-to-label map, in order', () => {
    expect(fields.mode.options).toEqual([
      { value: 'fast', label: 'Fast' },
      { value: 'careful', label: 'Careful' },
    ]);
    expect(fields.mode.display).toBe('segmented');
    expect(fields.detail.display).toBe('menu');
    expect(fields.zoom).toMatchObject({ display: 'slider', min: 50, max: 300, unit: '%' });
  });
});

describe('coerceValue', () => {
  it('clamps numbers into range and falls back on junk', () => {
    expect(coerceValue(fields.size, '50')).toBe(50);
    expect(coerceValue(fields.size, '-5')).toBe(1);
    expect(coerceValue(fields.size, '1e9')).toBe(100);
    expect(coerceValue(fields.size, 'abc')).toBe(10);
    expect(coerceValue(fields.size, '')).toBe(10);
    expect(coerceValue(fields.size, '2.5')).toBe(2.5);
  });

  it('only accepts listed select options', () => {
    expect(coerceValue(fields.mode, 'careful')).toBe('careful');
    expect(coerceValue(fields.mode, 'reckless')).toBe('fast');
    expect(coerceValue(fields.mode, null)).toBe('fast');
  });

  it('reads toggles from several spellings', () => {
    expect(coerceValue(fields.strict, '1')).toBe(true);
    expect(coerceValue(fields.strict, 'true')).toBe(true);
    expect(coerceValue(fields.loose, '0')).toBe(false);
    expect(coerceValue(fields.loose, 'maybe')).toBe(true);
    expect(coerceValue(fields.strict, true)).toBe(true);
  });

  it('validates colors and truncates text', () => {
    expect(coerceValue(fields.tint, '#ABCDEF')).toBe('#abcdef');
    expect(coerceValue(fields.tint, 'red')).toBe('#0b7c78');
    expect(coerceValue(fields.tint, '#12345')).toBe('#0b7c78');
    expect(coerceValue(fields.label, 'a very long label')).toBe('a very l');
    expect(coerceValue(fields.label, 42)).toBe('hello');
  });
});

describe('URL round trip', () => {
  it('leaves out values that are still at their default', () => {
    expect(serializeValues(fields, defaultValues(fields)).toString()).toBe('');
    const params = serializeValues(fields, {
      ...defaultValues(fields),
      size: 42,
      strict: true,
      loose: false,
    });
    expect(params.toString()).toBe('size=42&strict=1&loose=0');
  });

  it('restores exactly what was serialised', () => {
    const values: Values = {
      mode: 'careful',
      size: 7,
      zoom: 250,
      strict: true,
      loose: false,
      label: 'a&b=c d',
      tint: '#ff00aa',
      detail: 'high',
    };
    const text = serializeValues(fields, values).toString();
    expect(parseValues(fields, new URLSearchParams(text))).toEqual(values);
  });

  it('survives a hostile or stale address', () => {
    const parsed = parseValues(
      fields,
      new URLSearchParams(
        'mode=<script>&size=999999&zoom=NaN&strict=yes&tint=javascript:alert(1)&unknown=1',
      ),
    );
    expect(parsed).toEqual({ ...defaultValues(fields), size: 100 });
  });
});

describe('conditional fields', () => {
  it('shows a field only when its condition holds', () => {
    expect(isVisible(fields.detail, { mode: 'fast' })).toBe(false);
    expect(isVisible(fields.detail, { mode: 'careful' })).toBe(true);
    expect(isVisible(fields.size, {})).toBe(true);
  });
});

describe('starting values', () => {
  it('is the defaults when nothing else is given', () => {
    expect(startingValues(fields)).toEqual(defaultValues(fields));
    expect(startingValues(fields, null)).toEqual(defaultValues(fields));
  });

  it('applies given values over the defaults, field by field', () => {
    expect(startingValues(fields, { mode: 'careful', size: 42 })).toEqual({
      ...defaultValues(fields),
      mode: 'careful',
      size: 42,
    });
  });

  it('forces what it is given into each field’s type and range', () => {
    const values = startingValues(fields, {
      mode: 'reckless',
      size: 5000,
      strict: 'true',
      label: 'much too long',
      tint: '#ABCDEF',
    });
    expect(values).toMatchObject({
      mode: 'fast',
      size: 100,
      strict: true,
      label: 'much too',
      tint: '#abcdef',
    });
  });

  it('ignores names that are not fields', () => {
    expect(startingValues(fields, { nonsense: 1, constructor: 'x' })).toEqual(
      defaultValues(fields),
    );
  });
});

describe('links on a route that starts somewhere other than the defaults', () => {
  // What a preset route does: the form starts from these, not from the defaults.
  const base = startingValues(fields, { mode: 'careful', size: 42 });

  it('writes only what differs from where the route starts', () => {
    expect(serializeValues(fields, base, base).toString()).toBe('');
    expect(serializeValues(fields, { ...base, size: 43 }, base).toString()).toBe('size=43');
  });

  it('writes a value that was put back to its default, because here that is a change', () => {
    expect(serializeValues(fields, { ...base, mode: 'fast' }, base).toString()).toBe('mode=fast');
  });

  it('reads a link back against the same starting point', () => {
    const changed = { ...base, mode: 'fast' as const, zoom: 150 };
    const link = serializeValues(fields, changed, base);
    expect(parseValues(fields, link, base)).toEqual(changed);
    // An empty link is the route as it opens, not the host's defaults.
    expect(parseValues(fields, new URLSearchParams(), base)).toEqual(base);
  });

  it('reproduces any state through a link, whatever the starting point', () => {
    const states: Values[] = [
      defaultValues(fields),
      base,
      { ...base, strict: true, loose: false, label: 'x', tint: '#000000', detail: 'high' },
    ];
    for (const start of [defaultValues(fields), base]) {
      for (const state of states) {
        expect(parseValues(fields, serializeValues(fields, state, start), start)).toEqual(state);
      }
    }
  });
});

describe('narrowSelect', () => {
  const format = field.segmented('Save as', { webp: 'WebP', jpeg: 'JPEG', png: 'PNG' }, 'webp');
  const notWebp = (value: string) => value !== 'webp';

  it('offers only the kept options, in their order', () => {
    const narrowed = narrowSelect(format, notWebp);
    expect(narrowed.options.map((option) => option.value)).toEqual(['jpeg', 'png']);
    expect(narrowed.display).toBe('segmented');
    expect(narrowed.label).toBe('Save as');
    expect(format.options).toHaveLength(3);
  });

  it('starts from the requested option, else the default, else the first kept', () => {
    expect(narrowSelect(format, notWebp, 'png').default).toBe('png');
    expect(narrowSelect(format, notWebp, 'webp').default).toBe('jpeg');
    expect(narrowSelect(format, () => true).default).toBe('webp');
    expect(narrowSelect(format, (value) => value === 'png').default).toBe('png');
  });

  it('turns a preset value that is no longer offered into the starting option', () => {
    const narrowed = narrowSelect(format, notWebp);
    expect(startingValues({ format: narrowed }, { format: 'webp' })).toEqual({ format: 'jpeg' });
    expect(startingValues({ format: narrowed }, { format: 'png' })).toEqual({ format: 'png' });
  });

  it('keeps the field as it is rather than offer nothing', () => {
    expect(narrowSelect(format, () => false)).toBe(format);
  });
});
