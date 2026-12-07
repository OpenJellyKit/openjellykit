'use client';

import {
  Bold,
  ClipboardPaste,
  Code,
  Eraser,
  FileText,
  FolderOpen,
  Heading,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Sparkles,
  SquareCode,
  Strikethrough,
  Table,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { renderMarkdown } from '@/engines/markdown';
import { readClipboardText } from '@/lib/clipboard';
import { readText } from '@/lib/files';
import { lineCount } from '@/lib/text';
import {
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  ProgressBar,
  SafeHtml,
  TextArea,
  ToolLayout,
  toast,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import { applyFormat, exportHtml, fileStem, type Edit, type FormatAction } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * An editor with a live preview fits none of the shells, so it is composed
 * from the kit. It keeps nothing: the text lives in memory for the life of the
 * tab, and the page asks before it is closed with unsaved work.
 */

const TOOLBAR: { action: FormatAction; label: string; icon: ReactNode }[] = [
  { action: 'heading', label: s.heading, icon: <Heading aria-hidden="true" /> },
  { action: 'bold', label: s.bold, icon: <Bold aria-hidden="true" /> },
  { action: 'italic', label: s.italic, icon: <Italic aria-hidden="true" /> },
  { action: 'strike', label: s.strike, icon: <Strikethrough aria-hidden="true" /> },
  { action: 'code', label: s.code, icon: <Code aria-hidden="true" /> },
  { action: 'link', label: s.link, icon: <Link2 aria-hidden="true" /> },
  { action: 'quote', label: s.quote, icon: <Quote aria-hidden="true" /> },
  { action: 'bullets', label: s.bullets, icon: <List aria-hidden="true" /> },
  { action: 'numbers', label: s.numbers, icon: <ListOrdered aria-hidden="true" /> },
  { action: 'tasks', label: s.tasks, icon: <ListChecks aria-hidden="true" /> },
  { action: 'codeBlock', label: s.codeBlock, icon: <SquareCode aria-hidden="true" /> },
  { action: 'table', label: s.table, icon: <Table aria-hidden="true" /> },
];

const SHORTCUTS: Record<string, FormatAction> = { b: 'bold', i: 'italic', k: 'link' };
const PLACEHOLDERS = { linkText: s.linkText, cell: s.cell };

export default function MarkdownEditor() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [text, setText] = useState('');
  const [saved, setSaved] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  const inputTicket = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      inputTicket.current += 1;
    };
  }, []);

  const showEditor = values.view !== 'preview';
  const showPreview = values.view !== 'write';
  const options = useMemo(
    () => ({ gfm: values.gfm, breaks: values.breaks }),
    [values.gfm, values.breaks],
  );

  const job = useMemo(() => ({ text, options, on: showPreview }), [text, options, showPreview]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current) =>
      current.on && current.text ? renderMarkdown(current.text, current.options) : '',
    150,
  );

  // Ask before the tab closes with work that has not been saved as a file.
  const unsaved = text !== '' && text !== saved;
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    const area = editor.current;
    if (!selection || !area) return;
    pendingSelection.current = null;
    area.focus();
    area.setSelectionRange(selection[0], selection[1]);
  });

  function take(next: string): boolean {
    inputTicket.current += 1;
    // Text is in: there will be something to save, so the bar is fetched now.
    if (next) preloadResultBar();
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
    return !tooLarge;
  }

  function format(action: FormatAction) {
    const area = editor.current;
    const current: Edit = {
      text,
      start: area?.selectionStart ?? text.length,
      end: area?.selectionEnd ?? text.length,
    };
    const next = applyFormat(current, action, PLACEHOLDERS);
    if (take(next.text)) pendingSelection.current = [next.start, next.end];
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const action = SHORTCUTS[event.key.toLowerCase()];
    if (!action) return;
    event.preventDefault();
    format(action);
  }

  async function openFiles(files: readonly File[]) {
    const file = files[0];
    if (!file) return;
    const ticket = (inputTicket.current += 1);
    const tooLarge = checkTextFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    try {
      const content = await readText(file);
      if (!mounted.current || inputTicket.current !== ticket) return;
      if (take(content)) setSaved(content);
    } catch (caught) {
      if (!mounted.current || inputTicket.current !== ticket) return;
      setRefusal(caught);
    }
  }

  async function paste() {
    const ticket = (inputTicket.current += 1);
    const content = await readClipboardText();
    if (!mounted.current || inputTicket.current !== ticket) return;
    if (content === null) toast(s.pasteFailed, { tone: 'danger' });
    else take(content);
  }

  const stem = fileStem(text, s.untitled.toLowerCase());
  const words = text.split(/\s+/).filter(Boolean).length;
  const html = outcome?.ok ? outcome.value : '';

  const preview = (
    <Pane
      title={s.previewTitle}
      className={values.view === 'preview' ? undefined : 'min-w-0'}
      bodyClassName="max-h-[70vh] overflow-auto"
    >
      {pending && text ? <ProgressBar label={s.rendering} /> : null}
      {outcome && !outcome.ok ? (
        <ErrorNotice error={outcome.error} />
      ) : text && html ? (
        <SafeHtml
          html={html}
          className="min-w-0 text-[15px] leading-7 break-words text-ink [&_a]:text-accent-text [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_blockquote]:text-ink-soft [&_code]:rounded [&_code]:bg-sunken [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px] [&_h1]:mt-5 [&_h1]:mb-3 [&_h1]:border-b [&_h1]:border-line [&_h1]:pb-1 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1:first-child]:mt-0 [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:border-b [&_h2]:border-line [&_h2]:pb-1 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:font-semibold [&_hr]:my-5 [&_hr]:border-line [&_img]:max-w-full [&_li]:my-0.5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-sunken [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-3 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:bg-sunken [&_th]:px-3 [&_th]:py-1 [&_th]:font-semibold [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6"
        />
      ) : values.view === 'preview' && !text ? (
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={false}
          paste={false}
          title={s.dropTitle}
          hint={s.dropHint}
          onFiles={(files) => void openFiles(files)}
        />
      ) : (
        <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyPreview}>
          {s.emptyPreviewHint}
        </EmptyState>
      )}
    </Pane>
  );

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex flex-wrap items-center gap-1">
          <IconButton
            label={s.openFile}
            icon={<FolderOpen aria-hidden="true" />}
            onClick={() => fileInput.current?.click()}
          />
          <IconButton
            label={s.pasteText}
            icon={<ClipboardPaste aria-hidden="true" />}
            onClick={() => void paste()}
          />
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => take(s.sample)}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!text}
            onClick={() => {
              inputTicket.current += 1;
              setText('');
              setRefusal(null);
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept={runtime?.files?.accept.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              void openFiles(files);
            }}
          />
        </div>
      </Card>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <div className={values.view === 'split' ? 'grid gap-4 lg:grid-cols-2' : 'grid gap-4'}>
        {showEditor ? (
          <Pane
            title={s.editorTitle}
            flush
            className="min-w-0"
            footer={<span>{s.stats(words, text ? lineCount(text) : 0)}</span>}
          >
            <div
              role="toolbar"
              aria-label={s.formatting}
              className="flex flex-wrap gap-0.5 border-b border-line px-1.5 py-1"
            >
              {TOOLBAR.map((item) => (
                <IconButton
                  key={item.action}
                  label={item.label}
                  icon={item.icon}
                  size="sm"
                  onClick={() => format(item.action)}
                />
              ))}
            </div>
            <TextArea
              ref={editor}
              label={s.editorLabel}
              hideLabel
              bare
              value={text}
              onChange={take}
              onKeyDown={onKeyDown}
              placeholder={s.editorPlaceholder}
              className="h-[60vh] min-h-72"
            />
          </Pane>
        ) : null}
        {showPreview ? preview : null}
      </div>

      {text ? (
        <LazyResultBar
          status="done"
          label={s.resultBar}
          headline={unsaved ? s.notYetSaved : s.savedAsFile}
          detail={s.stats(words, lineCount(text))}
          text={{
            value: text,
            filename: `${stem}.md`,
            mime: 'text/markdown',
            copyLabel: s.copyMarkdown,
          }}
          alternatives={[
            {
              label: s.downloadHtml,
              filename: `${stem}.html`,
              mime: 'text/html',
              content: () => exportHtml(text, options, s.untitled),
            },
          ]}
          // Saved as a file: the page stops asking before it is closed.
          onSaved={() => setSaved(text)}
          next={runtime?.next}
        />
      ) : null}
      <Notice tone="info">{s.notSaved}</Notice>
    </ToolLayout>
  );
}
