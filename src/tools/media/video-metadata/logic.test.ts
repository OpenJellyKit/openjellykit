import { describe, expect, it } from 'vitest';
import type { MediaInfo, MediaTrack } from '@/engines/media-container';
import type { ReadoutSection } from '@/lib/readout';
import {
  buildReadout,
  channelLayout,
  codecLabel,
  formatBitRate,
  formatClock,
  formatFrameRate,
  formatSampleRate,
  formatUtc,
  readoutToText,
  toJson,
  type BrowserReport,
} from './logic';
import { s } from './strings';

function track(overrides: Partial<MediaTrack>): MediaTrack {
  return {
    id: 1,
    kind: 'video',
    codec: {
      id: 'avc1',
      family: 'h264',
      string: 'avc1.640028',
      profile: 100,
      level: 40,
      encrypted: false,
    },
    durationSeconds: 10.01,
    language: null,
    name: null,
    isDefault: true,
    width: 1920,
    height: 1080,
    displayWidth: 1920,
    displayHeight: 1080,
    rotation: 0,
    mirrored: false,
    frameCount: 300,
    frameRate: 30000 / 1001,
    hdr: null,
    channels: null,
    sampleRate: null,
    bitDepth: null,
    totalBytes: 1_500_000,
    bitRate: 1_198_801,
    ...overrides,
  };
}

const AUDIO = track({
  id: 2,
  kind: 'audio',
  codec: {
    id: 'mp4a',
    family: 'aac',
    string: 'mp4a.40.2',
    profile: 2,
    level: null,
    encrypted: false,
  },
  durationSeconds: 10,
  language: 'eng',
  width: null,
  height: null,
  displayWidth: null,
  displayHeight: null,
  rotation: null,
  frameCount: 469,
  frameRate: null,
  channels: 2,
  sampleRate: 48000,
  totalBytes: 187_600,
  bitRate: 150_080,
});

function info(overrides: Partial<MediaInfo> = {}): MediaInfo {
  return {
    container: 'mp4',
    family: 'iso-bmff',
    brands: { major: 'isom', minor: 512, compatible: ['isom', 'iso2', 'avc1', 'mp41'] },
    docType: null,
    durationSeconds: 10.01,
    created: '2024-01-02T03:04:05.000Z',
    modified: '2024-01-02T03:04:05.000Z',
    fragmented: false,
    fileSize: 1_700_000,
    overallBitRate: 1_358_641,
    tracks: [track({}), AUDIO],
    tags: [{ key: 'encoder', value: 'Lavf60.3.100' }],
    location: null,
    warnings: [],
    ...overrides,
  };
}

const FILE = { name: 'holiday.mp4', size: 1_700_000 };
const PLAYS: BrowserReport = {
  playback: { status: 'plays', durationSeconds: 10.01, width: 1920, height: 1080 },
  codecSupport: 'probably',
};

function rowsOf(sections: ReadoutSection[], title: string) {
  const section = sections.find((x) => x.kind === 'rows' && x.title === title);
  if (!section || section.kind !== 'rows') throw new Error(`no section ${title}`);
  return Object.fromEntries(section.rows.map((r) => [r.label, r.value]));
}

function statsOf(sections: ReadoutSection[]) {
  const section = sections.find((x) => x.kind === 'stats');
  if (!section || section.kind !== 'stats') return null;
  return Object.fromEntries(section.stats.map((x) => [x.label, x.value]));
}

describe('formatting', () => {
  it('writes durations as clock time to the millisecond', () => {
    expect(formatClock(0)).toBe('0:00.000');
    expect(formatClock(10.01)).toBe('0:10.010');
    expect(formatClock(59.9996)).toBe('1:00.000');
    expect(formatClock(3723.25)).toBe('1:02:03.250');
    expect(formatClock(360_000)).toBe('100:00:00.000');
    expect(formatClock(Number.NaN)).toBe(s.notRecorded);
    expect(formatClock(-1)).toBe(s.notRecorded);
  });

  it('writes bit rates, frame rates and sample rates in their usual units', () => {
    expect(formatBitRate(4_210_000)).toBe('4.21 Mb/s');
    expect(formatBitRate(128_000)).toBe('128 kb/s');
    expect(formatBitRate(999)).toBe('999 b/s');
    expect(formatFrameRate(30000 / 1001)).toBe('29.97 fps');
    expect(formatFrameRate(24000 / 1001)).toBe('23.976 fps');
    expect(formatFrameRate(25)).toBe('25 fps');
    expect(formatSampleRate(44100)).toBe('44.1 kHz');
    expect(formatSampleRate(48000)).toBe('48 kHz');
  });

  it('names channel layouts', () => {
    expect([1, 2, 6, 8, 3].map(channelLayout)).toEqual([
      s.mono,
      s.stereo,
      s.surround51,
      s.surround71,
      s.channelCount(3),
    ]);
  });

  it('writes dates in UTC the same way everywhere', () => {
    expect(formatUtc('2024-01-02T03:04:05.000Z')).toBe('2024-01-02 03:04:05 UTC');
    expect(formatUtc('not a date')).toBe('not a date');
  });

  it('names codecs with their profile and level', () => {
    expect(codecLabel(track({}).codec)).toBe('H.264 (AVC), High profile, level 4');
    expect(
      codecLabel({
        id: 'hvc1',
        family: 'hevc',
        string: null,
        profile: 2,
        level: 93,
        encrypted: false,
      }),
    ).toBe('H.265 (HEVC), Main 10 profile, level 3.1');
    expect(
      codecLabel({
        id: 'av01',
        family: 'av1',
        string: null,
        profile: 0,
        level: 8,
        encrypted: false,
      }),
    ).toBe('AV1, Main profile, level 4.0');
    expect(
      codecLabel({
        id: 'vp09',
        family: 'vp9',
        string: null,
        profile: 2,
        level: 31,
        encrypted: false,
      }),
    ).toBe('VP9, profile 2');
    expect(codecLabel(AUDIO.codec)).toBe('AAC-LC');
    expect(
      codecLabel({
        id: 'mp4a',
        family: 'aac',
        string: null,
        profile: 29,
        level: null,
        encrypted: false,
      }),
    ).toBe('HE-AAC v2');
    expect(
      codecLabel({
        id: 'avc1',
        family: 'h264',
        string: null,
        profile: 999,
        level: 40,
        encrypted: false,
      }),
    ).toBe('H.264 (AVC)');
    expect(
      codecLabel({
        id: 'xyz1',
        family: null,
        string: null,
        profile: null,
        level: null,
        encrypted: false,
      }),
    ).toBe(s.unknownCodec('xyz1'));
    expect(
      codecLabel({
        id: '',
        family: null,
        string: null,
        profile: null,
        level: null,
        encrypted: false,
      }),
    ).toBe(s.noCodecId);
  });
});

describe('buildReadout', () => {
  it('leads with the summary figures, then the overview, tracks, tags and the browser', () => {
    const readout = buildReadout(info(), FILE, PLAYS);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryTracks('MP4', 1, 1) });
    expect(readout.summary?.text).toBe('MP4 file with 1 video track and 1 audio track.');
    expect(statsOf(readout.sections)).toEqual({
      [s.duration]: '0:10.010',
      [s.resolution]: '1920 × 1080',
      [s.frameRate]: '29.97 fps',
      [s.bitRate]: '1.36 Mb/s',
    });
    expect(rowsOf(readout.sections, s.overview)).toEqual({
      [s.container]: 'MP4',
      [s.video]: 'H.264 (AVC), High profile, level 4',
      [s.audio]: 'AAC-LC, Stereo, 48 kHz',
      [s.fileSize]: s.bytesExact('1.62 MB', '1,700,000'),
      [s.created]: '2024-01-02 03:04:05 UTC',
    });
    const video = rowsOf(readout.sections, s.trackTitle(1, s.kindVideo));
    expect(video).toMatchObject({
      [s.codecString]: 'avc1.640028',
      [s.codecId]: 'avc1',
      [s.codedSize]: '1920 × 1080',
      [s.frames]: '300',
      [s.frameRate]: '29.97 fps',
      [s.isDefault]: s.yes,
    });
    expect(video[s.rotation]).toBeUndefined();
    expect(rowsOf(readout.sections, s.trackTitle(2, s.kindAudio))).toMatchObject({
      [s.channels]: s.stereo,
      [s.sampleRate]: '48 kHz',
      [s.language]: 'eng',
    });
    expect(rowsOf(readout.sections, s.tags)).toEqual({ [s.tagEncoder]: 'Lavf60.3.100' });
    expect(rowsOf(readout.sections, s.browser)).toEqual({
      [s.browserPlays]: s.browserPlaysYes,
      [s.browserDuration]: '0:10.010',
      [s.browserSize]: '1920 × 1080',
      [s.browserCodecs]: s.browserCodecsProbably,
    });
  });

  it('shows the on-screen size of a rotated phone video and says how it is stored', () => {
    const readout = buildReadout(info({ tracks: [track({ rotation: 90 })] }), FILE, null);
    const stats = readout.sections.find((x) => x.kind === 'stats');
    expect(stats?.kind === 'stats' && stats.stats[1]).toEqual({
      label: s.resolution,
      value: '1080 × 1920',
      hint: s.rotatedHint(90, 1920, 1080),
    });
    expect(rowsOf(readout.sections, s.trackTitle(1, s.kindVideo))[s.rotation]).toBe(s.degrees(90));
  });

  it('shows the display size when the pixels are not square', () => {
    const readout = buildReadout(
      info({ tracks: [track({ width: 1440, displayWidth: 1920 })] }),
      FILE,
      null,
    );
    const stats = readout.sections.find((x) => x.kind === 'stats');
    expect(stats?.kind === 'stats' && stats.stats[1]?.hint).toBe(s.storedHint(1440, 1080));
    expect(rowsOf(readout.sections, s.trackTitle(1, s.kindVideo))[s.displaySize]).toBe(
      '1920 × 1080',
    );
  });

  it('puts a recorded location first and flags it', () => {
    const readout = buildReadout(
      info({ location: { latitude: 51.5007, longitude: -0.1246, altitude: 12.3, raw: '' } }),
      FILE,
      null,
    );
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryLocation });
    const overview = readout.sections.find((x) => x.kind === 'rows' && x.title === s.overview);
    const row =
      overview?.kind === 'rows' ? overview.rows.find((r) => r.label === s.location) : undefined;
    expect(row).toMatchObject({
      value: s.coordinatesWithAltitude('51.500700', '-0.124600', '12.3'),
      tone: 'danger',
      copy: true,
    });
  });

  it('says only the type for a file read by signature', () => {
    const avi = info({
      container: 'avi',
      family: 'signature-only',
      brands: null,
      durationSeconds: null,
      created: null,
      modified: null,
      overallBitRate: null,
      tracks: [],
      tags: [],
    });
    const readout = buildReadout(avi, { name: 'old.avi', size: 1000 }, null);
    expect(readout.summary).toEqual({ tone: 'info', text: s.summarySignature('AVI') });
    expect(statsOf(readout.sections)).toBeNull();
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.signatureOnly('AVI'),
    });
  });

  it('says when the duration is not recorded and words every warning', () => {
    const readout = buildReadout(
      info({
        container: 'webm',
        family: 'matroska',
        brands: null,
        docType: { name: 'webm', version: 4 },
        durationSeconds: null,
        overallBitRate: null,
        warnings: [
          'duration-missing',
          'fragmented',
          'truncated',
          'encrypted',
          'damaged',
          'limit-reached',
        ],
      }),
      FILE,
      null,
    );
    expect(statsOf(readout.sections)?.[s.duration]).toBe(s.notRecorded);
    const notes = readout.sections
      .filter((x) => x.kind === 'note')
      .map((x) => (x.kind === 'note' ? x.text : ''));
    expect(notes).toEqual([
      s.warnDurationMissing,
      s.warnFragmented,
      s.warnTruncated,
      s.warnEncrypted,
      s.warnDamaged,
      s.warnLimit,
    ]);
    expect(rowsOf(readout.sections, s.overview)[s.container]).toBe('WebM');
  });

  it('reports each thing the browser can say', () => {
    const refused = buildReadout(info(), FILE, {
      playback: { status: 'refused' },
      codecSupport: 'no',
    });
    expect(rowsOf(refused.sections, s.browser)).toEqual({
      [s.browserPlays]: s.browserPlaysNo,
      [s.browserCodecs]: s.browserCodecsNo,
    });
    const silent = buildReadout(info(), FILE, {
      playback: { status: 'no-answer' },
      codecSupport: null,
    });
    expect(rowsOf(silent.sections, s.browser)).toEqual({ [s.browserPlays]: s.browserNoAnswer });
    const soundOnly = buildReadout(info(), FILE, {
      playback: { status: 'plays', durationSeconds: null, width: 0, height: 0 },
      codecSupport: 'maybe',
    });
    expect(rowsOf(soundOnly.sections, s.browser)).toEqual({
      [s.browserPlays]: s.browserPlaysAudioOnly,
      [s.browserCodecs]: s.browserCodecsMaybe,
    });
    const unavailable = buildReadout(info(), FILE, {
      playback: { status: 'unavailable' },
      codecSupport: null,
    });
    expect(unavailable.sections).toContainEqual({
      kind: 'note',
      tone: 'neutral',
      text: s.browserUnavailable,
    });
  });

  it('shortens a long list of tracks in the overview', () => {
    const many = [1, 2, 3, 4].map((id) => track({ id }));
    const readout = buildReadout(info({ tracks: many }), FILE, null);
    expect(rowsOf(readout.sections, s.overview)[s.video]).toBe(
      s.andMore('H.264 (AVC), High profile, level 4', 3),
    );
    expect(
      readout.sections.filter((x) => x.kind === 'rows' && x.title?.startsWith('Track')),
    ).toHaveLength(4);
  });

  it('offers everything as text and as JSON, Unicode and odd names intact', () => {
    const name = 'Фильм 🎬 __proto__.mkv';
    const tags = [{ key: 'title' as const, value: '東京 — "quoted"\nline' }];
    const data = info({ tags });
    const readout = buildReadout(data, { name, size: 10 }, PLAYS);
    const code = readout.sections.filter((x) => x.kind === 'code');
    expect(code.map((x) => x.kind === 'code' && x.title)).toEqual([s.asText, s.asJson]);
    const text = code[0]?.kind === 'code' ? code[0].text : '';
    expect(text.startsWith(`${name}\n`)).toBe(true);
    expect(text).toContain(s.textRow(s.tagTitle, tags[0]!.value));
    expect(text).toContain(s.textRow(s.codecString, 'avc1.640028'));
    const json = JSON.parse(code[1]?.kind === 'code' ? code[1].text : '{}');
    expect(json.file).toEqual({ name, size: 10 });
    expect(json.tags).toEqual(tags);
    expect(json.tracks[0].codec.string).toBe('avc1.640028');
    expect(json.browser).toEqual(PLAYS);
    expect(toJson(data, { name, size: 10 }, null)).toContain('"browser": null');
  });

  it('turns any readout into text without the code blocks', () => {
    const text = readoutToText(
      {
        summary: { tone: 'ok', text: 'Fine.' },
        sections: [
          { kind: 'stats', stats: [{ label: 'A', value: '1' }] },
          { kind: 'rows', title: 'Group', rows: [{ label: 'B', value: '2' }] },
          { kind: 'note', tone: 'info', text: 'Note.' },
          { kind: 'code', title: 'Code', text: 'x' },
        ],
      },
      'file.mp4',
    );
    expect(text).toBe(
      ['file.mp4', 'Fine.', '', 'A: 1', '', 'Group', 'B: 2', '', 'Note.'].join('\n'),
    );
  });
});
