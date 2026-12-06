import { describe, expect, it } from 'vitest';
import type { FormField, FormFieldValue, PdfForm } from '@/engines/pdf-form';
import {
  changedFills,
  emptyRequired,
  fieldHint,
  fieldLabel,
  fillableFields,
  filledName,
  hasProblems,
  startingEdits,
  valueProblem,
} from './logic';

function field(overrides: Partial<FormField>): FormField {
  return {
    name: 'field',
    kind: 'text',
    value: '',
    defaultValue: null,
    options: [],
    flags: [],
    maxLength: null,
    pages: [1],
    tooltip: null,
    ...overrides,
  };
}

const form: PdfForm = {
  pageCount: 2,
  xfa: false,
  needAppearances: false,
  truncated: false,
  fields: [
    field({ name: 'name', flags: ['required'], maxLength: 10, tooltip: 'Full name' }),
    field({ name: 'agree', kind: 'checkbox', value: false, flags: ['required'] }),
    field({ name: 'size', kind: 'radio', value: 'M', options: ['S', 'M', 'L'] }),
    field({ name: 'toppings', kind: 'list', value: [], options: ['A', 'B'] }),
    field({ name: 'locked', value: 'Fixed', flags: ['readOnly'], pages: [2] }),
    field({ name: 'submit', kind: 'button', value: null }),
    field({ name: 'sign', kind: 'signature', value: null }),
    field({ name: '__proto__', value: 'odd', pages: [] }),
  ],
};

function edited(changes: [string, FormFieldValue][]): Map<string, FormFieldValue> {
  const edits = startingEdits(form);
  for (const [name, value] of changes) edits.set(name, value);
  return edits;
}

describe('fillableFields', () => {
  it('leaves out buttons and signatures', () => {
    expect(fillableFields(form).map((f) => f.name)).toEqual([
      'name',
      'agree',
      'size',
      'toppings',
      'locked',
      '__proto__',
    ]);
  });
});

describe('changedFills', () => {
  it('is empty until something changes', () => {
    expect(changedFills(form, startingEdits(form))).toEqual([]);
  });

  it('returns only what changed, including a field called __proto__', () => {
    const fills = changedFills(
      form,
      edited([
        ['name', 'Zoë 😀'],
        ['agree', true],
        ['size', 'M'],
        ['toppings', ['B']],
        ['__proto__', 'new'],
      ]),
    );
    expect(fills).toEqual([
      { name: 'name', value: 'Zoë 😀' },
      { name: 'agree', value: true },
      { name: 'toppings', value: ['B'] },
      { name: '__proto__', value: 'new' },
    ]);
  });

  it('never writes a read-only field', () => {
    expect(changedFills(form, edited([['locked', 'Changed']]))).toEqual([]);
  });

  it('treats a cleared choice and an empty text as the same nothing', () => {
    const blank = { ...form, fields: [field({ name: 'note', value: '' })] };
    const edits = new Map<string, FormFieldValue>([['note', null]]);
    expect(changedFills(blank, edits)).toEqual([]);
    expect(changedFills(form, edited([['size', null]]))).toEqual([{ name: 'size', value: null }]);
  });

  it('notices a list that changed order or length', () => {
    const listForm = {
      ...form,
      fields: [field({ name: 'l', kind: 'list', value: ['A', 'B'], options: ['A', 'B'] })],
    };
    expect(changedFills(listForm, new Map([['l', ['A', 'B']]]))).toEqual([]);
    expect(changedFills(listForm, new Map([['l', ['A']]]))).toHaveLength(1);
  });
});

describe('problems', () => {
  it('holds text to the field’s limit, in UTF-16 units', () => {
    const name = form.fields[0]!;
    expect(valueProblem(name, 'x'.repeat(10))).toBeNull();
    expect(valueProblem(name, 'x'.repeat(11))).toBe('At most 10 characters.');
    expect(valueProblem(name, '😀'.repeat(6))).toBe('At most 10 characters.');
    expect(valueProblem(form.fields[1]!, true)).toBeNull();
    expect(hasProblems(form, edited([['name', 'x'.repeat(11)]]))).toBe(true);
    expect(hasProblems(form, startingEdits(form))).toBe(false);
  });

  it('counts required fields still empty', () => {
    expect(emptyRequired(form, startingEdits(form))).toBe(2);
    expect(emptyRequired(form, edited([['name', '   ']]))).toBe(2);
    expect(
      emptyRequired(
        form,
        edited([
          ['name', 'Ada'],
          ['agree', true],
        ]),
      ),
    ).toBe(0);
  });
});

describe('labels', () => {
  it('prefers the description and says where the field is', () => {
    expect(fieldLabel(form.fields[0]!)).toBe('Full name (required)');
    expect(fieldHint(form.fields[0]!)).toBe('Page 1, field “name”');
    expect(fieldLabel(form.fields[2]!)).toBe('size');
    expect(fieldHint(field({ pages: [1, 2, 3, 5] }))).toBe('Page 1–3, 5');
    expect(fieldHint(form.fields[7]!)).toBe('Not shown on any page');
  });
});

describe('filledName', () => {
  it('marks the copy', () => {
    expect(filledName('Tax form.pdf', false)).toBe('Tax form-filled.pdf');
    expect(filledName('Tax form.PDF', true)).toBe('Tax form-flattened.pdf');
    expect(filledName('scan', false)).toBe('scan-filled.pdf');
    expect(filledName('', false)).toBe('form-filled.pdf');
  });
});
