import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** Letters that Unicode decomposition does not reduce to plain Latin. */
const FOLD: Record<string, string> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  đ: 'd',
  Đ: 'D',
  ł: 'l',
  Ł: 'L',
  þ: 'th',
  Þ: 'TH',
  ð: 'd',
  Ð: 'D',
  ı: 'i',
};

export type Slug = { words: string[]; dropped: boolean };

/** Splits text into plain Latin words, folding accents and noting what had to go. */
export function slugWords(text: string): Slug {
  const folded = text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[ßẞæÆœŒøØđĐłŁþÞðÐı]/g, (letter) => FOLD[letter] ?? '');
  const words = folded.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const dropped = /[^\x20-\x7E\s]/.test(folded.replace(/[A-Za-z0-9]/g, ''));
  return { words, dropped };
}

/**
 * The rules of `git check-ref-format --branch` for one name. The names this
 * tool builds are always valid; the check guards the tests and any future
 * change to the alphabet.
 */
export function isValidBranchName(name: string): boolean {
  if (name === '' || name === '@' || name.startsWith('-')) return false;
  if (/[\x00-\x20\x7F~^:?*[\\]/.test(name)) return false;
  if (name.includes('..') || name.includes('@{') || name.includes('//')) return false;
  if (name.startsWith('/') || name.endsWith('/') || name.endsWith('.')) return false;
  return name
    .split('/')
    .every((part) => part !== '' && !part.startsWith('.') && !part.endsWith('.lock'));
}

export type Branch = {
  name: string;
  shortened: { from: number; to: number } | null;
  dropped: boolean;
};

export function buildBranchName(inputs: Inputs): Branch {
  if (inputs.ticket.trim() === '' && inputs.description.trim() === '') {
    throw new ToolError(s.needSomething);
  }
  const sep = inputs.separator;
  const ticket = slugWords(inputs.ticket);
  const description = slugWords(inputs.description);
  const ticketText = ticket.words.join('-');
  const ticketPart = inputs.lowercase ? ticketText.toLowerCase() : ticketText;
  const words = description.words.map((word) => word.toLowerCase());
  const dropped = ticket.dropped || description.dropped;
  if (ticketPart === '' && words.length === 0) throw new ToolError(s.nothingUsable);

  const prefix = inputs.type === 'none' ? '' : `${inputs.type}/`;
  const head = prefix + ticketPart;
  const max = Math.floor(inputs.maxLength);
  const joiner = ticketPart === '' ? '' : sep;
  const minimum = head.length + (words.length > 0 ? joiner.length + 1 : 0);
  if (minimum > max) throw new ToolError(s.tooShort(minimum));

  const full = words.join(sep);
  if (words.length === 0) return { name: head, shortened: null, dropped };

  const room = max - head.length - joiner.length;
  let kept = full;
  if (full.length > room) {
    kept = '';
    for (const word of words) {
      const next = kept === '' ? word : `${kept}${sep}${word}`;
      if (next.length > room) break;
      kept = next;
    }
    if (kept === '') kept = (words[0] ?? '').slice(0, room);
  }
  return {
    name: head + joiner + kept,
    shortened: kept.length < full.length ? { from: full.length, to: kept.length } : null,
    dropped,
  };
}

export function branchReadout(inputs: Inputs): Readout {
  const branch = buildBranchName(inputs);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.name, value: branch.name },
        { label: s.length, value: s.lengthValue(branch.name.length, inputs.maxLength) },
      ],
    },
    {
      kind: 'rows',
      rows: [
        { label: s.name, value: branch.name, mono: true, copy: true },
        {
          label: s.createCommand,
          value: code`git switch -c ${branch.name}`,
          mono: true,
          copy: true,
        },
        {
          label: s.pushCommand,
          value: code`git push -u origin ${branch.name}`,
          mono: true,
          copy: true,
        },
      ],
    },
  ];
  if (branch.shortened) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.shortened(branch.shortened.from, branch.shortened.to),
    });
  }
  if (branch.dropped) sections.push({ kind: 'note', tone: 'warn', text: s.dropped });
  return { summary: { tone: 'ok', text: s.ready }, sections };
}
