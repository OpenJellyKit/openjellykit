// Linting HTML with the default rules and with a chosen set.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  clean: [],
  rules: ['attr-value-double-quotes', 'id-unique', 'tag-pair'],
  lines: [1, 1, 1],
};

export default async function check() {
  // The package names no types for its main file; this module has them.
  const { HTMLHint } = await import('htmlhint/dist/core/core.js');
  const clean = HTMLHint.verify('<!DOCTYPE html><html><head><title>A</title></head></html>', {
    'tag-pair': true,
  });
  const messages = HTMLHint.verify('<div id=\'x\'><p id="x">Hi</div>', {
    'tag-pair': true,
    'attr-value-double-quotes': true,
    'id-unique': true,
  });
  return {
    clean: clean.map((message) => message.rule.id),
    rules: messages.map((message) => message.rule.id),
    lines: messages.map((message) => message.line),
  };
}
