import { code } from '@/lib/strings';

/** Three small icons drawn for this tool: a stroked one, one with a gradient, one sized only by width and height. */
export const SAMPLE_ICONS = [
  {
    name: 'sun.svg',
    text: code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#1f2937" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  },
  {
    name: 'drop.svg',
    text: code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#0b7c78"/></linearGradient></defs><path fill="url(#fade)" d="M12 2c3 4.5 7 8.6 7 13a7 7 0 0 1-14 0c0-4.4 4-8.5 7-13z"/></svg>`,
  },
  {
    name: 'star.svg',
    text: code`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path fill="#f59e0b" d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"/></svg>`,
  },
] as const;
