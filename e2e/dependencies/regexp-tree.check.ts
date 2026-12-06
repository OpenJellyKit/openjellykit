// Parsing a regular expression into a tree, printing it back and optimising it.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  body: 'Disjunction',
  sides: ['Char', 'Repetition'],
  generated: '/a|b+/i',
  optimized: '/\\w/',
  error: true,
};

export default async function check() {
  const { default: regexpTree } = await import('regexp-tree');
  const ast = regexpTree.parse('/a|b+/i');
  const body = ast.body;
  let error = false;
  try {
    regexpTree.parse('/(unclosed/');
  } catch {
    error = true;
  }
  return {
    body: body?.type,
    sides: body?.type === 'Disjunction' ? [body.left?.type, body.right?.type] : [],
    generated: regexpTree.generate(ast),
    optimized: regexpTree.optimize('/[a-zA-Z_0-9]/').toString(),
    error,
  };
}
