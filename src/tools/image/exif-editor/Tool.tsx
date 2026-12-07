'use client';

import { ImageIcon, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { encodeCanvas, releaseCanvas } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { bytesToBlob, context2d, createCanvas, readBytes } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Readout,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  changesFrom,
  countChanges,
  FIELD_KEYS,
  LABELS,
  openJpeg,
  writeExif,
  type ExifFields,
  type JpegInfo,
  type TextField,
} from './logic';
import { fields } from './options';
import { s } from './strings';

type Key = TextField | 'location';
type Photo = { name: string; file: Blob; bytes: Uint8Array; info: JpegInfo };
type Saved = { blob: Blob; name: string; message: string; notes: string[] };

/** A small landscape drawn here and saved by the browser as a JPEG, then given EXIF fields. */
async function makeSample(): Promise<Uint8Array> {
  const width = 960;
  const height = 640;
  const canvas = createCanvas(width, height);
  try {
    const context = context2d(canvas);
    const sky = context.createLinearGradient(0, 0, 0, height * 0.6);
    sky.addColorStop(0, '#203a5c');
    sky.addColorStop(1, '#f2a65a');
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#ffd37a';
    context.beginPath();
    context.arc(width * 0.7, height * 0.58, 60, 0, Math.PI * 2);
    context.fill();
    const sea = context.createLinearGradient(0, height * 0.6, 0, height);
    sea.addColorStop(0, '#2c5f7c');
    sea.addColorStop(1, '#0d2235');
    context.fillStyle = sea;
    context.fillRect(0, height * 0.6, width, height * 0.4);
    context.fillStyle = '#10161d';
    for (const [x, size] of [
      [180, 1],
      [330, 0.7],
      [520, 0.85],
    ] as const) {
      context.beginPath();
      context.moveTo(x - 50 * size, height * 0.7);
      context.lineTo(x + 50 * size, height * 0.7);
      context.lineTo(x + 35 * size, height * 0.74);
      context.lineTo(x - 35 * size, height * 0.74);
      context.fill();
      context.fillRect(x - 2, height * 0.7 - 70 * size, 4, 70 * size);
    }
    const blob = await encodeCanvas(canvas, { type: 'image/jpeg', quality: 85 });
    const written = await writeExif(new Uint8Array(await blob.arrayBuffer()), {
      mode: 'edit',
      changes: {
        dateTaken: s.sampleDate,
        make: s.sampleMake,
        model: s.sampleModel,
        artist: s.sampleArtist,
        copyright: s.sampleCopyright,
        description: s.sampleDescription,
        location: { latitude: s.sampleLatitude, longitude: s.sampleLongitude },
      },
    });
    return written.bytes;
  } finally {
    releaseCanvas(canvas);
  }
}

function FieldRow({
  label,
  status,
  removed,
  onToggle,
  children,
}: {
  label: string;
  status: string | null;
  removed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 border-b border-line pb-3 last:border-b-0 last:pb-0">
      {children}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-soft" aria-live="polite">
          {status}
        </p>
        <Button size="sm" variant={removed ? 'secondary' : 'ghost'} onClick={onToggle}>
          {removed ? s.keep(label) : s.remove(label)}
        </Button>
      </div>
    </div>
  );
}

export default function ExifEditor() {
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [edited, setEdited] = useState<ExifFields | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<Key>>(new Set());
  const [removeAll, setRemoveAll] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = useObjectUrl(photo?.file);
  const latest = useRef(0);

  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  async function take(name: string, file: Blob, bytes: Uint8Array, turn: number) {
    try {
      const info = await openJpeg(bytes);
      if (turn !== latest.current) return;
      setPhoto({ name, file, bytes, info });
      setEdited(info.fields);
      setRemoved(new Set());
      setRemoveAll(false);
      setProblem(null);
      setSaved(null);
    } catch (error) {
      if (turn !== latest.current) return;
      setPhoto(null);
      setEdited(null);
      setSaved(null);
      setProblem(error);
    }
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const turn = (latest.current += 1);
    setBusy(false);
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setProblem(tooLarge);
      return;
    }
    try {
      const bytes = await readBytes(file);
      if (turn !== latest.current) return;
      await take(file.name, file, bytes, turn);
    } catch (error) {
      if (turn !== latest.current) return;
      setPhoto(null);
      setEdited(null);
      setSaved(null);
      setProblem(error);
    }
  }

  async function loadSample() {
    const turn = (latest.current += 1);
    setBusy(true);
    try {
      const bytes = await makeSample();
      if (turn !== latest.current) return;
      await take(s.sampleName, bytesToBlob(bytes, 'image/jpeg'), bytes, turn);
    } catch (error) {
      if (turn !== latest.current) return;
      setProblem(error);
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }

  function close() {
    latest.current += 1;
    setBusy(false);
    setPhoto(null);
    setEdited(null);
    setSaved(null);
    setProblem(null);
  }

  function edit(key: keyof ExifFields, value: string) {
    setEdited((current) => (current ? { ...current, [key]: value } : current));
    setSaved(null);
    setProblem(null);
  }

  function toggle(key: Key) {
    setRemoved((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setSaved(null);
    setProblem(null);
  }

  function undo() {
    if (!photo) return;
    latest.current += 1;
    setBusy(false);
    setEdited(photo.info.fields);
    setRemoved(new Set());
    setRemoveAll(false);
    setSaved(null);
    setProblem(null);
  }

  async function save() {
    if (!photo || !edited) return;
    const turn = (latest.current += 1);
    setBusy(true);
    setProblem(null);
    setSaved(null);
    try {
      const changes = changesFrom(photo.info.fields, edited, removed, photo.info.present);
      if (!removeAll && Object.keys(changes).length === 0) throw new ToolError(s.unchanged);
      const out = await writeExif(
        photo.bytes,
        removeAll
          ? { mode: 'remove-all', keepOrientation: values.keepOrientation }
          : { mode: 'edit', changes },
      );
      if (turn !== latest.current) return;
      const counts = countChanges(changes);
      const notes = [s.exifSizeChange(photo.info.exifBytes, out.exifBytes)];
      if (out.thumbnailDropped) notes.push(s.thumbnailDropped);
      setSaved({
        blob: bytesToBlob(out.bytes, 'image/jpeg'),
        name: photo.name,
        message: removeAll
          ? out.exifBytes > 0
            ? s.removedAllKeptOrientation
            : s.removedAll
          : s.saved(counts.set, counts.removed),
        notes,
      });
    } catch (error) {
      if (turn !== latest.current) return;
      setProblem(error);
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }

  function status(key: Key, changed: boolean): string | null {
    if (removed.has(key)) return s.willRemove(key === 'location' ? s.location : LABELS[key]);
    if (changed) return s.changed;
    if (photo && !photo.info.present[key]) return s.notInPhoto;
    return null;
  }

  const info = photo?.info;
  const about: ReadoutData | null = photo
    ? {
        sections: [
          {
            kind: 'rows',
            rows: [
              { label: s.fileName, value: photo.name },
              { label: s.fileSize, value: s.bytes(photo.bytes.length) },
              {
                label: s.exifSize,
                value: photo.info.exifBytes > 0 ? s.bytes(photo.info.exifBytes) : s.none,
              },
              {
                label: s.orientation,
                value:
                  photo.info.orientation === null
                    ? s.none
                    : s.orientationValue(photo.info.orientation),
              },
              { label: s.thumbnail, value: photo.info.hasThumbnail ? s.yes : s.no },
            ],
          },
        ],
      }
    : null;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
        <Dropzone
          compact
          accept={runtime?.files?.accept}
          onFiles={(files) => void open(files)}
          title={s.dropTitle}
          hint={s.dropHint}
          className="min-w-0 flex-1"
        />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            disabled={busy}
            onClick={() => void loadSample()}
          />
          <IconButton
            label={s.clear}
            icon={<X aria-hidden="true" />}
            disabled={!photo}
            onClick={close}
          />
        </div>
      </Card>

      {problem && !photo ? <ErrorNotice error={problem} /> : null}

      {photo && edited && info && about ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Pane title={s.photo}>
            <div className="flex flex-col gap-4">
              {preview ? (
                <img
                  src={preview}
                  alt={s.previewAlt(photo.name)}
                  className="max-h-80 w-full rounded-md border border-line object-contain"
                />
              ) : null}
              <Readout data={about} />
            </div>
          </Pane>

          <Pane
            title={s.fieldsTitle}
            actions={
              <IconButton
                label={s.reset}
                icon={<RotateCcw aria-hidden="true" />}
                onClick={undo}
                size="sm"
              />
            }
          >
            <div className="flex flex-col gap-4">
              {info.truncated ? <Notice tone="warn">{s.truncated}</Notice> : null}
              {info.damaged ? <Notice tone="warn">{s.damaged}</Notice> : null}
              {!info.hasExif ? <Notice tone="info">{s.noExif}</Notice> : null}
              {info.xmpLocation ? <Notice tone="warn">{s.xmpLocation}</Notice> : null}
              {info.unknownTags > 0 && !removeAll ? (
                <Notice tone="info">{s.unknownTags(info.unknownTags)}</Notice>
              ) : null}

              <Toggle
                label={s.removeAll}
                hint={s.removeAllHint}
                checked={removeAll}
                onChange={(next) => {
                  setRemoveAll(next);
                  setSaved(null);
                  setProblem(null);
                }}
              />
              {removeAll ? (
                info.orientation !== null && info.orientation !== 1 ? (
                  <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
                ) : null
              ) : (
                <div className="flex flex-col gap-3">
                  {FIELD_KEYS.map((key) => (
                    <FieldRow
                      key={key}
                      label={LABELS[key]}
                      removed={removed.has(key)}
                      status={status(key, edited[key].trim() !== info.fields[key].trim())}
                      onToggle={() => toggle(key)}
                    >
                      <TextInput
                        label={LABELS[key]}
                        value={removed.has(key) ? '' : edited[key]}
                        disabled={removed.has(key)}
                        onChange={(value) => edit(key, value)}
                        hint={key === 'dateTaken' ? s.dateHint : undefined}
                        placeholder={key === 'dateTaken' ? s.datePlaceholder : undefined}
                        inputMode={key === 'dateTaken' ? 'numeric' : undefined}
                      />
                    </FieldRow>
                  ))}
                  <FieldRow
                    label={s.location}
                    removed={removed.has('location')}
                    status={status(
                      'location',
                      edited.latitude.trim() !== info.fields.latitude.trim() ||
                        edited.longitude.trim() !== info.fields.longitude.trim(),
                    )}
                    onToggle={() => toggle('location')}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <TextInput
                        label={s.latitude}
                        value={removed.has('location') ? '' : edited.latitude}
                        disabled={removed.has('location')}
                        onChange={(value) => edit('latitude', value)}
                        hint={s.latitudeHint}
                        inputMode="decimal"
                      />
                      <TextInput
                        label={s.longitude}
                        value={removed.has('location') ? '' : edited.longitude}
                        disabled={removed.has('location')}
                        onChange={(value) => edit('longitude', value)}
                        hint={s.longitudeHint}
                        inputMode="decimal"
                      />
                    </div>
                  </FieldRow>
                </div>
              )}

              {problem ? <ErrorNotice error={problem} /> : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" disabled={busy} onClick={() => void save()}>
                  {removeAll ? s.applyRemoveAll : s.apply}
                </Button>
                {saved ? (
                  <DownloadButton
                    filename={saved.name}
                    content={saved.blob}
                    label={s.download(saved.name)}
                    variant="secondary"
                    size="md"
                  />
                ) : null}
              </div>
              <div role="status">
                {saved ? (
                  <Notice tone="ok">
                    <p>{saved.message}</p>
                    {saved.notes.map((note) => (
                      <p key={note}>{note}</p>
                    ))}
                  </Notice>
                ) : null}
              </div>
            </div>
          </Pane>
        </div>
      ) : (
        <Pane title={s.photo}>
          <EmptyState icon={<ImageIcon aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        </Pane>
      )}
    </ToolLayout>
  );
}
