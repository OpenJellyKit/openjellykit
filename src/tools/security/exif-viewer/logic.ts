import {
  readMetadata,
  type BlockKind,
  type PhotoMetadata,
  type TagGroup,
} from '@/engines/image-metadata';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export const MAX_TABLE_ROWS = 300;

export async function inspectPhoto(bytes: Uint8Array): Promise<Readout> {
  return buildReadout(await readMetadata(bytes));
}

const BLOCK_LABELS: Partial<Record<BlockKind, string>> = {
  xmp: s.blockXmp,
  iptc: s.blockIptc,
  comment: s.blockComment,
  text: s.blockText,
  color: s.blockColor,
  trailer: s.blockTrailer,
  other: s.blockOther,
};

const GROUP_LABELS: Record<TagGroup, string> = {
  ifd0: 'EXIF',
  exif: 'EXIF',
  gps: 'GPS',
  ifd1: 'EXIF',
  xmp: 'XMP',
  iptc: 'IPTC',
  png: 'PNG',
  jpeg: 'JPEG',
};

export function formatCoordinate(value: number): string {
  return value.toFixed(6);
}

const ORIENTATIONS = [
  s.orientation1,
  s.orientation2,
  s.orientation3,
  s.orientation4,
  s.orientation5,
  s.orientation6,
  s.orientation7,
  s.orientation8,
];

export function orientationLabel(value: number): string | null {
  return ORIENTATIONS[value - 1] ?? null;
}

/** Turns what the engine found into the privacy readout: the risky details first, then the rest. */
export function buildReadout(meta: PhotoMetadata): Readout {
  const rows: ReadoutRow[] = [];
  const add = (label: string, value: string | null, extra: Partial<ReadoutRow> = {}) => {
    if (value) rows.push({ label, value, ...extra });
  };

  if (meta.gps) {
    add(
      s.location,
      s.coordinates(formatCoordinate(meta.gps.latitude), formatCoordinate(meta.gps.longitude)),
      { tone: 'danger', mono: true, copy: true, hint: s.locationHint },
    );
    if (meta.gps.altitude !== null) {
      add(s.altitude, s.metres(meta.gps.altitude.toFixed(1)), { tone: 'danger', mono: true });
    }
  }
  const { make, model } = meta.device;
  const camera =
    make && model
      ? model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`
      : make || model;
  add(s.camera, camera, { tone: 'warn' });
  add(s.lens, meta.device.lens, { tone: 'warn' });
  add(s.serial, meta.device.serial, { tone: 'danger', mono: true, hint: s.serialHint });
  add(s.artist, meta.owner.artist, { tone: 'danger' });
  add(s.owner, meta.owner.owner, { tone: 'danger' });
  add(s.copyright, meta.owner.copyright, { tone: 'warn' });
  add(s.taken, meta.times.taken, { tone: 'warn', mono: true });
  add(s.digitized, meta.times.digitized, { tone: 'warn', mono: true });
  add(s.modified, meta.times.modified, { tone: 'warn', mono: true });
  add(s.software, meta.device.software);
  if (meta.hasThumbnail) add(s.thumbnail, s.yes, { tone: 'warn', hint: s.thumbnailHint });
  if (meta.orientation) add(s.orientation, orientationLabel(meta.orientation));

  const personal = rows.filter((r) => r.tone === 'danger' || r.tone === 'warn').length;
  const summary = meta.gps
    ? { tone: 'danger' as const, text: s.summaryLocation }
    : personal > 0
      ? { tone: 'warn' as const, text: s.summaryPersonal(personal) }
      : { tone: 'ok' as const, text: s.summaryClean };

  const sections: ReadoutSection[] = [];
  if (rows.length) sections.push({ kind: 'rows', title: s.privacySummary, rows });

  const others = meta.blocks.map((kind) => BLOCK_LABELS[kind]).filter((l): l is string => !!l);
  if (others.length)
    sections.push({ kind: 'note', tone: 'info', text: s.otherBlocks(others.join(s.listJoin)) });

  const tableRows = meta.tags.map((tag) => [
    GROUP_LABELS[tag.group],
    tag.name,
    tag.value ?? s.binary,
  ]);
  if (tableRows.length) {
    sections.push({
      kind: 'table',
      title: s.allFields,
      columns: [s.group, s.field, s.value],
      rows: tableRows.slice(0, MAX_TABLE_ROWS),
    });
    if (tableRows.length > MAX_TABLE_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.moreFields(MAX_TABLE_ROWS, tableRows.length),
      });
    }
  } else {
    sections.push({ kind: 'note', tone: 'ok', text: s.noFields });
  }

  if (summary.tone !== 'ok' || others.length) {
    const strippable =
      meta.container === 'jpeg' || meta.container === 'png' || meta.container === 'webp';
    sections.push({ kind: 'note', tone: 'info', text: strippable ? s.removeAdvice : s.heicNote });
  }
  return { summary, sections };
}
