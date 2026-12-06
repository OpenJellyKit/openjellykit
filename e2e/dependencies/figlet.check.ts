// FIGlet text banners from a font bundled as a module, so nothing is fetched.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  lines: ['  _   _ _ ', ' | | | (_)', ' | |_| | |', ' |  _  | |', ' |_| |_|_|', '          '],
  credited: true,
};

export default async function check() {
  const { default: figlet } = await import('figlet');
  const { default: standard } = await import('figlet/importable-fonts/Standard.js');
  figlet.parseFont('Standard', standard);
  const banner = figlet.textSync('Hi', { font: 'Standard' });
  const [, header] = (await figlet.metadata('Standard')) ?? [];
  return {
    lines: banner.split('\n'),
    credited: (header ?? '').includes('Glenn Chappell'),
  };
}
