import { describe, expect, it } from 'vitest';
import { field, type Fields } from './fields';
import type { Readout } from './readout';
import { calculationSummary, inputLines, readoutText } from './summary';

const fields = {
  amount: field.number('Loan amount', 250000, { min: 0 }),
  years: field.number('Term', 25, { unit: 'years' }),
  kind: field.select('Repayment', { level: 'Level payments', interest: 'Interest only' }, 'level'),
  extra: field.toggle('Overpay each month'),
  overpay: field.number('Overpayment', 100, {}),
  note: field.text('Note'),
  tint: field.color('Chart color', '#0b7c78'),
} satisfies Fields;
fields.overpay.when = (values) => values.extra === true;

const values = {
  amount: 250000,
  years: 25,
  kind: 'interest',
  extra: false,
  overpay: 100,
  note: '  ',
  tint: '#0b7c78',
};

const readout: Readout = {
  summary: { tone: 'ok', text: 'Paid off in 25 years' },
  sections: [
    {
      kind: 'stats',
      stats: [
        { label: 'Monthly payment', value: '1,199.10' },
        { label: 'Total interest', value: '109,730.00', hint: '44% of the loan' },
      ],
    },
    { kind: 'rows', title: 'Details', rows: [{ label: 'Last payment', value: 'May 2051' }] },
    { kind: 'code', title: 'Formula', text: 'P * r / (1 - (1 + r)^-n)' },
    {
      kind: 'table',
      title: 'Year by year',
      columns: ['Year', 'Balance'],
      rows: [['1', '245,207']],
    },
    { kind: 'segments', segments: [{ text: 'same ' }, { text: 'new', tone: 'add' }] },
    { kind: 'note', tone: 'warn', text: 'Rates can change.' },
  ],
};

describe('inputLines', () => {
  it('words each value as the form does, and leaves out hidden and empty fields', () => {
    expect(inputLines(fields, values)).toEqual([
      { label: 'Loan amount', value: '250000' },
      { label: 'Term', value: '25 years' },
      { label: 'Repayment', value: 'Interest only' },
      { label: 'Overpay each month', value: 'No' },
      { label: 'Chart color', value: '#0b7c78' },
    ]);
  });

  it('shows a field once its condition holds', () => {
    const lines = inputLines(fields, { ...values, extra: true });
    expect(lines).toContainEqual({ label: 'Overpay each month', value: 'Yes' });
    expect(lines).toContainEqual({ label: 'Overpayment', value: '100' });
  });

  it('copes with a value the fields do not know', () => {
    expect(inputLines({ kind: fields.kind }, { kind: 'gone' })).toEqual([
      { label: 'Repayment', value: 'gone' },
    ]);
    expect(inputLines({ kind: fields.kind }, {})).toEqual([]);
  });
});

describe('readoutText', () => {
  it('writes every section under its title, with a blank line between sections', () => {
    expect(readoutText(readout)).toBe(
      [
        'Paid off in 25 years',
        'Monthly payment: 1,199.10\nTotal interest: 109,730.00 (44% of the loan)',
        'Details\nLast payment: May 2051',
        'Formula\nP * r / (1 - (1 + r)^-n)',
        'Year by year\nYear\tBalance\n1\t245,207',
        'same new',
        'Rates can change.',
      ].join('\n\n'),
    );
  });

  it('leaves tables out when asked to', () => {
    const text = readoutText(readout, { tables: false });
    expect(text).not.toContain('Year by year');
    expect(text).toContain('Monthly payment: 1,199.10');
  });

  it('is empty for an empty readout', () => {
    expect(readoutText({ sections: [] })).toBe('');
  });
});

describe('calculationSummary', () => {
  it('gives the tool, the inputs, the figures and then the link', () => {
    const text = calculationSummary({
      title: 'Loan Calculator',
      inputs: inputLines(fields, values),
      readout: { sections: readout.sections.slice(0, 1) },
      link: 'https://example.test/business/loan-calculator/#amount=250000',
    });
    expect(text).toBe(
      [
        'Loan Calculator',
        'Inputs\nLoan amount: 250000\nTerm: 25 years\nRepayment: Interest only\nOverpay each month: No\nChart color: #0b7c78',
        'Monthly payment: 1,199.10\nTotal interest: 109,730.00 (44% of the loan)',
        'https://example.test/business/loan-calculator/#amount=250000',
      ].join('\n\n'),
    );
  });

  it('has no link when it is given none, and no table', () => {
    const text = calculationSummary({ inputs: [], readout });
    expect(text.startsWith('Paid off in 25 years')).toBe(true);
    expect(text).not.toContain('http');
    expect(text).not.toContain('245,207');
  });
});
