import { code } from '@/lib/strings';
import type { Readout, Tone } from '@/lib/readout';
import { s } from './strings';

/** What a page can read about the browser. Collected in collect.ts; null where unavailable. */
export type Signals = {
  userAgent: string;
  platform: string;
  languages: string[];
  timeZone: string | null;
  screen: { width: number; height: number; availWidth: number; availHeight: number };
  pixelRatio: number;
  colorDepth: number;
  cores: number | null;
  memory: number | null;
  touchPoints: number;
  doNotTrack: boolean;
  gpc: boolean | null;
  darkScheme: boolean;
  reducedMotion: boolean;
  pdfViewer: boolean | null;
  /** SHA-256 of a test drawing, in hex; "noisy" when two drawings differed. */
  canvas: { hash: string; noisy: boolean } | null;
  webgl: { vendor: string; renderer: string; unmasked: boolean } | null;
  fonts: string[];
};

export type Level = 'common' | 'varies' | 'distinctive' | 'high' | 'protected' | 'hidden';

export type Attribute = { label: string; value: string; level: Level; why: string };

/** Font families checked by measuring text; system fonts of the major platforms. */
export const FONTS = [
  code`Arial`,
  code`Helvetica Neue`,
  code`Times New Roman`,
  code`Courier New`,
  code`Verdana`,
  code`Georgia`,
  code`Trebuchet MS`,
  code`Tahoma`,
  code`Segoe UI`,
  code`Calibri`,
  code`Cambria`,
  code`Consolas`,
  code`Candara`,
  code`Menlo`,
  code`Monaco`,
  code`Avenir`,
  code`Futura`,
  code`Gill Sans`,
  code`Optima`,
  code`Palatino`,
  code`Lucida Grande`,
  code`Roboto`,
  code`Noto Sans`,
  code`Ubuntu`,
  code`Cantarell`,
  code`DejaVu Sans`,
  code`Liberation Sans`,
  code`Comic Sans MS`,
  code`Impact`,
  code`Garamond`,
];

const COMMON_SCREENS = new Set([
  '1920x1080',
  '1366x768',
  '1536x864',
  '1440x900',
  '1280x720',
  '1280x800',
  '1600x900',
  '2560x1440',
  '1680x1050',
  '1280x1024',
  '3840x2160',
  '2560x1600',
  '1512x982',
  '1470x956',
  '390x844',
  '393x852',
  '393x873',
  '375x812',
  '375x667',
  '414x896',
  '360x800',
  '412x915',
  '430x932',
  '428x926',
  '768x1024',
  '820x1180',
]);

const COMMON_RATIOS = new Set([1, 1.25, 1.5, 2, 2.625, 3]);

const LEVEL_WORD: Record<Level, string> = {
  common: s.common,
  varies: s.varies,
  distinctive: s.distinctive,
  high: s.high,
  protected: s.protected,
  hidden: s.hidden,
};

function coreLevel(cores: number | null): Level {
  if (cores === null) return 'hidden';
  if (cores === 4 || cores === 8) return 'common';
  return [2, 6, 10, 12, 16].includes(cores) ? 'varies' : 'distinctive';
}

/** Rates every signal by how much it narrows down who you are. */
export function describeSignals(sig: Signals): Attribute[] {
  const yesNo = (value: boolean) => (value ? s.yes : s.no);
  const screen = `${sig.screen.width}x${sig.screen.height}`;
  // Phones report portrait sizes, but a rotated tablet or phone reports landscape.
  const rotated = `${sig.screen.height}x${sig.screen.width}`;
  const commonScreen = COMMON_SCREENS.has(screen) || COMMON_SCREENS.has(rotated);
  const ratio = Math.round(sig.pixelRatio * 1000) / 1000;
  const cores = sig.cores;
  const mainLanguage = sig.languages[0]?.toLowerCase() ?? '';

  const attributes: Attribute[] = [
    { label: s.userAgent, value: sig.userAgent, level: 'varies', why: s.userAgentWhy },
    {
      label: s.platform,
      value: sig.platform || s.notAvailable,
      level: 'common',
      why: s.platformWhy,
    },
    {
      label: s.languages,
      value: sig.languages.join(', ') || s.notAvailable,
      level:
        sig.languages.length <= 1 && /^(en|es|zh|fr|de|pt|ja|ru)(-|$)/.test(mainLanguage)
          ? 'common'
          : sig.languages.length <= 2
            ? 'varies'
            : 'distinctive',
      why: sig.languages.length <= 1 ? s.languagesOne : s.languagesMany(sig.languages.length),
    },
    {
      label: s.timeZone,
      value: sig.timeZone ?? s.notAvailable,
      level: 'varies',
      why: s.timeZoneWhy,
    },
    {
      label: s.screen,
      value: screen,
      level: commonScreen ? 'common' : 'distinctive',
      why: commonScreen ? s.screenCommon : s.screenRare,
    },
    {
      label: s.availableScreen,
      value: `${sig.screen.availWidth}x${sig.screen.availHeight}`,
      level: 'varies',
      why: s.availableWhy,
    },
    {
      label: s.pixelRatio,
      value: String(ratio),
      level: COMMON_RATIOS.has(ratio) ? 'common' : 'distinctive',
      why: COMMON_RATIOS.has(ratio) ? s.pixelRatioCommon : s.pixelRatioRare,
    },
    { label: s.colorDepth, value: String(sig.colorDepth), level: 'common', why: s.colorDepthWhy },
    {
      label: s.cores,
      value: cores === null ? s.notAvailable : String(cores),
      level: coreLevel(cores),
      why:
        cores === null ? s.coresHidden : cores === 4 || cores === 8 ? s.coresCommon : s.coresRare,
    },
    sig.memory === null
      ? { label: s.memory, value: s.notAvailable, level: 'hidden', why: s.memoryHidden }
      : { label: s.memory, value: s.gigabytes(sig.memory), level: 'common', why: s.memoryWhy },
    { label: s.touch, value: String(sig.touchPoints), level: 'common', why: s.touchWhy },
    {
      label: s.doNotTrack,
      value: yesNo(sig.doNotTrack),
      level: sig.doNotTrack ? 'distinctive' : 'common',
      why: sig.doNotTrack ? s.doNotTrackOn : s.doNotTrackOff,
    },
    {
      label: s.gpc,
      value: sig.gpc === null ? s.notAvailable : yesNo(sig.gpc),
      level: sig.gpc ? 'varies' : 'common',
      why: s.gpcWhy,
    },
    {
      label: s.colorScheme,
      value: sig.darkScheme ? s.dark : s.light,
      level: 'common',
      why: s.colorSchemeWhy,
    },
    {
      label: s.reducedMotion,
      value: yesNo(sig.reducedMotion),
      level: sig.reducedMotion ? 'varies' : 'common',
      why: s.reducedMotionWhy,
    },
    {
      label: s.pdfViewer,
      value: sig.pdfViewer === null ? s.notAvailable : yesNo(sig.pdfViewer),
      level: 'common',
      why: s.pdfViewerWhy,
    },
    sig.canvas === null
      ? { label: s.canvas, value: s.notAvailable, level: 'hidden', why: s.canvasHidden }
      : sig.canvas.noisy
        ? {
            label: s.canvas,
            value: sig.canvas.hash.slice(0, 16),
            level: 'protected',
            why: s.canvasProtected,
          }
        : {
            label: s.canvas,
            value: sig.canvas.hash.slice(0, 16),
            level: 'high',
            why: s.canvasHigh,
          },
    sig.webgl === null
      ? { label: s.webgl, value: s.notAvailable, level: 'hidden', why: s.webglHidden }
      : {
          label: s.webgl,
          value: [sig.webgl.vendor, sig.webgl.renderer].filter(Boolean).join(' · '),
          level: sig.webgl.unmasked ? 'high' : 'varies',
          why: sig.webgl.unmasked ? s.webglHigh : s.webglMasked,
        },
    {
      label: s.fonts,
      value: sig.fonts.length > 0 ? sig.fonts.join(', ') : s.noneDetected,
      level: 'varies',
      why: s.fontsWhy(sig.fonts.length, FONTS.length),
    },
  ];
  return attributes;
}

/** The text the fingerprint ID is a hash of: every signal, in a fixed order. */
export function fingerprintSource(sig: Signals): string {
  return JSON.stringify([
    sig.userAgent,
    sig.platform,
    sig.languages,
    sig.timeZone,
    sig.screen.width,
    sig.screen.height,
    sig.screen.availWidth,
    sig.screen.availHeight,
    sig.pixelRatio,
    sig.colorDepth,
    sig.cores,
    sig.memory,
    sig.touchPoints,
    sig.doNotTrack,
    sig.gpc,
    sig.darkScheme,
    sig.reducedMotion,
    sig.pdfViewer,
    sig.canvas?.hash ?? null,
    sig.webgl ? [sig.webgl.vendor, sig.webgl.renderer] : null,
    sig.fonts,
  ]);
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const subtle = globalThis.crypto?.subtle;
  const digest = subtle
    ? new Uint8Array(await subtle.digest('SHA-256', bytes))
    : (await import('@noble/hashes/sha2.js')).sha256(bytes);
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const DISTINCT: ReadonlySet<Level> = new Set(['distinctive', 'high']);

export async function fingerprintReadout(sig: Signals): Promise<Readout> {
  const attributes = describeSignals(sig);
  const id = (await sha256Hex(fingerprintSource(sig))).slice(0, 16);
  const distinctive = attributes.filter((a) => DISTINCT.has(a.level)).length;
  const tone: Tone = distinctive >= 3 ? 'warn' : 'info';
  return {
    summary: { tone, text: s.summary(distinctive, attributes.length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.fingerprintId, value: id, hint: s.fingerprintIdHint },
          { label: s.distinctiveCount, value: String(distinctive) },
          { label: s.attributesRead, value: String(attributes.length) },
        ],
      },
      {
        kind: 'table',
        title: s.table,
        columns: [s.colAttribute, s.colValue, s.colLevel, s.colWhy],
        rows: attributes.map((a) => [a.label, a.value, LEVEL_WORD[a.level], a.why]),
      },
      { kind: 'note', tone: 'neutral', text: s.ruleOfThumb },
    ],
  };
}
