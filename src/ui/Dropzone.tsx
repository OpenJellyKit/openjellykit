'use client';

import { Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentType, type DragEvent } from 'react';
import { cx } from '@/lib/cx';
import { filesFromDataTransfer, matchesAccept } from '@/lib/files';
import { resolveLimits } from '@/lib/limits';
import { pickerNoun, type PickerNoun } from './dropzone-kind';
import type { DropzoneRefusalProps } from './DropzoneRefusal';
import { useToolFileTarget } from './file-target';
import { useToolRuntime } from './tool-runtime';
import { s } from '@/strings/ui/dropzone';

/** Cached lazy component once loaded. */
let cachedRefusal: ComponentType<DropzoneRefusalProps> | null = null;

type RefusalBatch = {
  files: File[];
  ticket: number;
  failed: boolean;
};

/** The words on the touch-screen picker button: "Choose PDFs", "Choose an image". */
function chooseWords(noun: PickerNoun, multiple: boolean): string {
  switch (noun) {
    case 'pdf':
      return multiple ? s.choosePdfs : s.choosePdf;
    case 'image':
      return multiple ? s.chooseImages : s.chooseImage;
    case 'audio':
      return multiple ? s.chooseAudioFiles : s.chooseAudioFile;
    case 'video':
      return multiple ? s.chooseVideos : s.chooseVideo;
    default:
      return multiple ? s.chooseFiles : s.chooseFile;
  }
}

export type DropzoneProps = {
  /** MIME types, wildcards and extensions: ['image/*', '.heic']. Empty accepts all. */
  accept?: readonly string[];
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  /** Main line, e.g. "Drop PDFs here". */
  title?: string;
  /** Second line. Defaults to a hint about choosing and pasting. */
  hint?: string;
  /** A short single-row variant for when files are already listed. */
  compact?: boolean;
  disabled?: boolean;
  /**
   * Also take files pasted anywhere on the page, and files dropped on the page
   * outside this area. Default true.
   */
  paste?: boolean;
  /** Called when files are dragged over the zone, for preloading post-drop UI. */
  onDragEnter?: () => void;
  className?: string;
};

/**
 * The file entry point for a tool: drag and drop, a native file picker that is
 * fully keyboard operable, and paste. Files are read locally; nothing uploads.
 *
 * It is also where the site sends files meant for the tool: ones handed over
 * from the file launcher, and ones dropped or pasted elsewhere on the page.
 * A file it cannot take is offered back to the launcher, which knows a tool
 * that can.
 */
export function Dropzone({
  accept = [],
  multiple = true,
  onFiles,
  title,
  hint,
  compact,
  disabled,
  paste = true,
  onDragEnter: onDragEnterProp,
  className,
}: DropzoneProps) {
  const runtime = useToolRuntime();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [wasDisabled, setWasDisabled] = useState(Boolean(disabled));
  if (wasDisabled !== Boolean(disabled)) {
    setWasDisabled(Boolean(disabled));
    if (disabled) setDragging(false);
  }
  useEffect(() => {
    if (disabled) depth.current = 0;
  }, [disabled]);
  const [refused, setRefused] = useState<RefusalBatch | null>(null);
  const [RefusalView, setRefusalView] = useState<ComponentType<DropzoneRefusalProps> | null>(
    () => cachedRefusal,
  );
  // Each intake replaces what an earlier one said, even if that is still being worked out.
  const intake = useRef(0);

  function explain(files: File[], ticket: number) {
    setRefused({ files, ticket, failed: false });
    if (cachedRefusal) return;
    void import('./DropzoneRefusal')
      .then(({ DropzoneRefusal }) => {
        cachedRefusal = DropzoneRefusal;
        setRefusalView(() => DropzoneRefusal);
      })
      .catch(() => {
        // The explaining code could not be loaded (a tab left open across a release, say): still
        // say the file was not added, with the way to every tool.
        if (intake.current !== ticket) return;
        setRefused({ files, ticket, failed: true });
      });
  }

  function take(incoming: File[]) {
    if (disabled || incoming.length === 0) return;
    const accepted = incoming.filter((file) => matchesAccept(file, accept));
    const rejected = incoming.filter((file) => !matchesAccept(file, accept));
    const chosen = multiple ? accepted : accepted.slice(0, 1);
    intake.current += 1;
    const ticket = intake.current;
    setRefused(null);
    if (rejected.length > 0) explain(rejected, ticket);
    if (chosen.length > 0) onFiles(chosen);
  }

  function clearRefusal() {
    intake.current += 1;
    setRefused(null);
  }

  function dismiss() {
    clearRefusal();
    // The button that had focus is gone: hand focus back to the picker it was about.
    inputRef.current?.focus();
  }

  // Pasted files, files dropped elsewhere on the page and files handed over
  // from the launcher all arrive through here, already matched to `accept`.
  // A drop area that is switched off still says what the tool takes: files
  // given to the page meanwhile are kept ready, not turned away.
  useToolFileTarget({ accept, multiple, paste, paused: disabled, receive: take });

  function onDragEnter(event: DragEvent) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setDragging(true);
    onDragEnterProp?.();
  }

  function onDragLeave() {
    if (disabled) {
      depth.current = 0;
      setDragging(false);
      return;
    }
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    take(filesFromDataTransfer(event.dataTransfer));
  }

  const noun = pickerNoun(accept);
  // The limit the shells enforce, from meta.ts (or the site's default), said before anyone hits it.
  const maxFiles =
    multiple && runtime ? resolveLimits(runtime.limits, runtime.files).maxFiles : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        onDragEnter={onDragEnter}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        data-dropzone=""
        data-dragging={(!disabled && dragging) || undefined}
        className={cx(
          'group relative rounded-xl border-[1.5px] border-dashed border-field bg-surface shade',
          'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
          // A file held over the zone: it lights up and its icon lifts to meet it.
          'data-dragging:border-solid data-dragging:border-accent data-dragging:bg-accent-soft data-dragging:ring-4 data-dragging:ring-accent/15',
          // Pointed at, it warms to the accent: the same answer as a held file, said quietly.
          disabled ? 'opacity-50' : 'hover:border-accent hover:bg-accent-soft/40',
          className,
        )}
      >
        <label
          htmlFor={inputId}
          className={cx(
            'flex cursor-pointer items-center text-center',
            compact
              ? 'min-h-12 justify-center gap-2 px-4 py-2.5'
              : 'flex-col justify-center gap-1 px-6 py-10 [@media(hover:none)_and_(pointer:coarse)]:px-4 [@media(hover:none)_and_(pointer:coarse)]:py-4',
            disabled && 'cursor-not-allowed',
          )}
        >
          {compact ? (
            <>
              <Upload
                aria-hidden="true"
                className="size-4 text-ink-faint glide group-data-dragging:-translate-y-1 group-data-dragging:text-accent-text"
              />
              <span className="text-sm font-medium text-ink">
                {title ?? (multiple ? s.addMoreFiles : s.addDifferentFile)}
              </span>
            </>
          ) : (
            <>
              {/* With a mouse: drop, choose or paste. Hidden where nothing can be dragged in. */}
              <span className="flex flex-col items-center gap-1 [@media(hover:none)_and_(pointer:coarse)]:hidden">
                {/* The icon stands on a small tile, as the marks of the categories do. */}
                <span
                  className={cx(
                    'mb-2.5 flex size-11 items-center justify-center rounded-lg border border-line bg-sunken text-ink-soft shadow-lift inset-shadow-lit shade group-data-dragging:border-accent-line group-data-dragging:bg-surface',
                    !disabled &&
                      'group-hover:border-accent-line group-hover:bg-surface group-hover:text-accent-text',
                  )}
                >
                  <Upload
                    aria-hidden="true"
                    className="size-5 glide group-data-dragging:-translate-y-1 group-data-dragging:text-accent-text"
                  />
                </span>
                <span className="text-[15px] font-semibold text-ink">
                  {title ?? (multiple ? s.dropFilesHere : s.dropFileHere)}
                </span>
                <span className="text-[13px] text-ink-faint">
                  {hint ?? (multiple ? s.chooseFilesHint : s.chooseFileHint)}
                </span>
              </span>
              {/* On a touch screen with no hover: one large button that opens the picker. */}
              <span
                data-touch-picker
                className="hidden w-full flex-col items-center gap-2 [@media(hover:none)_and_(pointer:coarse)]:flex"
              >
                <span className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-[15px] font-medium text-on-accent shadow-lift inset-shadow-key group-has-focus-visible:bg-accent-strong">
                  <Upload aria-hidden="true" className="size-5" />
                  {chooseWords(noun, multiple)}
                </span>
                <span className="text-[13px] text-ink-faint">
                  {noun === 'image' || noun === 'video' ? s.fromPhotosCameraOrFiles : s.fromFiles}
                </span>
              </span>
              {maxFiles !== undefined ? (
                <span className="text-[13px] text-ink-faint">{s.upToFiles(maxFiles)}</span>
              ) : null}
            </>
          )}
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            multiple={multiple}
            disabled={disabled}
            accept={accept.length > 0 ? accept.join(',') : undefined}
            className="sr-only"
            onChange={(event) => {
              take([...(event.target.files ?? [])]);
              // Allow choosing the same file again.
              event.target.value = '';
            }}
          />
        </label>
      </div>
      {refused && RefusalView ? (
        <RefusalView
          key={refused.ticket}
          refused={refused.files}
          accept={accept}
          runtime={runtime}
          onDismiss={dismiss}
          onFindTool={clearRefusal}
        />
      ) : refused?.failed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-ink"
        >
          <p className="font-medium">
            {refused.files.length === 1 && refused.files[0]
              ? s.notAddedOne(refused.files[0].name)
              : s.notAddedMany(refused.files.length)}
          </p>
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the kit may not import the site's Link; a full load is fine */}
            <a href="/" className="underline">
              {s.findAnotherTool}
            </a>
            <button type="button" onClick={dismiss} className="min-h-11 px-2 text-ink-soft">
              {s.dismiss}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
