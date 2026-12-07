'use client';

import { useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { code } from '@/lib/strings';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { epubFileName, startingLanguage } from './epub';
import type { EpubWorkerApi } from './epub.worker';
import { pageRanges, requireText } from './logic';
import { fields } from './options';
import { readPdfBook, type PdfBook } from './read';
import { s } from './strings';

const worker = createWorkerClient<EpubWorkerApi>(
  () => new Worker(new URL('./epub.worker.ts', import.meta.url), { type: 'module' }),
);

/** Chapters listed under the result; the rest are counted. */
const LISTED_CHAPTERS = 40;

type Loaded = { name: string; book: PdfBook };
type Details = { title: string; author: string; language: string };
type Made = {
  name: string;
  blob: Blob;
  chapters: string[];
  source: 'bookmarks' | 'headings' | 'pages';
  missing: ('bookmarks' | 'headings')[];
  dropped: number;
  emptyPages: number[];
};
type Busy = { label: string; value: number | null };

function randomUuid(): string {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof webCrypto?.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function newIdentifier(): string {
  return code`urn:uuid:${randomUuid()}`;
}

export default function PdfToEpub() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values: options, set } = useFieldValues(fields);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [details, setDetails] = useState<Details>({ title: '', author: '', language: 'en' });
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [made, setMade] = useState<Made | null>(null);
  const abort = useRef<AbortController | null>(null);
  // One identifier per opened PDF, so remaking the same book keeps it.
  const identifier = useRef(newIdentifier());

  useEffect(() => () => abort.current?.abort(), []);

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    setMade(null);
    if (refusal) {
      setError(refusal);
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setLoaded(null);
    setBusy({ label: s.loadingEngine, value: null });
    try {
      const book = await readPdfBook(await readBytes(file), {
        signal: controller.signal,
        onPage: (done, total) =>
          setBusy({ label: s.readingPage(done + 1, total), value: done / total }),
      });
      requireText(book.pages);
      identifier.current = newIdentifier();
      setLoaded({ name: file.name, book });
      setDetails({
        title: book.title ?? file.name.replace(/\.pdf$/i, '').trim(),
        author: book.author ?? '',
        language: startingLanguage(book.language, navigator.language),
      });
    } catch (thrown) {
      if (!isAbortError(thrown)) setError(thrown);
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setBusy(null);
      }
    }
  }

  async function make() {
    if (!loaded) return;
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setMade(null);
    setBusy({ label: s.making, value: null });
    try {
      const result = await worker.run(
        (api) =>
          api.make(
            loaded.book.pages,
            loaded.book.outline,
            { ...details, identifier: identifier.current, modified: new Date() },
            options,
          ),
        controller.signal,
      );
      const name = epubFileName(loaded.name);
      setMade({
        name,
        blob: new Blob([result.bytes as Uint8Array<ArrayBuffer>], { type: 'application/epub+zip' }),
        chapters: result.chapters,
        source: result.source,
        missing: result.missing,
        dropped: result.dropped,
        emptyPages: result.emptyPages,
      });
    } catch (thrown) {
      if (!isAbortError(thrown)) setError(thrown);
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setBusy(null);
      }
    }
  }

  function edit(key: keyof Details, value: string) {
    setMade(null);
    setDetails((previous) => ({ ...previous, [key]: value }));
  }

  const summary =
    made === null
      ? ''
      : made.source === 'bookmarks'
        ? s.summaryBookmarks(made.chapters.length)
        : made.source === 'headings'
          ? s.summaryHeadings(made.chapters.length)
          : s.summaryPages(made.chapters.length);

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={loaded !== null}
        disabled={busy !== null}
      />
      {busy !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <ProgressBar value={busy.value} label={busy.label} className="min-w-48 flex-1" />
          <span className="text-sm text-ink-soft">{busy.label}</span>
          <Button size="sm" onClick={() => abort.current?.abort()}>
            {s.cancel}
          </Button>
        </div>
      )}
      {error !== null && <ErrorNotice error={error} />}
      {loaded !== null && (
        <Pane title={s.detailsTitle} footer={s.fileFacts(loaded.name, loaded.book.pageCount)}>
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label={s.title}
                value={details.title}
                onChange={(value) => edit('title', value)}
                hint={s.titleHint}
                maxLength={500}
              />
              <TextInput
                label={s.author}
                value={details.author}
                onChange={(value) => edit('author', value)}
                hint={s.authorHint}
                maxLength={500}
              />
              <TextInput
                label={s.language}
                value={details.language}
                onChange={(value) => edit('language', value)}
                hint={s.languageHint}
                maxLength={35}
                spellCheck={false}
                autoCapitalize="off"
              />
            </div>
            <FieldsForm
              fields={fields}
              values={options}
              onChange={(key, value) => {
                setMade(null);
                set(key, value);
              }}
              layout="grid"
            />
            <Notice tone="info">{s.whatCarries}</Notice>
            <div>
              <Button variant="primary" disabled={busy !== null} onClick={() => void make()}>
                {s.make}
              </Button>
            </div>
          </div>
        </Pane>
      )}
      <div role="status" aria-live="polite">
        {made !== null && (
          <Pane title={s.resultTitle}>
            <div className="flex flex-col gap-4">
              <p className="font-medium">{summary}</p>
              {made.missing.includes('bookmarks') && <Notice tone="warn">{s.noBookmarks}</Notice>}
              {made.missing.includes('headings') && made.source === 'pages' && (
                <Notice tone="warn">{s.noHeadings}</Notice>
              )}
              {made.emptyPages.length > 0 && (
                <Notice tone="warn">
                  {s.emptyPages(made.emptyPages.length, pageRanges(made.emptyPages))}
                </Notice>
              )}
              {made.dropped > 0 && (
                <p className="text-sm text-ink-soft">{s.droppedLines(made.dropped)}</p>
              )}
              <div>
                <DownloadButton
                  filename={made.name}
                  content={made.blob}
                  label={s.download(made.name)}
                  variant="primary"
                />
              </div>
              <div>
                <h3 className="label-caps mb-2">{s.chapterList}</h3>
                <ol className="list-decimal space-y-1 pl-6 text-sm">
                  {made.chapters.slice(0, LISTED_CHAPTERS).map((title, index) => (
                    <li key={index}>{title}</li>
                  ))}
                </ol>
                {made.chapters.length > LISTED_CHAPTERS && (
                  <p className="mt-2 text-sm text-ink-soft">
                    {s.moreChapters(made.chapters.length - LISTED_CHAPTERS)}
                  </p>
                )}
              </div>
            </div>
          </Pane>
        )}
      </div>
    </ToolLayout>
  );
}
