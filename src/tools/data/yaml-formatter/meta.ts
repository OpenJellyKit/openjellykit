import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'yaml-formatter',
  category: 'data',
  title: 'YAML Formatter & Validator',
  description:
    'Check YAML for syntax errors and re-indent it consistently, keeping your quotes, anchors and block text.',
  intro:
    'A YAML file edited by several people tends to drift: two spaces here, four there, a list indented under its key in one place and not in the next. Paste it here to check that it parses, with the line and column of the first error if it does not, and get it back with one consistent indentation.\n\nThe formatter keeps what you chose to write: quoted strings stay quoted, flow lists like [a, b] stay on one line, block text keeps its | or >, and anchors keep their names. Switch the output to JSON when you need the same data for a script.',
  keywords: [
    'yml',
    'yaml lint',
    'yaml beautifier',
    'indent yaml',
    'yaml syntax check',
    'validate yml',
    'pretty print',
    'tidy config',
    'reindent',
    'helm values',
  ],
  faq: [
    {
      q: 'Will it change my values?',
      a: 'No. With the original style kept, each value is written with the same quoting and the same digits it had, so a version like 1.10 or a long id is untouched. Only indentation and spacing change.',
    },
    {
      q: 'Does it keep comments?',
      a: 'No. The YAML is rebuilt from its structure, and comments are not part of it, so they are removed. The result warns you when the input looked as if it had comments; keep a copy if you need them.',
    },
    {
      q: 'Can it fix my YAML?',
      a: 'It reports the first syntax error with its line and column but does not guess a fix, since a wrong guess about indentation would change what the file means.',
    },
  ],
  accepts: {
    kinds: ['application/yaml'],
    maxFiles: 1,
    action: 'Format',
    intent: 'edit',
    relevance: 75,
    bestFor: ['application/yaml'],
    text: ['yaml'],
  },
  produces: { kinds: ['application/yaml', 'application/json'] },
  preset: { of: 'data/yaml-json-converter', values: { to: 'yaml', yamlStyle: 'keep' } },
});
