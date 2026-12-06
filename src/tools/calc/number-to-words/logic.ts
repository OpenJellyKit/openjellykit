import { numberToWords } from '@/engines/number-words';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export function applyCase(words: string, letterCase: Inputs['letterCase']): string {
  if (letterCase === 'upper') return words.toUpperCase();
  if (letterCase === 'sentence') return words.charAt(0).toUpperCase() + words.slice(1);
  return words;
}

export function spell(inputs: Inputs): string {
  const words = numberToWords(inputs.number, {
    ordinal: inputs.form === 'ordinal',
    and: inputs.style === 'uk',
  });
  return applyCase(words, inputs.letterCase);
}

export function calculate(inputs: Inputs): Readout {
  const words = spell(inputs);
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      title: s.inWords,
      rows: [
        { label: s.spelledOut, value: words, copy: true },
        { label: s.wordCount, value: String(words.split(' ').length), mono: true },
      ],
    },
  ];
  if (inputs.form === 'cardinal' && inputs.number.includes('.')) {
    sections.push({ kind: 'note', tone: 'info', text: s.decimalsNote });
  }
  return { sections };
}
