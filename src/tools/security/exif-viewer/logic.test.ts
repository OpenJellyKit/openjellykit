import { describe, expect, it } from 'vitest';
import type { PhotoMetadata } from '@/engines/image-metadata';
import {
  buildReadout,
  formatCoordinate,
  inspectPhoto,
  MAX_TABLE_ROWS,
  orientationLabel,
} from './logic';
import { s } from './strings';

const EMPTY: PhotoMetadata = {
  container: 'jpeg',
  gps: null,
  device: { make: null, model: null, lens: null, software: null, serial: null },
  times: { taken: null, digitized: null, modified: null },
  owner: { artist: null, copyright: null, owner: null },
  orientation: null,
  hasThumbnail: false,
  blocks: [],
  tags: [],
};

const rowsOf = (meta: PhotoMetadata) => {
  const section = buildReadout(meta).sections.find((x) => x.kind === 'rows');
  return section?.kind === 'rows' ? section.rows : [];
};

describe('buildReadout', () => {
  it('leads with the location as a danger', () => {
    const readout = buildReadout({
      ...EMPTY,
      gps: { latitude: 51.5073333, longitude: -0.1276667, altitude: -3.25 },
    });
    expect(readout.summary).toEqual({ tone: 'danger', text: s.summaryLocation });
    const rows = rowsOf({
      ...EMPTY,
      gps: { latitude: 51.5073333, longitude: -0.1276667, altitude: -3.25 },
    });
    expect(rows[0]).toMatchObject({
      label: s.location,
      value: '51.507333, -0.127667',
      tone: 'danger',
      copy: true,
    });
    expect(rows[1]).toMatchObject({ label: s.altitude, value: s.metres('-3.3') });
  });

  it('warns about device, owner and time details without a location', () => {
    const meta: PhotoMetadata = {
      ...EMPTY,
      device: {
        make: 'Apple',
        model: 'iPhone 15 Pro',
        lens: null,
        software: '17.4',
        serial: 'C39XK',
      },
      owner: { artist: 'Zoë 東京', copyright: null, owner: null },
      times: { taken: '2024:05:01 10:20:00', digitized: null, modified: null },
      hasThumbnail: true,
    };
    const readout = buildReadout(meta);
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryPersonal(5) });
    const rows = rowsOf(meta);
    expect(rows.map((r) => r.label)).toEqual([
      s.camera,
      s.serial,
      s.artist,
      s.taken,
      s.software,
      s.thumbnail,
    ]);
    expect(rows[0]?.value).toBe('Apple iPhone 15 Pro');
  });

  it('does not repeat the make when the model already starts with it', () => {
    const rows = rowsOf({
      ...EMPTY,
      device: { ...EMPTY.device, make: 'Canon', model: 'Canon EOS R6' },
    });
    expect(rows[0]?.value).toBe('Canon EOS R6');
  });

  it('reports a clean file plainly', () => {
    const readout = buildReadout(EMPTY);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryClean });
    expect(readout.sections).toEqual([{ kind: 'note', tone: 'ok', text: s.noFields }]);
  });

  it('lists the other blocks and points HEIC files to conversion', () => {
    const readout = buildReadout({ ...EMPTY, container: 'heic', blocks: ['xmp', 'color'] });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.otherBlocks([s.blockXmp, s.blockColor].join(s.listJoin)),
    });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.heicNote });
  });

  it('caps the field table and says so', () => {
    const tags = Array.from({ length: MAX_TABLE_ROWS + 5 }, (_, i) => ({
      group: 'xmp' as const,
      name: `field${i}`,
      value: i % 2 ? String(i) : null,
    }));
    const readout = buildReadout({ ...EMPTY, tags });
    const table = readout.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_TABLE_ROWS);
    expect(table?.kind === 'table' && table.rows[0]).toEqual(['XMP', 'field0', s.binary]);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.moreFields(MAX_TABLE_ROWS, MAX_TABLE_ROWS + 5),
    });
  });
});

describe('helpers', () => {
  it('formats coordinates to six decimals, about 10 cm', () => {
    expect(formatCoordinate(0)).toBe('0.000000');
    expect(formatCoordinate(-33.8567844)).toBe('-33.856784');
  });
  it('names each EXIF orientation and nothing else', () => {
    expect(orientationLabel(1)).toBe(s.orientation1);
    expect(orientationLabel(6)).toBe(s.orientation6);
    expect(orientationLabel(8)).toBe(s.orientation8);
    expect(orientationLabel(0)).toBeNull();
    expect(orientationLabel(9)).toBeNull();
  });
});

describe('inspectPhoto', () => {
  it('reads a real file end to end', async () => {
    const comment = new TextEncoder().encode('Holiday at 4 Rue Exemple');
    const jpeg = Uint8Array.of(
      0xff,
      0xd8,
      0xff,
      0xfe,
      0,
      comment.length + 2,
      ...comment,
      0xff,
      0xda,
      0,
      8,
      1,
      1,
      0,
      0,
      0x3f,
      0,
      0x12,
      0x34,
      0xff,
      0xd9,
    );
    const readout = await inspectPhoto(jpeg);
    expect(readout.summary?.tone).toBe('ok');
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.otherBlocks(s.blockComment),
    });
  });

  it('refuses a file that is not an image', async () => {
    await expect(inspectPhoto(new TextEncoder().encode('hello'))).rejects.toThrow(/not a JPEG/);
  });
});
