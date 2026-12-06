import { lazyLib } from '@/lib/lazy';
import { parseHighlighted, plainLines, type Line } from './logic';

const loadCore = lazyLib(() => import('highlight.js/lib/core'));

/** Each grammar is its own chunk, fetched the first time that language is chosen. */
export const LANGUAGE_LOADERS = {
  javascript: () => import('highlight.js/lib/languages/javascript'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  python: () => import('highlight.js/lib/languages/python'),
  xml: () => import('highlight.js/lib/languages/xml'),
  css: () => import('highlight.js/lib/languages/css'),
  json: () => import('highlight.js/lib/languages/json'),
  sql: () => import('highlight.js/lib/languages/sql'),
  bash: () => import('highlight.js/lib/languages/bash'),
  go: () => import('highlight.js/lib/languages/go'),
  rust: () => import('highlight.js/lib/languages/rust'),
  java: () => import('highlight.js/lib/languages/java'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  c: () => import('highlight.js/lib/languages/c'),
  php: () => import('highlight.js/lib/languages/php'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  swift: () => import('highlight.js/lib/languages/swift'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
} as const;

export type HighlightLanguage = keyof typeof LANGUAGE_LOADERS;
export type LanguageId = HighlightLanguage | 'plain';

/** Source split into lines of scoped tokens, highlighted by highlight.js. */
export async function highlightLines(source: string, language: LanguageId): Promise<Line[]> {
  if (language === 'plain') return plainLines(source);
  const [{ default: hljs }, { default: grammar }] = await Promise.all([
    loadCore(),
    LANGUAGE_LOADERS[language](),
  ]);
  if (!hljs.getLanguage(language)) hljs.registerLanguage(language, grammar);
  return parseHighlighted(hljs.highlight(source, { language, ignoreIllegals: true }).value);
}
