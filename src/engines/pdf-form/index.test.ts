import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { fillPdfForm, flagNames, readPdfForm, unencodable, type FormField } from './index';

/** A two-page form with one field of every kind. */
async function makeForm(options: { xfa?: boolean } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const first = pdf.addPage([595, 842]);
  const second = pdf.addPage([595, 842]);
  const form = pdf.getForm();

  const name = form.createTextField('applicant.name');
  name.setMaxLength(20);
  name.addToPage(first, { x: 50, y: 700, width: 200, height: 20 });
  name.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText('Your full name'));
  name.enableRequired();

  const notes = form.createTextField('notes');
  notes.enableMultiline();
  notes.setText('Pre-filled');
  notes.acroField.dict.set(PDFName.of('DV'), PDFString.of('Pre-filled'));
  notes.addToPage(second, { x: 50, y: 600, width: 300, height: 80 });

  const agree = form.createCheckBox('agree');
  agree.addToPage(first, { x: 50, y: 650, width: 15, height: 15 });

  const size = form.createRadioGroup('size');
  for (const [index, option] of ['small', 'medium', 'large'].entries()) {
    size.addOptionToPage(option, first, { x: 50 + index * 30, y: 600, width: 15, height: 15 });
  }
  size.select('medium');
  size.acroField.dict.set(PDFName.of('DV'), PDFName.of('medium'));

  const country = form.createDropdown('country');
  country.addOptions(['France', 'Japan', 'Peru']);
  country.addToPage(first, { x: 50, y: 550, width: 150, height: 20 });

  const toppings = form.createOptionList('toppings');
  toppings.addOptions(['Basil', 'Olives', 'Peppers']);
  toppings.enableMultiselect();
  toppings.addToPage(second, { x: 50, y: 400, width: 150, height: 60 });

  const locked = form.createTextField('locked');
  locked.setText('Fixed');
  locked.enableReadOnly();
  locked.addToPage(second, { x: 50, y: 300, width: 150, height: 20 });

  const submit = form.createButton('submit');
  submit.addToPage('Send', second, { x: 50, y: 200, width: 80, height: 24 });

  const bytes = await pdf.save();
  if (!options.xfa) return bytes;
  const withXfa = await PDFDocument.load(bytes);
  withXfa.catalog.getAcroForm()?.dict.set(PDFName.of('XFA'), withXfa.context.obj([]));
  return withXfa.save({ updateFieldAppearances: false });
}

function byName(fields: FormField[]): Map<string, FormField> {
  return new Map(fields.map((field) => [field.name, field]));
}

describe('flagNames', () => {
  it('names the bits for each kind of field', () => {
    expect(flagNames(0, 'text')).toEqual([]);
    expect(flagNames(1 | 2 | 4, 'text')).toEqual(['readOnly', 'required', 'noExport']);
    expect(flagNames((2 ** 12) | (2 ** 24), 'text')).toEqual(['multiline', 'comb']);
    expect(flagNames((2 ** 18) | (2 ** 21), 'dropdown')).toEqual(['editable', 'multiSelect']);
    expect(flagNames((2 ** 14) | (2 ** 15), 'radio')).toEqual(['noToggleToOff']);
    // Bit 13 means multiline only in a text field.
    expect(flagNames(2 ** 12, 'checkbox')).toEqual([]);
    expect(flagNames(2 ** 31 - 1, 'button')).toEqual(['readOnly', 'required', 'noExport']);
  });
});

describe('readPdfForm', () => {
  it('lists every field with its facts', async () => {
    const form = await readPdfForm(await makeForm());
    expect(form.pageCount).toBe(2);
    expect(form.xfa).toBe(false);
    expect(form.truncated).toBe(false);
    expect(form.fields.map((field) => field.name)).toEqual([
      'applicant.name',
      'notes',
      'agree',
      'size',
      'country',
      'toppings',
      'locked',
      'submit',
    ]);
    const fields = byName(form.fields);
    expect(fields.get('applicant.name')).toEqual({
      name: 'applicant.name',
      kind: 'text',
      value: '',
      defaultValue: null,
      options: [],
      flags: ['required'],
      maxLength: 20,
      pages: [1],
      tooltip: 'Your full name',
    });
    expect(fields.get('notes')).toMatchObject({
      value: 'Pre-filled',
      defaultValue: 'Pre-filled',
      flags: ['multiline'],
      pages: [2],
    });
    expect(fields.get('agree')).toMatchObject({ kind: 'checkbox', value: false, pages: [1] });
    expect(fields.get('size')).toMatchObject({
      kind: 'radio',
      value: 'medium',
      defaultValue: 'medium',
      options: ['small', 'medium', 'large'],
    });
    expect(fields.get('country')).toMatchObject({
      kind: 'dropdown',
      value: null,
      options: ['France', 'Japan', 'Peru'],
    });
    expect(fields.get('toppings')).toMatchObject({
      kind: 'list',
      value: [],
      flags: ['multiSelect'],
    });
    expect(fields.get('locked')).toMatchObject({ flags: ['readOnly'], value: 'Fixed' });
    expect(fields.get('submit')).toMatchObject({ kind: 'button', value: null, pages: [2] });
  });

  it('gives an empty list for a PDF with no form', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    expect(await readPdfForm(await pdf.save())).toEqual({
      fields: [],
      pageCount: 1,
      xfa: false,
      needAppearances: false,
      truncated: false,
    });
  });

  it('reports XFA without a warning', async () => {
    const form = await readPdfForm(await makeForm({ xfa: true }));
    expect(form.xfa).toBe(true);
    expect(form.fields).toHaveLength(8);
  });

  it('refuses what is not a PDF, and encrypted files', async () => {
    const notPdf = new TextEncoder().encode('hello, world');
    await expect(readPdfForm(notPdf)).rejects.toThrow(ToolError);
    await expect(readPdfForm(notPdf)).rejects.toThrow('This file could not be read as a PDF.');
    await expect(readPdfForm(new Uint8Array())).rejects.toThrow('could not be read');

    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.context.trailerInfo.Encrypt = pdf.context.register(
      pdf.context.obj({ Filter: 'Standard', V: 2, R: 3 }),
    );
    await expect(readPdfForm(await pdf.save())).rejects.toThrow('This PDF is encrypted.');
  });

  it('handles Unicode names and values', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const field = pdf.getForm().createTextField('名前');
    field.addToPage(page, { x: 10, y: 10, width: 100, height: 20 });
    field.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('Zoë 😀'));
    const form = await readPdfForm(await pdf.save({ updateFieldAppearances: false }));
    expect(form.fields[0]).toMatchObject({ name: '名前', value: 'Zoë 😀' });
  });
});

describe('unencodable', () => {
  it('finds what Helvetica cannot draw', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    expect(unencodable(font, 'Café crème, €5\nnext line')).toEqual([]);
    expect(unencodable(font, 'Łódź 日本 😀 ł')).toEqual(['Ł', 'ź', '日', '本', '😀', 'ł']);
    expect(unencodable(font, '')).toEqual([]);
  });
});

describe('fillPdfForm', () => {
  it('fills every kind of field, and the values read back', async () => {
    const result = await fillPdfForm(
      await makeForm(),
      [
        { name: 'applicant.name', value: 'Ada Lovelace' },
        { name: 'notes', value: 'Line one\nLine two' },
        { name: 'agree', value: true },
        { name: 'size', value: 'large' },
        { name: 'country', value: 'Peru' },
        { name: 'toppings', value: ['Basil', 'Peppers'] },
      ],
      { flatten: false },
    );
    expect(result.readerDrawn).toEqual([]);
    const fields = byName((await readPdfForm(result.bytes)).fields);
    expect(fields.get('applicant.name')?.value).toBe('Ada Lovelace');
    expect(fields.get('notes')?.value).toBe('Line one\nLine two');
    expect(fields.get('agree')?.value).toBe(true);
    expect(fields.get('size')?.value).toBe('large');
    expect(fields.get('country')?.value).toBe('Peru');
    expect(fields.get('toppings')?.value).toEqual(['Basil', 'Peppers']);
    expect(fields.get('locked')?.value).toBe('Fixed');
  });

  it('clears values', async () => {
    const result = await fillPdfForm(
      await makeForm(),
      [
        { name: 'notes', value: '' },
        { name: 'size', value: null },
        { name: 'agree', value: false },
        { name: 'toppings', value: [] },
      ],
      { flatten: false },
    );
    const fields = byName((await readPdfForm(result.bytes)).fields);
    expect(fields.get('notes')?.value).toBe('');
    expect(fields.get('size')?.value).toBeNull();
    expect(fields.get('agree')?.value).toBe(false);
    expect(fields.get('toppings')?.value).toEqual([]);
  });

  it('joins lines in a single-line field', async () => {
    const result = await fillPdfForm(
      await makeForm(),
      [{ name: 'applicant.name', value: 'Ada\r\nByron' }],
      { flatten: false },
    );
    expect((await readPdfForm(result.bytes)).fields[0]?.value).toBe('Ada Byron');
  });

  it('keeps text Helvetica cannot draw for readers to draw', async () => {
    const result = await fillPdfForm(
      await makeForm(),
      [
        { name: 'applicant.name', value: 'Łucja 日本' },
        { name: 'country', value: 'Japan' },
      ],
      { flatten: false },
    );
    expect(result.readerDrawn).toEqual(['applicant.name']);
    const form = await readPdfForm(result.bytes);
    expect(form.needAppearances).toBe(true);
    expect(form.fields[0]?.value).toBe('Łucja 日本');
  });

  it('flattens the form into the pages', async () => {
    const result = await fillPdfForm(
      await makeForm(),
      [
        { name: 'applicant.name', value: 'Ada Lovelace' },
        { name: 'agree', value: true },
      ],
      { flatten: true },
    );
    const form = await readPdfForm(result.bytes);
    expect(form.fields).toEqual([]);
    expect(form.pageCount).toBe(2);
    const reopened = await PDFDocument.load(result.bytes);
    expect(reopened.getPage(0).node.Resources()?.toString()).toContain('FlatWidget');
  });

  it('flattens a form with an unsigned signature box, which has no picture', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const form = pdf.getForm();
    form.createTextField('name').addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
    const signature = pdf.context.obj({
      FT: 'Sig',
      Type: 'Annot',
      Subtype: 'Widget',
      Rect: [50, 600, 250, 640],
      F: 4,
      P: page.ref,
    });
    signature.set(PDFName.of('T'), PDFString.of('sign'));
    const ref = pdf.context.register(signature);
    page.node.addAnnot(ref);
    form.acroForm.addField(ref);
    const bytes = await pdf.save();
    expect((await readPdfForm(bytes)).fields.map((field) => field.kind)).toEqual([
      'text',
      'signature',
    ]);
    const result = await fillPdfForm(bytes, [{ name: 'name', value: 'Ada' }], { flatten: true });
    expect((await readPdfForm(result.bytes)).fields).toEqual([]);
    const reopened = await PDFDocument.load(result.bytes);
    expect(reopened.getPage(0).node.Resources()?.toString()).toContain('FlatWidget');
  });

  it('flattens an unticked checkbox that has a picture only for ticked', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const box = pdf.getForm().createCheckBox('box');
    box.addToPage(page, { x: 50, y: 50, width: 15, height: 15 });
    const normal = box.acroField.getWidgets()[0]?.getAppearances()?.normal;
    if (!(normal instanceof PDFDict)) throw new Error('expected a state dictionary');
    normal.delete(PDFName.of('Off'));
    const bytes = await pdf.save({ updateFieldAppearances: false });
    const result = await fillPdfForm(bytes, [], { flatten: true });
    expect((await readPdfForm(result.bytes)).fields).toEqual([]);
    // Ticked, the same box still draws its own picture.
    const ticked = await fillPdfForm(bytes, [{ name: 'box', value: true }], { flatten: true });
    expect((await readPdfForm(ticked.bytes)).fields).toEqual([]);
  });

  it('refuses to flatten text Helvetica cannot draw, naming the characters', async () => {
    await expect(
      fillPdfForm(await makeForm(), [{ name: 'notes', value: 'Привет' }], { flatten: true }),
    ).rejects.toThrow(
      '“notes” contains characters that cannot be drawn into the page: П р и в е т.',
    );
  });

  it('drops XFA so readers show the new values', async () => {
    const result = await fillPdfForm(
      await makeForm({ xfa: true }),
      [{ name: 'agree', value: true }],
      { flatten: false },
    );
    expect((await readPdfForm(result.bytes)).xfa).toBe(false);
  });

  it('checks every value against its field', async () => {
    const form = await makeForm();
    const fill = (name: string, value: string | string[] | boolean | null) =>
      fillPdfForm(form, [{ name, value }], { flatten: false });
    await expect(fill('nope', 'x')).rejects.toThrow('This PDF has no form field called “nope”.');
    await expect(fill('__proto__', 'x')).rejects.toThrow('no form field called “__proto__”');
    await expect(fill('applicant.name', 'x'.repeat(21))).rejects.toThrow(
      '“applicant.name” takes at most 20 characters.',
    );
    // Counted in UTF-16 units, as readers count them: an emoji takes two.
    await expect(fill('applicant.name', '😀'.repeat(10))).resolves.toBeDefined();
    await expect(fill('applicant.name', `${'😀'.repeat(10)}a`)).rejects.toThrow('at most 20');
    await expect(fill('size', 'huge')).rejects.toThrow(
      '“huge” is not one of the choices for “size”.',
    );
    await expect(fill('country', 'Spain')).rejects.toThrow('“Spain” is not one of the choices');
    await expect(fill('toppings', ['Ham'])).rejects.toThrow('“Ham” is not one of the choices');
    await expect(fill('agree', 'yes')).rejects.toThrow(
      'The value given for “agree” does not fit that kind of field.',
    );
    await expect(fill('toppings', 'Basil')).rejects.toThrow('does not fit that kind of field');
    await expect(fill('submit', 'x')).rejects.toThrow('does not fit that kind of field');
  });

  it('fills a large form', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const form = pdf.getForm();
    for (let index = 0; index < 400; index += 1) {
      form
        .createTextField(`row${index}`)
        .addToPage(page, { x: 10, y: 10 + (index % 40) * 18, width: 40, height: 16 });
    }
    const fills = Array.from({ length: 400 }, (_, index) => ({
      name: `row${index}`,
      value: `${index}`,
    }));
    const result = await fillPdfForm(await pdf.save(), fills, { flatten: false });
    const fields = (await readPdfForm(result.bytes)).fields;
    expect(fields).toHaveLength(400);
    expect(fields[399]?.value).toBe('399');
  });
});
