import { ToolError } from '@/lib/errors';
import type { NamedResolver } from './logic';
import { s } from './strings';

/**
 * Resolves named references with the browser's own HTML parser, which knows every name HTML
 * defines and the legacy forms written without a semicolon. The parsed document is inert: it runs
 * no script and loads nothing, and every token is only letters and digits after the "&".
 */
export const domResolver: NamedResolver = (tokens) => {
  if (typeof DOMParser !== 'function') {
    throw new ToolError(s.noDomParser, { detail: s.noDomParserDetail });
  }
  const html = tokens.map((token) => `<p>${token}</p>`).join('');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const paragraphs = doc.body.querySelectorAll('p');
  return tokens.map((token, index) => paragraphs[index]?.textContent ?? token);
};
