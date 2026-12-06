import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/** Everything the page reads from the browser, gathered in `collect.ts`. Plain data, so it can be tested. */
export type Snapshot = {
  screen: { width: number; height: number; availWidth: number; availHeight: number };
  colorDepth: number;
  viewport: { width: number; height: number };
  pixelRatio: number;
  orientation: string | null;
  colorScheme: 'dark' | 'light' | null;
  reducedMotion: boolean;
  pointer: 'fine' | 'coarse' | 'none' | null;
  hover: boolean | null;
  language: string;
  languages: string[];
  locale: string;
  timeZone: string;
  /** Minutes east of UTC (the opposite sign to `Date#getTimezoneOffset`). */
  offsetMinutes: number;
  numberExample: string;
  dateExample: string;
  cores: number | null;
  memoryGb: number | null;
  touchPoints: number;
  gpu: string | null;
  cookies: boolean;
  online: boolean;
  secure: boolean;
  isolated: boolean;
  userAgent: string;
  features: Partial<Record<FeatureId, boolean>>;
  codecs: Partial<Record<CodecId, { play: '' | 'maybe' | 'probably'; record: boolean | null }>>;
};

export type ParsedAgent = {
  browser: string | null;
  engine: string | null;
  os: string | null;
  platform: string | null;
};

export const FEATURES = {
  serviceWorker: s.fServiceWorker,
  worker: s.fWorker,
  wasm: s.fWasm,
  sharedMemory: s.fSharedMemory,
  webgl: s.fWebgl,
  webgl2: s.fWebgl2,
  webgpu: s.fWebgpu,
  offscreen: s.fOffscreen,
  indexedDb: s.fIndexedDb,
  clipboard: s.fClipboard,
  share: s.fShare,
  webrtc: s.fWebrtc,
  notifications: s.fNotifications,
  geolocation: s.fGeolocation,
  bluetooth: s.fBluetooth,
  usb: s.fUsb,
  serial: s.fSerial,
  filePicker: s.fFilePicker,
  compression: s.fCompression,
  wakeLock: s.fWakeLock,
  vibrate: s.fVibrate,
  webauthn: s.fWebauthn,
  payment: s.fPayment,
  segmenter: s.fSegmenter,
  viewTransitions: s.fViewTransitions,
  webpEncode: s.fWebpEncode,
  avifEncode: s.fAvifEncode,
} as const;
export type FeatureId = keyof typeof FEATURES;

/** What each format is asked as: `canPlayType` and, where recording makes sense, `MediaRecorder`. */
export const CODECS = {
  h264: { label: s.cH264, mime: code`video/mp4; codecs="avc1.42E01E"`, record: code`video/mp4` },
  hevc: { label: s.cHevc, mime: code`video/mp4; codecs="hvc1.1.6.L93.B0"`, record: null },
  av1: { label: s.cAv1, mime: code`video/mp4; codecs="av01.0.05M.08"`, record: null },
  vp8: { label: s.cVp8, mime: code`video/webm; codecs="vp8"`, record: code`video/webm;codecs=vp8` },
  vp9: { label: s.cVp9, mime: code`video/webm; codecs="vp9"`, record: code`video/webm;codecs=vp9` },
  theora: { label: s.cTheora, mime: code`video/ogg; codecs="theora"`, record: null },
  aac: { label: s.cAac, mime: code`audio/mp4; codecs="mp4a.40.2"`, record: code`audio/mp4` },
  mp3: { label: s.cMp3, mime: code`audio/mpeg`, record: null },
  opus: {
    label: s.cOpus,
    mime: code`audio/webm; codecs="opus"`,
    record: code`audio/webm;codecs=opus`,
  },
  oggOpus: {
    label: s.cOggOpus,
    mime: code`audio/ogg; codecs="opus"`,
    record: code`audio/ogg;codecs=opus`,
  },
  vorbis: { label: s.cVorbis, mime: code`audio/ogg; codecs="vorbis"`, record: null },
  flac: { label: s.cFlac, mime: code`audio/flac`, record: null },
  wav: { label: s.cWav, mime: code`audio/wav; codecs="1"`, record: null },
} as const;
export type CodecId = keyof typeof CODECS;

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes east of UTC as `UTC+05:30`. */
export function formatOffset(minutesEast: number): string {
  const sign = minutesEast < 0 ? '-' : '+';
  const abs = Math.abs(Math.round(minutesEast));
  return s.offset(sign, pad(Math.floor(abs / 60)), pad(abs % 60));
}

/** The pixel ratio to at most three decimals: 1.25, 2.625, 3. */
export function formatRatio(ratio: number): string {
  return s.ratio(formatNumber(Math.round(ratio * 1000) / 1000, 3));
}

const yesNo = (value: boolean) => (value ? s.yes : s.no);

function orUnknown(value: string | null): string {
  return value && value.trim() ? value : s.unknown;
}

export function browserReadout(snap: Snapshot, agent: ParsedAgent | null): Readout {
  const devicePixels = {
    width: Math.round(snap.screen.width * snap.pixelRatio),
    height: Math.round(snap.screen.height * snap.pixelRatio),
  };
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.screen, value: s.size(snap.screen.width, snap.screen.height) },
        { label: s.viewport, value: s.size(snap.viewport.width, snap.viewport.height) },
        { label: s.pixelRatio, value: formatRatio(snap.pixelRatio) },
        { label: s.timeZone, value: snap.timeZone || s.unknown },
      ],
    },
    {
      kind: 'rows',
      title: s.display,
      rows: [
        { label: s.screenSize, value: s.size(snap.screen.width, snap.screen.height) },
        {
          label: s.availableSize,
          value: s.size(snap.screen.availWidth, snap.screen.availHeight),
        },
        { label: s.viewportSize, value: s.size(snap.viewport.width, snap.viewport.height) },
        { label: s.pixelRatio, value: formatRatio(snap.pixelRatio) },
        { label: s.devicePixels, value: s.size(devicePixels.width, devicePixels.height) },
        { label: s.colorDepth, value: s.bits(snap.colorDepth) },
        { label: s.orientation, value: orUnknown(snap.orientation), mono: true },
        {
          label: s.colorScheme,
          value:
            snap.colorScheme === 'dark'
              ? s.dark
              : snap.colorScheme === 'light'
                ? s.light
                : s.noPreference,
        },
        { label: s.reducedMotion, value: snap.reducedMotion ? s.requested : s.notRequested },
        {
          label: s.pointer,
          value:
            snap.pointer === 'fine'
              ? s.fine
              : snap.pointer === 'coarse'
                ? s.coarse
                : snap.pointer === 'none'
                  ? s.noPointer
                  : s.unknown,
        },
        { label: s.hover, value: snap.hover === null ? s.unknown : yesNo(snap.hover) },
      ],
    },
    {
      kind: 'rows',
      title: s.languageAndTime,
      rows: [
        { label: s.language, value: orUnknown(snap.language), mono: true },
        {
          label: s.languages,
          value: snap.languages.length ? snap.languages.join(', ') : s.unknown,
          mono: true,
        },
        { label: s.locale, value: orUnknown(snap.locale), mono: true },
        { label: s.timeZone, value: orUnknown(snap.timeZone), mono: true, copy: true },
        { label: s.utcOffset, value: formatOffset(snap.offsetMinutes), mono: true },
        { label: s.numberExample, value: snap.numberExample, mono: true },
        { label: s.dateExample, value: snap.dateExample, mono: true },
      ],
    },
    {
      kind: 'rows',
      title: s.hardware,
      rows: [
        {
          label: s.cores,
          value: snap.cores && snap.cores > 0 ? formatNumber(snap.cores, 0) : s.notReported,
        },
        {
          label: s.memory,
          value:
            snap.memoryGb && snap.memoryGb > 0
              ? s.memoryValue(formatNumber(snap.memoryGb, 2))
              : s.notReported,
        },
        { label: s.touchPoints, value: formatNumber(snap.touchPoints, 0) },
        { label: s.gpu, value: snap.gpu || s.notReported },
      ],
    },
    {
      kind: 'rows',
      title: s.browser,
      rows: [
        ...(agent
          ? ([
              { label: s.name, value: orUnknown(agent.browser) },
              { label: s.engine, value: orUnknown(agent.engine) },
              { label: s.os, value: orUnknown(agent.os) },
              { label: s.deviceType, value: orUnknown(agent.platform) },
            ] satisfies ReadoutRow[])
          : []),
        { label: s.cookies, value: snap.cookies ? s.enabled : s.disabled },
        { label: s.online, value: snap.online ? s.isOnline : s.isOffline },
        { label: s.secure, value: yesNo(snap.secure) },
        { label: s.isolated, value: yesNo(snap.isolated) },
        { label: s.userAgent, value: snap.userAgent || s.unknown, mono: true, copy: true },
      ],
    },
  ];
  if (agent) sections.push({ kind: 'note', tone: 'info', text: s.uaCaveat });

  const featureIds = Object.keys(FEATURES) as FeatureId[];
  sections.push({
    kind: 'table',
    title: s.apis,
    columns: [s.featureColumn, s.availableColumn],
    rows: featureIds
      .filter((id) => snap.features[id] !== undefined)
      .map((id) => [FEATURES[id], yesNo(Boolean(snap.features[id]))]),
  });
  sections.push({ kind: 'note', tone: 'info', text: s.featureCaveat });

  const codecIds = Object.keys(CODECS) as CodecId[];
  sections.push({
    kind: 'table',
    title: s.codecs,
    columns: [s.formatColumn, s.playColumn, s.recordColumn],
    rows: codecIds
      .filter((id) => snap.codecs[id] !== undefined)
      .map((id) => {
        const c = snap.codecs[id]!;
        const play = c.play === 'probably' ? s.probably : c.play === 'maybe' ? s.maybe : s.no;
        const record = c.record === null ? s.notApplicable : yesNo(c.record);
        return [CODECS[id].label, play, record];
      }),
  });
  sections.push({ kind: 'note', tone: 'info', text: s.codecCaveat });

  return { summary: { tone: 'info', text: s.stayedLocal }, sections };
}

/** The readout as plain text, for the "Copy report" button. */
export function readoutText(readout: Readout): string {
  const out: string[] = [];
  for (const section of readout.sections) {
    switch (section.kind) {
      case 'stats':
        if (section.title) out.push(`## ${section.title}`);
        for (const stat of section.stats) out.push(`${stat.label}: ${stat.value}`);
        break;
      case 'rows':
        if (section.title) out.push(`## ${section.title}`);
        for (const row of section.rows) out.push(`${row.label}: ${row.value}`);
        break;
      case 'table':
        if (section.title) out.push(`## ${section.title}`);
        for (const row of section.rows) {
          const [first = '', ...rest] = row;
          out.push(`${first}: ${rest.join(' / ')}`);
        }
        break;
      default:
        continue;
    }
    out.push('');
  }
  return out.join('\n').trimEnd() + '\n';
}
