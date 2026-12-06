'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ToolError } from '@/lib/errors';
import {
  Button,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Select,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useStoredState,
  type FieldsFormProps,
} from '@/ui';
import { orderVoices, pickVoice, splitSentences, type Segment, type VoiceInfo } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Phase = 'idle' | 'speaking' | 'paused';

/** How long to wait for a browser that fills its voice list late (Chrome, Safari) before saying it has none. */
const VOICE_POLLS = 12;
const VOICE_POLL_MS = 250;

function synthesis(): SpeechSynthesis | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  if (typeof SpeechSynthesisUtterance !== 'function') return undefined;
  return window.speechSynthesis;
}

const toInfo = (voice: SpeechSynthesisVoice): VoiceInfo => ({
  voiceURI: voice.voiceURI,
  name: voice.name,
  lang: voice.lang,
  localService: voice.localService,
  default: voice.default,
});

export default function TextToSpeech() {
  const synth = useMemo(synthesis, []);
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  const [wantedVoice, setWantedVoice] = useStoredState('media/text-to-speech:voice', '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [current, setCurrent] = useState<number | null>(null);
  const [ending, setEnding] = useState<string | null>(null);

  const segments = useMemo(() => splitSentences(text), [text]);
  const offered = useMemo(
    () =>
      orderVoices(
        (voices ?? []).map(toInfo),
        typeof navigator === 'undefined' ? 'en' : navigator.language,
        values.online,
      ),
    [voices, values.online],
  );
  const chosen = pickVoice(offered, wantedVoice);

  // Speech callbacks outlive renders, so they read the latest settings from refs.
  const session = useRef(0);
  const settings = useRef<{ options: Options; voice: SpeechSynthesisVoice | undefined }>({
    options: values,
    voice: undefined,
  });
  settings.current = {
    options: values,
    voice: voices?.find((voice) => voice.voiceURI === chosen?.voiceURI),
  };
  const position = useRef<number | null>(null);
  // Some engines drop an utterance that nothing references before it ends, and never call back.
  const speaking = useRef<SpeechSynthesisUtterance | null>(null);
  const highlight = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!synth) return;
    let polls = 0;
    const read = () => {
      const list = synth.getVoices();
      if (list.length > 0 || polls >= VOICE_POLLS) setVoices(list);
      return list.length > 0;
    };
    const timer = setInterval(() => {
      polls += 1;
      if (read() || polls >= VOICE_POLLS) clearInterval(timer);
    }, VOICE_POLL_MS);
    if (read()) clearInterval(timer);
    synth.addEventListener('voiceschanged', read);
    return () => {
      clearInterval(timer);
      synth.removeEventListener('voiceschanged', read);
      session.current += 1;
      synth.cancel();
    };
  }, [synth]);

  useEffect(() => {
    highlight.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  function finish(message: string | null) {
    setPhase('idle');
    setCurrent(null);
    position.current = null;
    setEnding(message);
  }

  function speakFrom(index: number, list: readonly Segment[], token: number) {
    if (!synth) return;
    const segment = list[index];
    if (!segment) {
      finish(s.finished);
      return;
    }
    const { options, voice } = settings.current;
    const utterance = new SpeechSynthesisUtterance(segment.text);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    utterance.rate = options.rate;
    utterance.pitch = options.pitch;
    utterance.volume = options.volume / 100;
    utterance.onend = () => {
      if (session.current === token) speakFrom(index + 1, list, token);
    };
    utterance.onerror = (event) => {
      if (session.current !== token) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      session.current += 1;
      finish(null);
      setError(new ToolError(s.speechFailed(event.error), { detail: s.speechFailedDetail }));
    };
    speaking.current = utterance;
    position.current = index;
    setCurrent(index);
    synth.speak(utterance);
  }

  function start(index: number) {
    if (!synth || segments.length === 0) return;
    setError(null);
    setEnding(null);
    session.current += 1;
    synth.cancel();
    // A paused engine stays paused after cancel, and would hold the next sentence.
    if (synth.paused) synth.resume();
    setPhase('speaking');
    // Called inside the click: mobile browsers only speak in answer to a gesture.
    speakFrom(Math.min(Math.max(index, 0), segments.length - 1), segments, session.current);
  }

  function stop() {
    session.current += 1;
    synth?.cancel();
    finish(s.stopped);
  }

  function pause() {
    synth?.pause();
    setPhase('paused');
  }

  function resume() {
    synth?.resume();
    setPhase('speaking');
  }

  function takeText(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  const busy = phase !== 'idle';
  const noVoice = voices !== null && !chosen;
  const onlyOnline = noVoice && voices.some((voice) => !voice.localService) && !values.online;

  let status: string;
  if (phase === 'speaking' && current !== null) status = s.progress(current + 1, segments.length);
  else if (phase === 'paused' && current !== null) status = s.paused(current + 1, segments.length);
  else if (ending) status = ending;
  else if (synth && voices === null) status = s.loadingVoices;
  else status = segments.length > 0 ? s.sentences(segments.length) : '';

  if (!synth) {
    return (
      <ToolLayout>
        <ErrorNotice error={new ToolError(s.unsupported)} />
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Pane
        title={s.textTitle}
        flush
        actions={
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => takeText(s.sample)}>
              {s.sampleButton}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || text === ''}
              onClick={() => takeText('')}
            >
              {s.clear}
            </Button>
          </>
        }
      >
        <TextArea
          bare
          hideLabel
          mono={false}
          label={s.textLabel}
          placeholder={s.placeholder}
          value={text}
          readOnly={busy}
          onChange={takeText}
          rows={8}
        />
      </Pane>
      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane title={s.voiceTitle}>
        <div className="flex flex-col gap-4">
          {offered.length > 0 && chosen ? (
            <Select
              label={s.voice}
              value={chosen.voiceURI}
              onChange={setWantedVoice}
              options={offered.map((voice) => ({
                value: voice.voiceURI,
                label: voice.localService
                  ? s.voiceOption(voice.name, voice.lang)
                  : s.voiceOnline(voice.name, voice.lang),
              }))}
            />
          ) : null}
          {noVoice ? (
            <Notice tone="warn" role="status">
              {onlyOnline ? s.onlyOnline : s.noVoices}
            </Notice>
          ) : null}
          <FieldsForm
            fields={fields}
            values={values}
            onChange={set as FieldsFormProps<typeof fields>['onChange']}
            layout="grid"
          />
          <div className="flex flex-wrap items-center gap-2">
            {phase === 'idle' ? (
              <Button
                variant="primary"
                size="lg"
                disabled={segments.length === 0 || !chosen}
                onClick={() => start(0)}
              >
                {s.speak}
              </Button>
            ) : (
              <>
                {phase === 'speaking' ? (
                  <Button variant="primary" size="lg" onClick={pause}>
                    {s.pause}
                  </Button>
                ) : (
                  <Button variant="primary" size="lg" onClick={resume}>
                    {s.resume}
                  </Button>
                )}
                <Button size="lg" onClick={stop}>
                  {s.stop}
                </Button>
                <Button
                  size="lg"
                  disabled={(current ?? 0) <= 0}
                  onClick={() => start((position.current ?? 0) - 1)}
                >
                  {s.previous}
                </Button>
                <Button
                  size="lg"
                  disabled={(current ?? 0) >= segments.length - 1}
                  onClick={() => start((position.current ?? 0) + 1)}
                >
                  {s.next}
                </Button>
              </>
            )}
          </div>
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      </Pane>

      {status ? <Notice role="status">{status}</Notice> : null}

      <Pane title={s.readingTitle}>
        {segments.length === 0 ? (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        ) : (
          <div
            role="document"
            aria-label={s.readingLabel}
            className="max-h-80 overflow-y-auto leading-relaxed break-words whitespace-pre-wrap text-ink-soft"
          >
            {renderMarked(text, segments, current, highlight)}
          </div>
        )}
      </Pane>
    </ToolLayout>
  );
}

/** The text with the sentence being read in a <mark>, underlined so color is not the only sign. */
function renderMarked(
  text: string,
  segments: readonly Segment[],
  current: number | null,
  ref: { current: HTMLElement | null },
): ReactNode[] {
  const segment = current === null ? undefined : segments[current];
  if (!segment) return [text];
  return [
    text.slice(0, segment.start),
    <mark
      key="current"
      ref={(element) => {
        ref.current = element;
      }}
      className="rounded-sm bg-accent-soft text-ink underline decoration-2 underline-offset-4"
    >
      {text.slice(segment.start, segment.end)}
    </mark>,
    text.slice(segment.end),
  ];
}
