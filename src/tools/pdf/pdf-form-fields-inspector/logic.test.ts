import { describe, expect, it } from 'vitest';
import type { FormField, PdfForm } from '@/engines/pdf-form';
import { describeValue, exportBaseName, formCsv, formJson, formReadout } from './logic';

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
  pageCount: 3,
  xfa: false,
  needAppearances: false,
  truncated: false,
  fields: [
    field({
      name: 'applicant.name',
      value: 'Zoë Ōkubo 😀',
      flags: ['required'],
      maxLength: 40,
      tooltip: 'Full name',
    }),
    field({ name: 'agree', kind: 'checkbox', value: true, defaultValue: false, pages: [2] }),
    field({
      name: 'size',
      kind: 'radio',
      value: null,
      options: ['S', 'M', 'L'],
      flags: ['required', 'noToggleToOff'],
      pages: [1, 2, 3],
    }),
    field({
      name: 'toppings',
      kind: 'list',
      value: ['Basil', 'Olives'],
      options: ['Basil', 'Olives'],
    }),
    field({ name: 'formula', value: '=SUM(A1:A2)', pages: [] }),
  ],
};

describe('describeValue', () => {
  it('reads each shape', () => {
    expect(describeValue('', 'text')).toBe('Empty');
    expect(describeValue('Hi', 'text')).toBe('Hi');
    expect(describeValue(true, 'checkbox')).toBe('Checked');
    expect(describeValue(false, 'checkbox')).toBe('Not checked');
    expect(describeValue(null, 'radio')).toBe('–');
    expect(describeValue([], 'list')).toBe('Empty');
    expect(describeValue(['a', 'b'], 'list')).toBe('a, b');
  });
});

describe('formReadout', () => {
  it('summarises and tabulates the fields', () => {
    const readout = formReadout(form);
    expect(readout.summary).toEqual({ tone: 'ok', text: '5 form fields, 2 required.' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['applicant.name', 'Text', 'Zoë Ōkubo 😀', '–', 'Required, Max 40 characters', '1'],
      ['agree', 'Checkbox', 'Checked', 'Not checked', '–', '2'],
      ['size', 'Radio group', '–', '–', 'Required, Always one on', '1–3'],
      ['toppings', 'List box', 'Basil, Olives', '–', '–', '1'],
      ['formula', 'Text', '=SUM(A1:A2)', '–', '–', 'None'],
    ]);
    const stats = readout.sections.find((section) => section.kind === 'stats');
    expect(stats?.kind === 'stats' && stats.stats).toEqual([
      { label: 'Text', value: '2' },
      { label: 'Checkbox', value: '1' },
      { label: 'Radio group', value: '1' },
      { label: 'List box', value: '1' },
    ]);
  });

  it('says what is unusual', () => {
    const notes = formReadout({ ...form, xfa: true, truncated: true, needAppearances: true })
      .sections.filter((section) => section.kind === 'note')
      .map((section) => (section.kind === 'note' ? section.text : ''));
    expect(notes).toHaveLength(3);
    expect(notes[1]).toBe('The form has more fields than this tool lists; the first 5 are shown.');
  });

  it('explains an empty form and an XFA-only one', () => {
    const empty = { ...form, fields: [] };
    expect(formReadout(empty).summary?.text).toBe('This PDF has no fillable form fields.');
    expect(formReadout({ ...empty, xfa: true }).summary?.text).toMatch(/XFA form/);
  });

  it('says one field, not one fields', () => {
    expect(formReadout({ ...form, fields: [field({})] }).summary?.text).toBe('1 form field.');
  });
});

describe('exports', () => {
  it('writes JSON with every fact', () => {
    const json = JSON.parse(formJson(form, 'Form.pdf')) as Record<string, unknown>;
    expect(json.file).toBe('Form.pdf');
    expect(json.pageCount).toBe(3);
    expect(json.fields).toEqual(form.fields);
  });

  it('keeps a field called __proto__ in JSON', () => {
    const odd = { ...form, fields: [field({ name: '__proto__' })] };
    const json = JSON.parse(formJson(odd, 'x.pdf')) as { fields: FormField[] };
    expect(json.fields[0]?.name).toBe('__proto__');
  });

  it('writes CSV with stable ids and neutralised formulas', async () => {
    const lines = (await formCsv(form)).trimEnd().split(/\r?\n/);
    expect(lines[0]).toBe('name,type,value,default,options,flags,maxLength,pages,tooltip');
    expect(lines[1]).toBe('applicant.name,text,Zoë Ōkubo 😀,,,required,40,1,Full name');
    expect(lines[2]).toBe('agree,checkbox,true,false,,,,2,');
    expect(lines[3]).toBe('size,radio,,,S; M; L,required noToggleToOff,,1; 2; 3,');
    expect(lines[4]).toBe('toppings,list,Basil; Olives,,Basil; Olives,,,1,');
    expect(lines[5]).toBe("formula,text,'=SUM(A1:A2),,,,,,");
  });

  it('names the files after the PDF', () => {
    expect(exportBaseName('Tax Form.PDF')).toBe('Tax Form-fields');
    expect(exportBaseName('.pdf')).toBe('form-fields');
  });
});
