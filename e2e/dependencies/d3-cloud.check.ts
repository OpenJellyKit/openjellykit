// Word-cloud layout (d3-cloud 2, a class with no d3 dependency). It measures
// words on a canvas, so it needs a browser.
export const runsIn = ['browser'] as const;

export const expected = { placed: ['privacy', 'browser', 'tools'], inside: true };

export default async function check() {
  const { default: CloudLayout } = await import('d3-cloud');
  const words = [
    { text: 'privacy', size: 40 },
    { text: 'browser', size: 28 },
    { text: 'tools', size: 20 },
  ];
  const layout = new CloudLayout()
    .canvas(() => document.createElement('canvas'))
    .size([300, 200])
    .random(() => 0.5)
    .overflow(false);
  const placed = words.flatMap((word) => {
    const sprite = layout.getSprite(word.text, {
      size: word.size,
      font: 'sans-serif',
      padding: 2,
      rotate: 0,
      datum: word,
    });
    const at = sprite && layout.place(sprite);
    return at ? [{ text: at.datum.text, x: at.x, y: at.y }] : [];
  });
  return {
    placed: placed.map((word) => word.text),
    inside: placed.every((word) => Math.abs(word.x) <= 150 && Math.abs(word.y) <= 100),
  };
}
