// Stripping TypeScript and JSX to JavaScript.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  typescript: 'const total = 1 ;\nexport function double(n) { return n * 2; }',
  jsx: 'const el = React.createElement(\'p\', { className: "a",}, "Hi");',
  error: true,
};

export default async function check() {
  const { transform } = await import('sucrase');
  const typescript = transform(
    'const total: number = 1 as const;\nexport function double(n: number): number { return n * 2; }',
    { transforms: ['typescript'] },
  ).code;
  const jsx = transform('const el = <p className="a">Hi</p>;', {
    transforms: ['jsx'],
    production: true,
  }).code;
  let error = false;
  try {
    transform('const = ;', { transforms: ['typescript'] });
  } catch {
    error = true;
  }
  return { typescript, jsx, error };
}
