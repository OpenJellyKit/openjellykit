// JSONPath queries with script evaluation turned off, as every tool must.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  titles: ['Sayings of the Century', 'Moby Dick'],
  deep: [8.95, 8.99],
  // Filters and script expressions are refused, not run.
  refused: [
    'Eval [?(expr)] prevented in JSONPath expression.',
    'Eval [(expr)] prevented in JSONPath expression.',
  ],
};

export default async function check() {
  const { JSONPath } = await import('jsonpath-plus');
  const json = {
    store: {
      book: [
        { title: 'Sayings of the Century', price: 8.95 },
        { title: 'Moby Dick', price: 8.99 },
      ],
    },
  };
  const titles = JSONPath({ path: '$.store.book[*].title', json, eval: false, wrap: true });
  const deep = JSONPath({ path: '$..price', json, eval: false });
  const refused = ['$..book[?(@.price < 9)]', '$..book[(@.length-1)]'].map((path) => {
    try {
      JSONPath({ path, json, eval: false });
      return 'ran';
    } catch (error) {
      return (error as Error).message;
    }
  });
  return { titles, deep, refused };
}
