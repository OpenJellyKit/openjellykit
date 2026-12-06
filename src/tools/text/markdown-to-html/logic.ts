import { cleanHtml, firstHeading, htmlDocument, renderMarkdown } from '@/engines/markdown';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type ConvertResult = { output: string; notice: { tone: 'ok' | 'warn'; text: string } };

export async function convertMarkdown(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<ConvertResult> {
  const rendered = await renderMarkdown(source, { gfm: options.gfm, breaks: options.breaks });
  signal?.throwIfAborted();
  const { html, removed } = await cleanHtml(rendered);
  signal?.throwIfAborted();
  const output = options.output === 'document' ? htmlDocument(html, firstHeading(source)) : html;
  return {
    output,
    notice:
      removed > 0
        ? { tone: 'warn', text: s.removed }
        : { tone: 'ok', text: s.converted(byteLength(output)) },
  };
}
