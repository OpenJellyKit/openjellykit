/**
 * Declarative option fields.
 *
 * A tool describes its options once, as data. The shells render the controls,
 * infer the value types, reset to defaults, and (for calculators) mirror the
 * values into the URL hash so a result can be shared as a link.
 *
 *   const fields = {
 *     indent: field.select('Indent', { '2': '2 spaces', '4': '4 spaces', tab: 'Tabs' }, '2'),
 *     sortKeys: field.toggle('Sort keys'),
 *   } satisfies Fields;
 *   type Options = FieldValues<typeof fields>; // { indent: '2' | '4' | 'tab'; sortKeys: boolean }
 *
 * Framework-free: safe to import from logic.ts for the option types.
 */

export type FieldValue = string | number | boolean;

type FieldBase = {
  label: string;
  /** One short sentence shown under the control. */
  help?: string;
  /** Show the field only when this returns true for the current values. */
  when?: (values: Record<string, FieldValue>) => boolean;
};

export type ToggleField = FieldBase & { kind: 'toggle'; default: boolean };

export type SelectField<V extends string = string> = FieldBase & {
  kind: 'select';
  default: V;
  options: readonly { value: V; label: string; disabled?: boolean }[];
  /** `segmented` shows every choice as a button row; best for 2 to 5 short labels. */
  display: 'menu' | 'segmented';
};

export type NumberField = FieldBase & {
  kind: 'number';
  default: number;
  min?: number;
  max?: number;
  step?: number;
  /** Shown after the value: "px", "%", "years". */
  unit?: string;
  display: 'input' | 'slider';
};

export type TextField = FieldBase & {
  kind: 'text';
  default: string;
  placeholder?: string;
  multiline?: boolean;
  /** Monospace, no spellcheck or autocorrect: for code, patterns, keys. */
  mono?: boolean;
  maxLength?: number;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'url' | 'email';
};

export type ColorField = FieldBase & { kind: 'color'; default: string };

export type Field = ToggleField | SelectField | NumberField | TextField | ColorField;
export type Fields = Record<string, Field>;

type ValueOf<F> = F extends ToggleField
  ? boolean
  : F extends NumberField
    ? number
    : F extends SelectField<infer V>
      ? V
      : string;

/** The values object a set of fields produces. */
export type FieldValues<F extends Fields> = { -readonly [K in keyof F]: ValueOf<F[K]> };

type Extra = Pick<FieldBase, 'help' | 'when'>;

export const field = {
  toggle(label: string, initial = false, extra: Extra = {}): ToggleField {
    return { kind: 'toggle', label, default: initial, ...extra };
  },

  /** A dropdown. `options` maps each value to its label. */
  select<const O extends Record<string, string>>(
    label: string,
    options: O,
    initial: keyof O & string,
    extra: Extra = {},
  ): SelectField<keyof O & string> {
    return {
      kind: 'select',
      label,
      default: initial,
      options: Object.entries(options).map(([value, text]) => ({
        value: value as keyof O & string,
        label: text,
      })),
      display: 'menu',
      ...extra,
    };
  },

  /** Like `select`, drawn as a row of buttons. */
  segmented<const O extends Record<string, string>>(
    label: string,
    options: O,
    initial: keyof O & string,
    extra: Extra = {},
  ): SelectField<keyof O & string> {
    return { ...field.select(label, options, initial, extra), display: 'segmented' };
  },

  number(
    label: string,
    initial: number,
    extra: Extra & Pick<NumberField, 'min' | 'max' | 'step' | 'unit'> = {},
  ): NumberField {
    return { kind: 'number', label, default: initial, display: 'input', ...extra };
  },

  slider(
    label: string,
    initial: number,
    range: { min: number; max: number; step?: number; unit?: string },
    extra: Extra = {},
  ): NumberField {
    return { kind: 'number', label, default: initial, display: 'slider', ...range, ...extra };
  },

  text(
    label: string,
    initial = '',
    extra: Extra &
      Pick<TextField, 'placeholder' | 'multiline' | 'mono' | 'maxLength' | 'inputMode'> = {},
  ): TextField {
    return { kind: 'text', label, default: initial, ...extra };
  },

  color(label: string, initial: string, extra: Extra = {}): ColorField {
    return { kind: 'color', label, default: initial, ...extra };
  },
};

export function defaultValues<F extends Fields>(fields: F): FieldValues<F> {
  const values: Record<string, FieldValue> = {};
  for (const [key, definition] of Object.entries(fields)) values[key] = definition.default;
  return values as FieldValues<F>;
}

/** Forces a raw value into the field's type and range. Never throws. */
export function coerceValue(definition: Field, raw: unknown): FieldValue {
  switch (definition.kind) {
    case 'toggle':
      if (typeof raw === 'boolean') return raw;
      if (raw === '1' || raw === 'true') return true;
      if (raw === '0' || raw === 'false') return false;
      return definition.default;
    case 'number': {
      const parsed = typeof raw === 'number' ? raw : Number.parseFloat(String(raw ?? ''));
      if (!Number.isFinite(parsed)) return definition.default;
      let value = parsed;
      if (definition.min !== undefined) value = Math.max(definition.min, value);
      if (definition.max !== undefined) value = Math.min(definition.max, value);
      return value;
    }
    case 'select': {
      const value = String(raw ?? '');
      return definition.options.some((option) => option.value === value)
        ? value
        : definition.default;
    }
    case 'color': {
      const value = String(raw ?? '').trim();
      return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : definition.default;
    }
    case 'text': {
      const value = typeof raw === 'string' ? raw : definition.default;
      return definition.maxLength ? value.slice(0, definition.maxLength) : value;
    }
  }
}

/**
 * A copy of a choice field that offers only the options `keep` accepts, starting at `initial`
 * when that is kept, else at the field's own default when that is, else at the first kept option.
 * For choices that depend on the browser, such as the image formats it can write. When nothing
 * would be kept the field is returned as it is.
 */
export function narrowSelect<V extends string>(
  definition: SelectField<V>,
  keep: (value: V) => boolean,
  initial?: V,
): SelectField<V> {
  const options = definition.options.filter((option) => keep(option.value));
  const first = options[0];
  if (!first) return definition;
  const has = (value: V | undefined) =>
    value !== undefined && options.some((option) => option.value === value);
  const start = has(initial) ? initial : has(definition.default) ? definition.default : first.value;
  return { ...definition, options, default: start as V };
}

/**
 * The values a set of fields starts from: each field's default, overridden by
 * `initial` where it names a field. Initial values are forced into the field's
 * type and range, and names that are not fields are ignored, so a preset or a
 * caller can never put a form into a state its controls could not produce.
 */
export function startingValues<F extends Fields>(
  fields: F,
  initial?: Readonly<Record<string, unknown>> | null,
): FieldValues<F> {
  const values: Record<string, FieldValue> = {};
  for (const [key, definition] of Object.entries(fields)) {
    const given = initial?.[key];
    values[key] = given === undefined ? definition.default : coerceValue(definition, given);
  }
  return values as FieldValues<F>;
}

/**
 * Values as URL parameters, leaving out anything still at its starting value
 * so links stay short. `base` is what the form starts from: the defaults, or a
 * preset's values on a preset route. Pair with `parseValues` and the same
 * `base`.
 */
export function serializeValues<F extends Fields>(
  fields: F,
  values: FieldValues<F>,
  base: FieldValues<F> = defaultValues(fields),
): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(fields)) {
    const value = (values as Record<string, FieldValue>)[key];
    if (value === undefined || value === (base as Record<string, FieldValue>)[key]) continue;
    params.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return params;
}

/** Reads values from URL parameters, falling back to `base` field by field. */
export function parseValues<F extends Fields>(
  fields: F,
  params: URLSearchParams,
  base: FieldValues<F> = defaultValues(fields),
): FieldValues<F> {
  const values: Record<string, FieldValue> = {};
  for (const [key, definition] of Object.entries(fields)) {
    const raw = params.get(key);
    values[key] =
      raw === null
        ? ((base as Record<string, FieldValue>)[key] ?? definition.default)
        : coerceValue(definition, raw);
  }
  return values as FieldValues<F>;
}

export function isVisible(definition: Field, values: Record<string, FieldValue>): boolean {
  return definition.when ? definition.when(values) : true;
}
