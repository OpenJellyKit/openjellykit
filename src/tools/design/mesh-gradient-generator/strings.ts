import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/mesh-gradient-generator', {
  size: 'Size',
  hd: '1920 × 1080 (16:9)',
  qhd: '2560 × 1440 (16:9)',
  uhd: '3840 × 2160 (4K)',
  square: '1080 × 1080 (square)',
  portrait: '1080 × 1920 (9:16)',
  social: '1200 × 630 (link preview)',
  background: 'Background',
  count: 'Color points',
  spread: 'Spread',
  spreadHelp: 'How far each color reaches, as a share of the width and height.',
  color: (n: number) => `Color ${n}`,
  across: (n: number) => `Color ${n} across`,
  down: (n: number) => `Color ${n} down`,
  alt: (count: number, background: string, colors: string) =>
    `Mesh gradient of ${count} soft color points (${colors}) over ${background}.`,
  at: (color: string, x: number, y: number) => `${color} at ${x}% across, ${y}% down`,
  css: 'CSS',
  gradientOnly: 'background-image only',
});
