import { htmlToMarkdown } from '@/engines/html-markdown';
import { escapeHtml } from '@/engines/markdown';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** What was pasted: the clipboard's HTML when it had any, otherwise its plain text. */
export type Pasted = { kind: 'html'; html: string } | { kind: 'text'; text: string };

export type Conversion = { markdown: string; notes: string[] };

/** Plain text as paragraphs: a blank line separates them, a single line break stays a break. */
export function plainTextToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((block) => block.trim())
    .filter((block) => block !== '')
    .map((block) => code`<p>${block.split('\n').map(escapeHtml).join('<br>')}</p>`)
    .join('');
}

export async function convertPasted(
  pasted: Pasted,
  options: Options,
  signal?: AbortSignal,
): Promise<Conversion> {
  const html = pasted.kind === 'html' ? pasted.html : plainTextToHtml(pasted.text);
  const result = await htmlToMarkdown(
    html,
    { ...options, codeBlock: 'fenced', tidy: pasted.kind === 'html' },
    signal,
  );
  const notes: string[] = [];
  if (pasted.kind === 'text' && pasted.text.trim()) notes.push(s.plainOnly);
  if (result.removed > 0) notes.push(s.removed);
  if (result.localImages > 0) notes.push(s.localImages(result.localImages));
  return { markdown: result.markdown, notes };
}
