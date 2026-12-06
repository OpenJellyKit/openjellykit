import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import {
  browserReadout,
  CODECS,
  FEATURES,
  formatOffset,
  formatRatio,
  readoutText,
  type ParsedAgent,
  type Snapshot,
} from './logic';

const snapshot: Snapshot = {
  screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 875 },
  colorDepth: 30,
  viewport: { width: 1280, height: 720 },
  pixelRatio: 2,
  orientation: 'landscape-primary',
  colorScheme: 'dark',
  reducedMotion: false,
  pointer: 'fine',
  hover: true,
  language: 'de-CH',
  languages: ['de-CH', 'fr', 'en'],
  locale: 'de-CH',
  timeZone: 'Asia/Kolkata',
  offsetMinutes: 330,
  numberExample: '1’234’567.89',
  dateExample: 'Freitag, 4. Dezember 2026 um 10:00',
  cores: 8,
  memoryGb: 8,
  touchPoints: 0,
  gpu: 'ANGLE (Apple, Apple M2, OpenGL 4.1)',
  cookies: true,
  online: true,
  secure: true,
  isolated: true,
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
  features: { wasm: true, webgpu: false, webpEncode: true },
  codecs: {
    h264: { play: 'probably', record: true },
    theora: { play: '', record: null },
    vp9: { play: 'maybe', record: false },
  },
};

const agent: ParsedAgent = {
  browser: 'Safari 18.1',
  engine: 'WebKit 605.1.15',
  os: 'macOS Sequoia',
  platform: 'desktop',
};

function find(sections: ReadoutSection[], title: string) {
  return sections.find((x) => 'title' in x && x.title === title);
}

function rowValue(section: ReadoutSection | undefined, label: string): string | undefined {
  return section?.kind === 'rows' ? section.rows.find((r) => r.label === label)?.value : undefined;
}

describe('formatOffset', () => {
  it('writes minutes east of UTC as an offset', () => {
    expect(formatOffset(0)).toBe('UTC+00:00');
    expect(formatOffset(330)).toBe('UTC+05:30');
    expect(formatOffset(345)).toBe('UTC+05:45');
    expect(formatOffset(-210)).toBe('UTC-03:30');
    expect(formatOffset(-720)).toBe('UTC-12:00');
    expect(formatOffset(840)).toBe('UTC+14:00');
  });
});

describe('formatRatio', () => {
  it('keeps at most three decimals', () => {
    expect(formatRatio(1)).toBe('1×');
    expect(formatRatio(2.625)).toBe('2.625×');
    expect(formatRatio(1.3333333)).toBe('1.333×');
  });
});

describe('browserReadout', () => {
  const r = browserReadout(snapshot, agent);

  it('leads with screen, window, pixel ratio and time zone', () => {
    expect(r.summary?.text).toBe('Read from this browser just now. Nothing was sent anywhere.');
    expect(r.sections[0]).toEqual({
      kind: 'stats',
      stats: [
        { label: 'Screen', value: '1440 × 900' },
        { label: 'Window', value: '1280 × 720' },
        { label: 'Pixel ratio', value: '2×' },
        { label: 'Time zone', value: 'Asia/Kolkata' },
      ],
    });
  });

  it('works out device pixels and reports preferences', () => {
    const display = find(r.sections, 'Display');
    expect(rowValue(display, 'Screen in device pixels')).toBe('2880 × 1800');
    expect(rowValue(display, 'Color depth')).toBe('30-bit');
    expect(rowValue(display, 'Preferred color scheme')).toBe('Dark');
    expect(rowValue(display, 'Main pointer')).toBe('Fine (mouse, trackpad or stylus)');
  });

  it('keeps non-Latin and punctuated locale output unchanged', () => {
    const lang = find(r.sections, 'Language and time');
    expect(rowValue(lang, 'All languages, in order')).toBe('de-CH, fr, en');
    expect(rowValue(lang, 'Numbers look like')).toBe('1’234’567.89');
    expect(rowValue(lang, 'Offset from UTC now')).toBe('UTC+05:30');
  });

  it('says when a hint is not reported, instead of guessing', () => {
    const bare = browserReadout(
      {
        ...snapshot,
        cores: null,
        memoryGb: null,
        gpu: null,
        languages: [],
        orientation: null,
        pointer: null,
        hover: null,
        colorScheme: null,
      },
      null,
    );
    const hw = find(bare.sections, 'Hardware hints');
    expect(rowValue(hw, 'Device memory')).toBe('Not reported by this browser');
    expect(rowValue(hw, 'Logical processors')).toBe('Not reported by this browser');
    expect(rowValue(hw, 'Graphics')).toBe('Not reported by this browser');
    const display = find(bare.sections, 'Display');
    expect(rowValue(display, 'Can hover')).toBe('Unknown');
    expect(rowValue(display, 'Preferred color scheme')).toBe('No preference');
    expect(rowValue(find(bare.sections, 'Browser'), 'Engine')).toBeUndefined();
    expect(
      bare.sections.some((x) => x.kind === 'note' && x.text.startsWith('Browser, engine')),
    ).toBe(false);
  });

  it('includes the parsed browser when there is one', () => {
    const browser = find(r.sections, 'Browser');
    expect(rowValue(browser, 'Browser')).toBe('Safari 18.1');
    expect(rowValue(browser, 'Cross-origin isolated')).toBe('Yes');
  });

  it('lists only probed features and formats, in a fixed order', () => {
    const features = find(r.sections, 'Features');
    expect(features?.kind === 'table' && features.rows).toEqual([
      ['WebAssembly', 'Yes'],
      ['WebGPU', 'No'],
      ['Canvas can save WebP', 'Yes'],
    ]);
    const codecs = find(r.sections, 'Media formats');
    expect(codecs?.kind === 'table' && codecs.rows).toEqual([
      ['H.264 video (MP4)', 'Probably', 'Yes'],
      ['VP9 video (WebM)', 'Maybe', 'No'],
      ['Theora video (Ogg)', 'No', '—'],
    ]);
  });

  it('every feature and codec has a label', () => {
    for (const label of Object.values(FEATURES)) expect(label.length).toBeGreaterThan(2);
    for (const c of Object.values(CODECS)) expect(c.mime).toMatch(/^(audio|video)\//);
  });
});

describe('readoutText', () => {
  it('turns the readout into plain text, skipping notes', () => {
    const text = readoutText(browserReadout(snapshot, agent));
    expect(text).toContain('## Display\nScreen size: 1440 × 900\n');
    expect(text).toContain('## Media formats\nH.264 video (MP4): Probably / Yes\n');
    expect(text).not.toContain('Nothing was sent');
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toMatch(/\n\n\n/);
  });

  it('handles an empty readout', () => {
    expect(readoutText({ sections: [] })).toBe('\n');
  });
});
