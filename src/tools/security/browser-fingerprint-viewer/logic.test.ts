import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  describeSignals,
  fingerprintReadout,
  fingerprintSource,
  FONTS,
  sha256Hex,
  type Attribute,
  type Signals,
} from './logic';
import { s } from './strings';

const TYPICAL: Signals = {
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  platform: 'Win32',
  languages: ['en-US'],
  timeZone: 'America/New_York',
  screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 },
  pixelRatio: 1,
  colorDepth: 24,
  cores: 8,
  memory: 8,
  touchPoints: 0,
  doNotTrack: false,
  gpc: null,
  darkScheme: false,
  reducedMotion: false,
  pdfViewer: true,
  canvas: { hash: 'ab'.repeat(32), noisy: false },
  webgl: {
    vendor: 'Google Inc. (NVIDIA)',
    renderer: 'ANGLE (NVIDIA GeForce RTX 3060)',
    unmasked: true,
  },
  fonts: ['Arial', 'Calibri', 'Segoe UI'],
};

function find(attributes: Attribute[], label: string): Attribute | undefined {
  return attributes.find((a) => a.label === label);
}

describe('describeSignals', () => {
  it('rates a typical desktop', () => {
    const attributes = describeSignals(TYPICAL);
    expect(find(attributes, s.screen)?.level).toBe('common');
    expect(find(attributes, s.languages)?.level).toBe('common');
    expect(find(attributes, s.cores)?.level).toBe('common');
    expect(find(attributes, s.canvas)).toEqual({
      label: s.canvas,
      value: 'abababababababab',
      level: 'high',
      why: s.canvasHigh,
    });
    expect(find(attributes, s.webgl)?.value).toBe(
      'Google Inc. (NVIDIA) · ANGLE (NVIDIA GeForce RTX 3060)',
    );
    expect(find(attributes, s.fonts)?.why).toBe(s.fontsWhy(3, FONTS.length));
    expect(find(attributes, s.memory)?.value).toBe(s.gigabytes(8));
  });

  it('marks unusual values as distinctive', () => {
    const attributes = describeSignals({
      ...TYPICAL,
      languages: ['cy-GB', 'en-GB', 'fr'],
      screen: { width: 1707, height: 1067, availWidth: 1707, availHeight: 1019 },
      pixelRatio: 1.7999999523,
      cores: 24,
      doNotTrack: true,
    });
    expect(find(attributes, s.languages)).toMatchObject({
      level: 'distinctive',
      why: s.languagesMany(3),
    });
    expect(find(attributes, s.screen)?.level).toBe('distinctive');
    expect(find(attributes, s.pixelRatio)).toMatchObject({ value: '1.8', level: 'distinctive' });
    expect(find(attributes, s.cores)?.level).toBe('distinctive');
    expect(find(attributes, s.doNotTrack)).toMatchObject({ value: s.yes, level: 'distinctive' });
  });

  it('recognises a phone in either orientation', () => {
    const portrait = { width: 390, height: 844, availWidth: 390, availHeight: 844 };
    const landscape = { width: 844, height: 390, availWidth: 844, availHeight: 390 };
    expect(find(describeSignals({ ...TYPICAL, screen: portrait }), s.screen)?.level).toBe('common');
    expect(find(describeSignals({ ...TYPICAL, screen: landscape }), s.screen)?.level).toBe(
      'common',
    );
  });

  it('reports protections and hidden values', () => {
    const attributes = describeSignals({
      ...TYPICAL,
      canvas: { hash: 'cd'.repeat(32), noisy: true },
      webgl: { vendor: 'WebKit', renderer: 'WebKit WebGL', unmasked: false },
      cores: null,
      memory: null,
      gpc: true,
      pdfViewer: null,
      languages: [],
      timeZone: null,
      fonts: [],
    });
    expect(find(attributes, s.canvas)?.level).toBe('protected');
    expect(find(attributes, s.webgl)).toMatchObject({ level: 'varies', why: s.webglMasked });
    expect(find(attributes, s.cores)).toMatchObject({ level: 'hidden', why: s.coresHidden });
    expect(find(attributes, s.memory)).toMatchObject({ level: 'hidden', value: s.notAvailable });
    expect(find(attributes, s.gpc)?.value).toBe(s.yes);
    expect(find(attributes, s.languages)?.value).toBe(s.notAvailable);
    expect(find(attributes, s.fonts)?.value).toBe(s.noneDetected);
    const none = describeSignals({ ...TYPICAL, canvas: null, webgl: null });
    expect(find(none, s.canvas)?.level).toBe('hidden');
    expect(find(none, s.webgl)?.level).toBe('hidden');
  });

  it('copes with hostile strings in the values', () => {
    const attributes = describeSignals({
      ...TYPICAL,
      userAgent: '<script>alert(1)</script>'.repeat(1000),
      platform: '',
    });
    expect(find(attributes, s.userAgent)?.value).toContain('<script>');
    expect(find(attributes, s.platform)?.value).toBe(s.notAvailable);
  });
});

describe('fingerprint ID', () => {
  it('is the SHA-256 of every value, and changes with any of them', async () => {
    expect(await sha256Hex('abc')).toBe(createHash('sha256').update('abc').digest('hex'));
    const one = await sha256Hex(fingerprintSource(TYPICAL));
    expect(await sha256Hex(fingerprintSource({ ...TYPICAL }))).toBe(one);
    expect(await sha256Hex(fingerprintSource({ ...TYPICAL, timeZone: 'Europe/Paris' }))).not.toBe(
      one,
    );
    expect(await sha256Hex(fingerprintSource({ ...TYPICAL, fonts: ['Arial'] }))).not.toBe(one);
  });

  it('builds the readout', async () => {
    const readout = await fingerprintReadout(TYPICAL);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe(
      createHash('sha256').update(fingerprintSource(TYPICAL)).digest('hex').slice(0, 16),
    );
    // Canvas and WebGL are the two that stand out on this machine.
    expect(readout.summary).toEqual({ tone: 'info', text: s.summary(2, 19) });
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows).toHaveLength(19);
  });

  it('falls back to @noble/hashes when crypto.subtle is unavailable', async () => {
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    try {
      expect(await sha256Hex('abc')).toBe(createHash('sha256').update('abc').digest('hex'));
      const readout = await fingerprintReadout(TYPICAL);
      const stats = readout.sections[0];
      expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe(
        createHash('sha256').update(fingerprintSource(TYPICAL)).digest('hex').slice(0, 16),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
