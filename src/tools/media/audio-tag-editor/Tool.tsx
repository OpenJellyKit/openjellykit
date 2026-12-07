'use client';

import { FileAudio, ImageOff, RotateCcw, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/download';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  TextArea,
  TextInput,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  EMPTY_FIELDS,
  checkCoverSize,
  endTagNotice,
  frameLabel,
  isChanged,
  lostLine,
  openMp3,
  readCover,
  sampleMp3,
  saveMp3,
  streamLine,
  type Cover,
  type OpenedMp3,
  type TagFields,
} from './logic';
import { s } from './strings';

type Open = { file: Blob; info: OpenedMp3 };

const COVER_TYPES = ['image/jpeg', 'image/png', '.jpg', '.jpeg', '.png'];

/*
 * Other audio files are let in on purpose, so that the tool can refuse them by
 * name and say that it edits MP3s; the drop area alone would skip them with a
 * bare "not a supported type". The extensions cover systems that give such
 * files no type.
 */
const OTHER_AUDIO = [
  'audio/*',
  '.flac',
  '.wav',
  '.ogg',
  '.oga',
  '.opus',
  '.m4a',
  '.m4b',
  '.aac',
  '.aif',
  '.aiff',
  '.wma',
  '.mka',
  '.webm',
  '.amr',
];

const TEXT_FIELDS: { key: Exclude<keyof TagFields, 'comment'>; label: string; hint?: string }[] = [
  { key: 'title', label: s.title },
  { key: 'artist', label: s.artist },
  { key: 'album', label: s.album },
  { key: 'albumArtist', label: s.albumArtist },
  { key: 'composer', label: s.composer },
  { key: 'genre', label: s.genre },
  { key: 'year', label: s.year, hint: s.yearHint },
  { key: 'track', label: s.track, hint: s.trackHint },
  { key: 'disc', label: s.disc, hint: s.discHint },
];

/** A cover for the sample, drawn here so that no image file ships with the tool. */
async function sampleCover(): Promise<Cover | null> {
  let canvas: ReturnType<typeof createCanvas> | null = null;
  try {
    canvas = createCanvas(400, 400);
    const context = context2d(canvas);
    const sky = context.createLinearGradient(0, 0, 0, 400);
    sky.addColorStop(0, '#1d3557');
    sky.addColorStop(1, '#e76f51');
    context.fillStyle = sky;
    context.fillRect(0, 0, 400, 400);
    context.fillStyle = '#f4a261';
    context.beginPath();
    context.arc(200, 250, 90, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#264653';
    context.fillRect(0, 280, 400, 120);
    const blob = await canvasToBlob(canvas, 'image/png');
    return readCover(new Uint8Array(await blob.arrayBuffer()));
  } catch {
    // The sample still shows every tag without its picture.
    return null;
  } finally {
    releaseCanvas(canvas);
  }
}

function coverKind(cover: Cover): string {
  return cover.mime.replace('image/', '').toUpperCase();
}

/*
 * A custom layout: the tags of one file are the person's own content, edited
 * in a form beside the cover, so neither the visual nor the converter shell
 * fits, and nothing goes in the address. The audio is never read into memory:
 * the new file is the new tag followed by a slice of the original.
 */
export default function AudioTagEditor() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [open, setOpen] = useState<Open | null>(null);
  const [fields, setFields] = useState<TagFields>(EMPTY_FIELDS);
  const [cover, setCoverState] = useState<Cover | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const job = useRef(0);
  const coverJob = useRef(0);
  const mounted = useRef(true);
  const shownUrl = useRef<string | null>(null);

  useEffect(() => {
    // Set again on every mount: StrictMode (and a reused subtree) runs the cleanup
    // and then mounts the same component again, which must not stay marked gone.
    mounted.current = true;
    return () => {
      mounted.current = false;
      job.current += 1;
      coverJob.current += 1;
      if (shownUrl.current) URL.revokeObjectURL(shownUrl.current);
      shownUrl.current = null;
    };
  }, []);

  /** Sets the cover and the address of its preview together, letting go of the old one. */
  function setCover(next: Cover | null) {
    if (shownUrl.current) URL.revokeObjectURL(shownUrl.current);
    if (!mounted.current) {
      shownUrl.current = null;
      return;
    }
    const url = next
      ? URL.createObjectURL(new Blob([next.data.slice()], { type: next.mime }))
      : null;
    shownUrl.current = url;
    setCoverState(next);
    setCoverUrl(url);
  }

  async function load(file: Blob, name: string) {
    const ticket = ++job.current;
    setError(null);
    setSaved(null);
    setBusy(s.reading);
    try {
      const info = await openMp3(file, name);
      if (ticket !== job.current) return;
      setOpen({ file, info });
      setFields(info.fields);
      setCover(info.cover);
    } catch (caught) {
      if (ticket === job.current) {
        setOpen(null);
        setError(caught);
      }
    } finally {
      if (ticket === job.current) setBusy(null);
    }
  }

  function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    void load(file, file.name);
  }

  async function trySample() {
    const ticket = ++job.current;
    setBusy(s.reading);
    try {
      const bytes = await sampleMp3(await sampleCover());
      if (ticket !== job.current) return;
      await load(new Blob([bytes], { type: 'audio/mpeg' }), s.sampleName);
    } catch (caught) {
      if (ticket === job.current) {
        setError(caught);
        setBusy(null);
      }
    }
  }

  async function takeCover(files: File[]) {
    const file = files[0];
    if (!file) return;
    const ticket = ++coverJob.current;
    setError(null);
    setSaved(null);
    try {
      checkCoverSize(file.size);
      const next = readCover(new Uint8Array(await file.arrayBuffer()));
      if (ticket !== coverJob.current) return;
      setCover(next);
    } catch (caught) {
      if (ticket === coverJob.current) setError(caught);
    }
  }

  async function save() {
    if (!open) return;
    setError(null);
    setSaved(null);
    setBusy(s.saving);
    try {
      const blob = await saveMp3(open.file, open.info, fields, cover);
      downloadBlob(blob, open.info.name);
      setSaved(s.saved(open.info.name, blob.size));
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(null);
    }
  }

  function revert() {
    if (!open) return;
    setFields(open.info.fields);
    setCover(open.info.cover);
    setSaved(null);
    setError(null);
  }

  const info = open?.info ?? null;
  const changed = info ? isChanged(info, fields, cover) : false;

  return (
    <ToolLayout>
      <Dropzone
        accept={[...(runtime?.files?.accept ?? []), ...OTHER_AUDIO]}
        multiple={false}
        onFiles={take}
        title={info ? s.changeFile : s.dropTitle}
        hint={s.dropHint}
        compact={Boolean(info)}
        disabled={busy !== null}
      />
      {busy ? <ProgressBar value={null} label={busy} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      {info ? (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Pane title={s.tagsPane}>
              <div className="grid gap-3 sm:grid-cols-2">
                {TEXT_FIELDS.map(({ key, label, hint }) => (
                  <TextInput
                    key={key}
                    label={label}
                    hint={hint}
                    value={fields[key]}
                    onChange={(value) => setFields((current) => ({ ...current, [key]: value }))}
                  />
                ))}
                <TextArea
                  className="sm:col-span-2"
                  label={s.comment}
                  value={fields.comment}
                  onChange={(value) => setFields((current) => ({ ...current, comment: value }))}
                  mono={false}
                  rows={3}
                />
              </div>
            </Pane>
            <div className="grid content-start gap-4">
              <Pane title={s.coverPane}>
                <div className="grid gap-3">
                  {cover && coverUrl ? (
                    <figure className="grid gap-2">
                      <img
                        src={coverUrl}
                        alt={s.coverAlt(info.name)}
                        className="mx-auto max-h-64 w-auto max-w-full rounded-md border border-line"
                      />
                      <figcaption className="text-center text-sm text-ink-soft">
                        {s.coverFacts(coverKind(cover), cover.data.length)}
                      </figcaption>
                    </figure>
                  ) : (
                    <p className="flex items-center justify-center gap-2 py-6 text-sm text-ink-soft">
                      <ImageOff aria-hidden="true" className="size-4" />
                      {s.noCover}
                    </p>
                  )}
                  <Dropzone
                    accept={COVER_TYPES}
                    multiple={false}
                    paste={false}
                    compact
                    onFiles={(files) => void takeCover(files)}
                    title={s.chooseCover}
                    hint={s.chooseCoverHint}
                    disabled={busy !== null}
                  />
                  {cover || info.cover ? (
                    <div className="flex flex-wrap gap-2">
                      {cover ? (
                        <Button
                          size="sm"
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => setCover(null)}
                        >
                          {s.removeCover}
                        </Button>
                      ) : null}
                      {info.cover && cover !== info.cover ? (
                        <Button
                          size="sm"
                          icon={<Undo2 aria-hidden="true" />}
                          onClick={() => setCover(info.cover)}
                        >
                          {s.undoCover}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Pane>
              <Pane title={s.filePane}>
                <div className="grid gap-3 text-sm">
                  <ul className="grid gap-1 text-ink-soft">
                    <li>{streamLine(info.stream, info.vbr)}</li>
                    <li>{info.version ? s.sourceTag(`2.${info.version}`) : s.noTag}</li>
                    <li>{s.writesAs}</li>
                  </ul>
                  {info.hasV1 ? <Notice tone="info">{s.v1Removed}</Notice> : null}
                  {endTagNotice(info) ? <Notice tone="info">{endTagNotice(info)}</Notice> : null}
                  {info.extraTags > 0 ? (
                    <Notice tone="info">{s.extraTags(info.extraTags)}</Notice>
                  ) : null}
                  {info.kept.length > 0 ? (
                    <div>
                      <p className="font-medium">{s.keptIntro}</p>
                      <ul className="mt-1 list-disc pl-5 text-ink-soft">
                        {info.kept.map((note, index) => (
                          <li key={index}>{frameLabel(note)}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {info.lost.length > 0 ? (
                    <Notice tone="warn" title={s.lostIntro}>
                      <ul className="list-disc pl-5">
                        {info.lost.map((note, index) => (
                          <li key={index}>{lostLine(note)}</li>
                        ))}
                      </ul>
                    </Notice>
                  ) : null}
                  {info.changed.length > 0 ? (
                    <Notice tone="warn" title={s.changedIntro}>
                      <ul className="list-disc pl-5">
                        {info.changed.map((note, index) => (
                          <li key={index}>{lostLine(note)}</li>
                        ))}
                      </ul>
                    </Notice>
                  ) : null}
                  {info.renamed.length > 0 ? (
                    <Notice tone="warn" title={s.renamedIntro}>
                      <ul className="list-disc pl-5">
                        {info.renamed.map((note, index) => (
                          <li key={index}>{frameLabel(note)}</li>
                        ))}
                      </ul>
                    </Notice>
                  ) : null}
                </div>
              </Pane>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Save aria-hidden="true" />}
              onClick={() => void save()}
              disabled={busy !== null}
            >
              {s.save}
            </Button>
            <Button
              icon={<RotateCcw aria-hidden="true" />}
              onClick={revert}
              disabled={!changed || busy !== null}
            >
              {s.revert}
            </Button>
          </div>
        </>
      ) : !busy ? (
        <Pane title={s.tagsPane}>
          <EmptyState
            icon={<FileAudio aria-hidden="true" />}
            title={s.emptyTitle}
            actions={
              <Button icon={<Sparkles aria-hidden="true" />} onClick={() => void trySample()}>
                {s.trySample}
              </Button>
            }
          >
            {s.emptyText}
          </EmptyState>
        </Pane>
      ) : null}
      <div role="status" aria-live="polite">
        {saved ? <Notice tone="ok">{saved}</Notice> : null}
      </div>
    </ToolLayout>
  );
}
