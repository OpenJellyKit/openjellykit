'use client';

import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ToolError, isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import {
  Button,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  Notice,
  NumberInput,
  Pane,
  ProgressBar,
  Select,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  ReadingQueue,
  SentenceBook,
  onDeviceVoices,
  pickVoice,
  sameLanguage,
  voiceId,
  type QueueProblem,
  type QueueState,
  type Speaker,
  type SpeechSettings,
  type Timers,
  type VoiceInfo,
} from './logic';
import { fields } from './options';
import { readPdfPages } from './read';
import { s } from './strings';

/** How long to wait for a browser to list its voices before saying it has none. */
const VOICE_WAIT_MS = 3000;
/** Least time between re-renders while pages arrive. */
const PAGE_RENDER_MS = 200;

const timers: Timers = {
  set: (run, ms) => window.setTimeout(run, ms),
  clear: (handle) => window.clearTimeout(handle as number),
};

function speechAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.speechSynthesis === 'object' &&
    window.speechSynthesis !== null &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

type Voices =
  | { kind: 'unsupported' }
  | { kind: 'checking' }
  | { kind: 'ready'; all: number; local: VoiceInfo[] };

/** The browser's voices, as they arrive: some engines list them only after `voiceschanged`. */
function useVoices(): { voices: Voices; byId: { current: Map<string, SpeechSynthesisVoice> } } {
  const [voices, setVoices] = useState<Voices>(() =>
    speechAvailable() ? { kind: 'checking' } : { kind: 'unsupported' },
  );
  const byId = useRef(new Map<string, SpeechSynthesisVoice>());
  useEffect(() => {
    if (!speechAvailable()) return;
    const synth = window.speechSynthesis;
    const read = (final: boolean) => {
      let list: SpeechSynthesisVoice[] = [];
      try {
        list = synth.getVoices();
      } catch {
        list = [];
      }
      if (list.length === 0 && !final) return;
      const map = new Map<string, SpeechSynthesisVoice>();
      const infos: VoiceInfo[] = [];
      for (const voice of list) {
        const id = voiceId(voice);
        map.set(id, voice);
        infos.push({
          id,
          name: voice.name,
          lang: voice.lang,
          local: voice.localService === true,
          isDefault: voice.default === true,
        });
      }
      byId.current = map;
      setVoices({ kind: 'ready', all: list.length, local: onDeviceVoices(infos) });
    };
    read(false);
    const changed = () => read(true);
    synth.addEventListener('voiceschanged', changed);
    const timer = window.setTimeout(() => {
      setVoices((current) => (current.kind === 'checking' ? (read(true), current) : current));
    }, VOICE_WAIT_MS);
    return () => {
      synth.removeEventListener('voiceschanged', changed);
      window.clearTimeout(timer);
    };
  }, []);
  return { voices, byId };
}

/**
 * `speechSynthesis` as the reading queue drives it. Only a voice the browser
 * marks as on-device is ever used: with no voice set, an engine would pick its
 * default, which may be an online one.
 */
function browserSpeaker(voices: () => Map<string, SpeechSynthesisVoice>): Speaker {
  // Held until they end: some engines drop the events of an utterance that
  // nothing references any more.
  const live = new Set<SpeechSynthesisUtterance>();
  return {
    speak(text, settings, events) {
      const voice = voices().get(settings.voice);
      if (!voice || voice.localService !== true) {
        events.onError('voice-unavailable');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = settings.rate;
      const done = () => live.delete(utterance);
      utterance.onstart = () => events.onStart();
      utterance.onend = () => {
        done();
        events.onEnd();
      };
      utterance.onerror = (event) => {
        done();
        events.onError(event.error || 'unknown');
      };
      utterance.onpause = () => events.onPause();
      utterance.onresume = () => events.onResume();
      live.add(utterance);
      window.speechSynthesis.speak(utterance);
    },
    cancel() {
      live.clear();
      window.speechSynthesis.cancel();
    },
    pause() {
      window.speechSynthesis.pause();
    },
    resume() {
      window.speechSynthesis.resume();
    },
  };
}

function problemText(problem: QueueProblem): string {
  switch (problem.kind) {
    case 'silent':
      return s.problemSilent;
    case 'interrupted':
      return s.problemInterrupted;
    case 'hidden':
      return s.problemHidden;
    case 'skipped':
      return s.problemSkipped;
    case 'failed':
      return s.problemFailed(problem.code);
  }
}

type Doc = { name: string; book: SentenceBook; language: string | null };

/** What a screen reader hears when reading starts, pauses, stops or ends; not every sentence. */
const LIVE: Record<QueueState['status'], string> = {
  playing: s.liveReading,
  paused: s.livePaused,
  stopped: '',
  waiting: s.liveWaiting,
  finished: s.statusFinished,
};

const IDLE: QueueState = { status: 'stopped', index: 0, problem: null };

export default function ReadPdfAloud() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const { voices, byId } = useVoices();
  const speaker = useMemo(() => browserSpeaker(() => byId.current), [byId]);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [, setVersion] = useState(0);
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [state, setState] = useState<QueueState>(IDLE);
  // The page the person chose, and the sentence being read when they did:
  // once reading moves on from it, the view follows the reading again.
  const [view, setView] = useState({ page: 1, anchor: 0 });
  const [pageInput, setPageInput] = useState(1);
  const [chosenVoice, setChosenVoice] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const queue = useRef<ReadingQueue | null>(null);
  const highlighted = useRef<HTMLElement | null>(null);

  const local = voices.kind === 'ready' ? voices.local : [];
  const browserLanguages = typeof navigator === 'undefined' ? [] : navigator.languages;
  const automatic = pickVoice(local, doc?.language ?? null, browserLanguages);
  const voice = local.find((candidate) => candidate.id === chosenVoice) ?? automatic.voice;
  const settings: SpeechSettings = { voice: voice?.id ?? '', rate: values.rate };

  useEffect(() => {
    queue.current?.setSettings({ voice: voice?.id ?? '', rate: values.rate });
  }, [voice?.id, values.rate]);

  useEffect(
    () => () => {
      abort.current?.abort();
      queue.current?.dispose();
    },
    [],
  );

  // Phones stop speech while a page is in the background, often without an
  // event. Coming back, if the engine is silent, say so instead of waiting.
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState !== 'visible' || !speechAvailable()) return;
      const synth = window.speechSynthesis;
      if (queue.current?.current.status === 'playing' && !synth.speaking && !synth.pending) {
        queue.current.interrupt();
      }
    };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, []);

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    abort.current?.abort();
    queue.current?.dispose();
    const controller = new AbortController();
    abort.current = controller;
    const book = new SentenceBook();
    const reader = new ReadingQueue(
      speaker,
      timers,
      { count: () => book.count, text: (i) => book.text(i), complete: () => book.complete },
      settings,
      setState,
    );
    queue.current = reader;
    setState(reader.current);
    setError(null);
    setDoc(null);
    setView({ page: 1, anchor: 0 });
    setPageInput(1);
    setReading({ done: 0, total: 0 });
    let rendered = 0;
    try {
      await readPdfPages(await readBytes(file), {
        signal: controller.signal,
        onOpen: (total, language) => {
          book.open(total);
          setDoc({ name: file.name, book, language });
          setReading({ done: 0, total });
        },
        onPage: (page, paragraphs) => {
          book.addPage(page, paragraphs);
          reader.more();
          const now = performance.now();
          if (now - rendered >= PAGE_RENDER_MS || page === book.pageCount) {
            rendered = now;
            setVersion((version) => version + 1);
            setReading({ done: page, total: book.pageCount });
          }
        },
      });
      if (book.count === 0) setError(new ToolError(s.noText, { detail: s.noTextHelp }));
    } catch (thrown) {
      if (!isAbortError(thrown)) setError(thrown);
      if (book.pageCount === 0) setDoc(null);
    } finally {
      book.complete = true;
      if (abort.current === controller) {
        abort.current = null;
        setReading(null);
        reader.more();
        setVersion((version) => version + 1);
      }
    }
  }

  const book = doc?.book ?? null;
  const pageCount = book?.pageCount ?? 0;
  const hasText = (book?.count ?? 0) > 0;
  const canSpeak = voice !== null && hasText;
  const status = state.status;
  const position = book ? book.position(state.index) : null;
  const shownPage = state.index !== view.anchor && position !== null ? position.page : view.page;

  function goToPage(page: number) {
    if (!book || pageCount === 0) return;
    const target = Math.max(1, Math.min(pageCount, Math.round(page)));
    setPageInput(target);
    const first = book.firstFrom(target);
    if (first !== null) queue.current?.jump(first);
    setView({ page: target, anchor: queue.current?.current.index ?? 0 });
  }

  const statusLine =
    status === 'finished'
      ? s.statusFinished
      : status === 'waiting'
        ? s.statusWaiting
        : position === null
          ? s.statusReady
          : status === 'playing'
            ? s.statusReading(position.page, position.sentence, position.total)
            : status === 'paused'
              ? s.statusPaused(position.page, position.sentence, position.total)
              : s.statusStopped(position.page, position.sentence, position.total);

  // Bring the sentence being read into view, without moving the focus.
  useEffect(() => {
    highlighted.current?.scrollIntoView({ block: 'nearest' });
  }, [state.index, shownPage]);

  const page = book?.pages[shownPage - 1];
  const reading_ = reading;
  const showing = status !== 'finished';

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(picked) => void open(picked)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={doc !== null}
      />
      {reading_ !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <ProgressBar
            value={reading_.total > 0 ? reading_.done / reading_.total : null}
            label={s.loadingEngine}
            className="min-w-48 flex-1"
          />
          <span className="text-sm text-ink-soft">
            {reading_.total > 0
              ? s.readingPage(Math.min(reading_.done + 1, reading_.total), reading_.total)
              : s.loadingEngine}
          </span>
          <Button size="sm" onClick={() => abort.current?.abort()}>
            {s.cancel}
          </Button>
        </div>
      )}
      {error !== null && <ErrorNotice error={error} />}
      {doc !== null && (
        <>
          <Pane title={s.controlsTitle} footer={s.documentFacts(doc.name, pageCount)}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  icon={
                    status === 'playing' || status === 'waiting' ? (
                      <Pause aria-hidden="true" className="size-4" />
                    ) : (
                      <Play aria-hidden="true" className="size-4" />
                    )
                  }
                  disabled={!canSpeak}
                  onClick={() => queue.current?.toggle()}
                >
                  {status === 'playing' || status === 'waiting'
                    ? s.pause
                    : status === 'paused'
                      ? s.resume
                      : s.play}
                </Button>
                <Button
                  icon={<Square aria-hidden="true" className="size-4" />}
                  disabled={!canSpeak || status === 'stopped' || status === 'finished'}
                  onClick={() => queue.current?.stop()}
                >
                  {s.stop}
                </Button>
                <Button
                  icon={<SkipBack aria-hidden="true" className="size-4" />}
                  disabled={!hasText || state.index === 0}
                  onClick={() => queue.current?.previous()}
                >
                  {s.previousSentence}
                </Button>
                <Button
                  icon={<SkipForward aria-hidden="true" className="size-4" />}
                  disabled={!hasText || state.index >= (book?.count ?? 0) - 1}
                  onClick={() => queue.current?.next()}
                >
                  {s.nextSentence}
                </Button>
              </div>
              <p className="text-sm font-medium tabular">{statusLine}</p>
              <p className="sr-only" role="status" aria-live="polite">
                {LIVE[status]}
              </p>
              {state.problem !== null && (
                <Notice tone={state.problem.kind === 'skipped' ? 'info' : 'warn'} role="status">
                  {problemText(state.problem)}
                </Notice>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {local.length > 0 && voice !== null && (
                  <Select
                    label={s.voice}
                    value={voice.id}
                    onChange={(id) => setChosenVoice(id)}
                    options={local.map((option) => ({
                      value: option.id,
                      label: s.voiceOption(option.name, option.lang),
                    }))}
                  />
                )}
                <FieldsForm
                  fields={fields}
                  values={values}
                  onChange={(key, value) => set(key, value)}
                  layout="stack"
                />
              </div>
              {voices.kind === 'unsupported' && <Notice tone="warn">{s.noSpeech}</Notice>}
              {voices.kind === 'checking' && (
                <Notice tone="neutral" role="status">
                  {s.checkingVoices}
                </Notice>
              )}
              {voices.kind === 'ready' && voices.all === 0 && (
                <Notice tone="warn">{s.noVoices}</Notice>
              )}
              {voices.kind === 'ready' && voices.all > 0 && local.length === 0 && (
                <Notice tone="warn">{s.onlyOnline(voices.all)}</Notice>
              )}
              {voice !== null &&
                doc.language !== null &&
                !sameLanguage(voice.lang, doc.language) && (
                  <Notice tone="info">{s.noMatch(doc.language)}</Notice>
                )}
              <p className="text-sm text-ink-soft">{s.privacy}</p>
            </div>
          </Pane>
          <Pane title={s.textTitle(shownPage, Math.max(pageCount, 1))}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-2">
                <Button
                  size="sm"
                  icon={<ChevronLeft aria-hidden="true" className="size-4" />}
                  disabled={shownPage <= 1}
                  onClick={() => goToPage(shownPage - 1)}
                >
                  {s.previousPage}
                </Button>
                <Button
                  size="sm"
                  icon={<ChevronRight aria-hidden="true" className="size-4" />}
                  disabled={shownPage >= pageCount}
                  onClick={() => goToPage(shownPage + 1)}
                >
                  {s.nextPage}
                </Button>
                <form
                  className="flex items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    goToPage(pageInput);
                  }}
                >
                  <NumberInput
                    label={s.goToPage}
                    value={pageInput}
                    onChange={setPageInput}
                    min={1}
                    max={Math.max(1, pageCount)}
                    step={1}
                    className="w-32"
                  />
                  <Button size="sm" type="submit">
                    {s.go}
                  </Button>
                </form>
              </div>
              {page === undefined ? (
                <p className="text-sm text-ink-soft">{s.pageNotYet}</p>
              ) : page.length === 0 ? (
                <Notice tone="neutral">{s.pageEmpty}</Notice>
              ) : (
                <div
                  className="max-h-[60vh] scrollbar-slim overflow-y-auto rounded-md border border-line bg-surface p-4"
                  role="region"
                  aria-label={s.textTitle(shownPage, pageCount)}
                  tabIndex={0}
                >
                  {page.map((paragraph) => (
                    <p key={paragraph[0]?.index} className="mb-3 leading-relaxed last:mb-0">
                      {paragraph.map((sentence) => {
                        const on = showing && sentence.index === state.index;
                        return (
                          <span
                            key={sentence.index}
                            data-sentence={sentence.index}
                            ref={on ? highlighted : undefined}
                            aria-current={on ? 'true' : undefined}
                            className={
                              on
                                ? 'rounded-sm bg-mark-hit underline decoration-2 underline-offset-4'
                                : undefined
                            }
                          >
                            {sentence.text}{' '}
                          </span>
                        );
                      })}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </Pane>
        </>
      )}
    </ToolLayout>
  );
}
