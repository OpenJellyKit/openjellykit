import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** A number in [0, 1). Injectable so tests are deterministic; placeholder text needs no secure randomness. */
export type Random = () => number;

// The opening of the traditional placeholder passage, itself a scrambled line of
// Cicero (De finibus, 45 BC), in the public domain.
const CLASSIC_WORDS = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit', 'sed', 'do',
  'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore', 'magna', 'aliqua',
]; // prettier-ignore

// Pseudo-Latin vocabulary for the rest. Short words appear more than once so the
// text has the rhythm of real prose rather than a parade of long words.
const VOCABULARY = [
  ...CLASSIC_WORDS,
  'enim', 'ad', 'minim', 'veniam', 'quis', 'nostrud', 'exercitation', 'ullamco', 'laboris',
  'nisi', 'aliquip', 'ex', 'ea', 'commodo', 'consequat', 'duis', 'aute', 'irure', 'in',
  'reprehenderit', 'voluptate', 'velit', 'esse', 'cillum', 'eu', 'fugiat', 'nulla', 'pariatur',
  'excepteur', 'sint', 'occaecat', 'cupidatat', 'non', 'proident', 'sunt', 'culpa', 'qui',
  'officia', 'deserunt', 'mollit', 'anim', 'id', 'est', 'laborum', 'porta', 'vitae', 'massa',
  'nec', 'tellus', 'mauris', 'semper', 'felis', 'vel', 'turpis', 'cursus', 'risus', 'arcu',
  'ac', 'at', 'et', 'in', 'ut', 'sed', 'non', 'quam', 'nibh', 'odio', 'proin', 'lacus',
]; // prettier-ignore

const MAX: Record<Options['unit'], number> = {
  paragraphs: 100,
  sentences: 1000,
  words: 5000,
  list: 500,
};

function between(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick(random: Random): string {
  return VOCABULARY[Math.floor(random() * VOCABULARY.length)] ?? 'lorem';
}

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Words that never repeat the word just before them. */
function words(random: Random, count: number): string[] {
  const out: string[] = [];
  while (out.length < count) {
    const word = pick(random);
    if (word !== out[out.length - 1]) out.push(word);
  }
  return out;
}

function sentence(random: Random): string {
  const list = words(random, between(random, 6, 14));
  // Longer sentences get a comma, as prose would.
  if (list.length > 8) {
    const at = between(random, 3, list.length - 3);
    list[at] = `${list[at] ?? ''},`;
  }
  return `${capitalise(list.join(' '))}.`;
}

function paragraph(random: Random, classic: boolean): string {
  const count = between(random, 4, 7);
  const sentences = Array.from({ length: count }, () => sentence(random));
  if (classic) sentences[0] = s.classicSentence;
  return sentences.join(' ');
}

function listItem(random: Random): string {
  return capitalise(words(random, between(random, 2, 6)).join(' '));
}

export type LoremBlock = { kind: 'paragraph' | 'item'; text: string };

/** The text as blocks (paragraphs or list items), before it is written in a format. */
export function generateBlocks(options: Options, random: Random = Math.random): LoremBlock[] {
  const count = Math.floor(options.count);
  if (!Number.isFinite(count) || count < 1) throw new ToolError(s.tooFew);
  const max = MAX[options.unit];
  if (count > max) throw new ToolError(s.tooMany(max));

  switch (options.unit) {
    case 'paragraphs':
      return Array.from({ length: count }, (_, i) => ({
        kind: 'paragraph' as const,
        text: paragraph(random, options.classic && i === 0),
      }));
    case 'sentences': {
      const list = Array.from({ length: count }, () => sentence(random));
      if (options.classic) list[0] = s.classicSentence;
      return [{ kind: 'paragraph', text: list.join(' ') }];
    }
    case 'words': {
      const list = words(random, count);
      if (options.classic) {
        CLASSIC_WORDS.slice(0, count).forEach((word, i) => {
          list[i] = word;
        });
      }
      return [{ kind: 'paragraph', text: `${capitalise(list.join(' '))}.` }];
    }
    case 'list': {
      const list = Array.from({ length: count }, () => listItem(random));
      if (options.classic) list[0] = s.classicItem;
      return list.map((text) => ({ kind: 'item' as const, text }));
    }
  }
}

/** Writes the blocks as plain text, HTML or Markdown. The words never contain markup characters. */
export function formatBlocks(blocks: readonly LoremBlock[], format: Options['format']): string {
  const items = blocks.every((block) => block.kind === 'item');
  if (format === 'html') {
    if (items)
      return code`<ul>\n${blocks.map((b) => code`  <li>${b.text}</li>`).join('\n')}\n</ul>`;
    return blocks.map((b) => code`<p>${b.text}</p>`).join('\n');
  }
  if (items)
    return blocks.map((b) => (format === 'markdown' ? code`- ${b.text}` : b.text)).join('\n');
  return blocks.map((b) => b.text).join('\n\n');
}

export function generateLorem(options: Options, random: Random = Math.random): string {
  return formatBlocks(generateBlocks(options, random), options.format);
}

/** Word and character counts of the text itself, markup excluded. */
export function measure(blocks: readonly LoremBlock[]): { words: number; characters: number } {
  const text = blocks.map((block) => block.text).join(' ');
  return {
    words: text.split(/\s+/).filter(Boolean).length,
    characters: blocks.reduce((sum, block) => sum + block.text.length, 0),
  };
}
