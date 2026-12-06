import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/css-formatter', {
  mode: 'Mode',
  format: 'Format',
  minify: 'Minify',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tabs: 'Tabs',
  mergeRules: 'Merge rules',
  mergeRulesHelp:
    'Joins rules that share selectors or declarations. Turn off to keep every rule where it was written.',
  keepImportant: 'Keep /*! comments */',
  keepImportantHelp: 'Licence and copyright notices usually start with /*! and must stay.',
  inputLabel: 'CSS',
  inputPlaceholder: 'Paste CSS here, or drop a .css file',
  outputLabel: 'Result',
  invalid: 'This CSS could not be read, so it was not minified.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  saved: (before: string, after: string, percent: string) =>
    `${before} down to ${after}: ${percent}% smaller.`,
  notSmaller: (size: string) =>
    `${size}. This CSS is already as small as the minifier can make it.`,
  sample: `/* Card component */
:root{--accent:#0b7c78;--radius:12px}
.card{display:grid;gap:1rem;padding:1.25rem 1.5rem;border-radius:var(--radius);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.08),0 8px 24px rgba(0,0,0,.06)}
.card__title{font:600 1.125rem/1.3 system-ui,sans-serif;color:#111}
.card__link{color:var(--accent);text-decoration:none}.card__link:hover,.card__link:focus-visible{text-decoration:underline}
.card__badge{color:var(--accent);text-decoration:none}
@media (min-width:48em){.card{grid-template-columns:8rem 1fr}@supports (aspect-ratio:1){.card__media{aspect-ratio:4/3}}}
.card__note::before{content:"→ ";color:#555}`,
});
