// GraphQL: parse and print a query, validate it against a schema.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  printed: '{\n  book(id: 1) {\n    title\n  }\n}',
  valid: [],
  invalid: ['Cannot query field "price" on type "Book".'],
  syntax: 'Syntax Error: Expected Name, found <EOF>.',
};

export default async function check() {
  const { buildSchema, parse, print, validate } = await import('graphql');
  const schema = buildSchema('type Book { title: String }\ntype Query { book(id: Int): Book }');
  const query = parse('query { book(id: 1) { title } }');
  let syntax = '';
  try {
    parse('{ book(');
  } catch (error) {
    syntax = (error as Error).message;
  }
  return {
    printed: print(parse('{book(id:1){title}}')),
    valid: validate(schema, query).map((error) => error.message),
    invalid: validate(schema, parse('{ book { price } }')).map((error) => error.message),
    syntax,
  };
}
