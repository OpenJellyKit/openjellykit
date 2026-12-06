'use client';

import { ArrowDown, ArrowUp, Check, ChevronUp, Mic, MicOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { detectPitch } from '@/engines/audio-analysis';
import {
  audioConstraints,
  captureProblem,
  createAudioTap,
  detectCapture,
  listDevices,
  NO_SOUND_NOTICE,
  openStream,
  peakOf,
  SilenceWatch,
  toDbfs,
  watchDevices,
  type AudioTap,
  type CaptureDevice,
  type CaptureHandle,
} from '@/engines/media-capture';
import { isAbortError, ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Select,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  PitchSteadier,
  hertzText,
  needlePosition,
  readPitch,
  signedCents,
  tuningStrings,
  verdictText,
  type Reading,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: no shell listens to a microphone. The microphone opens
 * only from a tap (iOS needs that) with the browser's sound processing off,
 * since noise suppression treats a held note as noise to remove. Its tracks
 * end on Stop, on a device change, on leaving the page and on unmount.
 */

/** Holds two periods of 30 Hz up to 96 kHz, and steadies low notes at 44.1 and 48 kHz. */
const TAP_SIZE = 8192;
/** Analysing about 30 times a second is plenty for a needle, and spares phones. */
const ANALYSE_EVERY_MS = 30;
/** The spoken summary changes at most this often, so a screen reader is not flooded. */
const ANNOUNCE_EVERY_MS = 1500;

type Phase = 'off' | 'starting' | 'live';
type Shown = { reading: Reading; holding: boolean };

export default function GuitarTuner() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() => {
    const support = detectCapture();
    return (
      captureProblem(support, { userMedia: true }) ??
      (support.webAudio ? null : new ToolError(s.noAudio))
    );
  });
  const [phase, setPhase] = useState<Phase>('off');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noSound, setNoSound] = useState(false);
  const [devices, setDevices] = useState<CaptureDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const handleRef = useRef<CaptureHandle | null>(null);
  const tapRef = useRef<AbortController | null>(null);
  const audioRef = useRef<AudioTap | null>(null);
  const steadierRef = useRef(new PitchSteadier());
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  const micOff = useCallback(() => {
    tapRef.current?.abort();
    tapRef.current = null;
    audioRef.current?.close();
    audioRef.current = null;
    handleRef.current?.stop();
    handleRef.current = null;
    steadierRef.current.reset();
    setShown(null);
  }, []);

  useEffect(() => {
    if (problem) return;
    // The list is read once a microphone is open, when the browser gives the
    // names: before that it holds nothing worth choosing from.
    const unwatch = watchDevices((list) => setDevices(list.microphones));
    return () => {
      unwatch();
      micOff();
    };
  }, [problem, micOff]);

  // Analysis runs on animation frames and re-renders only when what is shown changes.
  useEffect(() => {
    if (phase !== 'live') return;
    let frame = 0;
    let lastAnalysis = -Infinity;
    let lastKey = '';
    let lastSpoken = '';
    let lastAnnounced = -Infinity;
    let silent = false;
    const watch = new SilenceWatch();
    const step = (time: number) => {
      const tap = audioRef.current;
      if (tap && time - lastAnalysis >= ANALYSE_EVERY_MS) {
        lastAnalysis = time;
        const samples = tap.read();
        if (watch.push(toDbfs(peakOf(samples)), time) !== silent) {
          silent = !silent;
          setNoSound(silent);
        }
        const steady = steadierRef.current.push(detectPitch(samples, tap.sampleRate), time);
        const { tuning, a4 } = valuesRef.current;
        const reading = steady ? readPitch(steady.frequency, tuning, a4) : null;
        const key = reading
          ? code`${reading.note}|${reading.cents}|${hertzText(reading.frequency)}|${reading.stringIndex}|${steady?.holding}`
          : '';
        if (key !== lastKey) {
          lastKey = key;
          setShown(reading && steady ? { reading, holding: steady.holding } : null);
        }
        const spoken = reading ? s.announce(reading.note, verdictText(reading)) : '';
        if (spoken && spoken !== lastSpoken && time - lastAnnounced >= ANNOUNCE_EVERY_MS) {
          lastSpoken = spoken;
          lastAnnounced = time;
          setAnnouncement(spoken);
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // iOS may hold the audio clock until a tap; any tap on the page starts it.
    const wake = () => audioRef.current?.resume();
    window.addEventListener('pointerdown', wake);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', wake);
      setNoSound(false);
    };
  }, [phase]);

  async function turnOn(nextDeviceId: string) {
    micOff();
    setError(null);
    setNotice(null);
    setPhase('starting');
    const opening = new AbortController();
    tapRef.current = opening;
    try {
      const handle = await openStream(
        {
          source: 'microphone',
          constraints: {
            audio: audioConstraints({ deviceId: nextDeviceId || undefined, voice: false }),
            video: false,
          },
        },
        { signal: opening.signal },
      );
      tapRef.current = null;
      const tap = createAudioTap(handle.stream, { size: TAP_SIZE });
      if (!tap) {
        handle.stop();
        throw new ToolError(s.noAudio);
      }
      handleRef.current = handle;
      audioRef.current = tap;
      handle.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (handleRef.current !== handle) return;
        micOff();
        setPhase('off');
        setNotice(s.micEnded);
      });
      setPhase('live');
      // Names are only given once permission has been granted.
      setDevices((await listDevices()).microphones);
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      tapRef.current = null;
      setError(caught);
      setPhase('off');
    }
  }

  function turnOff() {
    micOff();
    setPhase('off');
    setAnnouncement('');
  }

  if (problem) {
    return (
      <ToolLayout>
        <ErrorNotice error={problem} />
        <Notice>{s.privacy}</Notice>
      </ToolLayout>
    );
  }

  const live = phase === 'live';
  const strings = tuningStrings(values.tuning, values.a4);
  const reading = shown?.reading ?? null;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm
          fields={fields}
          values={values}
          layout="row"
          onChange={(key, value) => set(key, value)}
        />
        {devices.length > 1 ? (
          <Select
            label={s.microphone}
            value={deviceId}
            disabled={phase === 'starting'}
            options={[
              { value: '', label: s.defaultMicrophone },
              ...devices.map((device) => ({ value: device.id, label: device.label })),
            ]}
            onChange={(next) => {
              setDeviceId(next);
              if (live) void turnOn(next);
            }}
          />
        ) : null}
      </Card>

      <Pane
        title={s.tunerPane}
        actions={
          live ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<MicOff aria-hidden="true" />}
              onClick={turnOff}
            >
              {s.turnOff}
            </Button>
          ) : null
        }
      >
        {live ? (
          <div className="flex flex-col gap-5">
            {noSound ? (
              <Notice tone="warn" role="status" title={NO_SOUND_NOTICE.message}>
                {NO_SOUND_NOTICE.hint}
              </Notice>
            ) : null}
            <div className="flex flex-col items-center gap-1 text-center">
              {reading ? (
                <>
                  <p className="text-6xl font-semibold tabular">{reading.note}</p>
                  <p className="text-sm text-ink-soft tabular">
                    {s.readingLine(hertzText(reading.frequency), signedCents(reading.cents))}
                  </p>
                  <p className="text-xs text-ink-faint tabular">
                    {reading.stringIndex === null
                      ? s.targetNote(reading.target.label, hertzText(reading.target.frequency))
                      : s.targetString(reading.target.label, hertzText(reading.target.frequency))}
                  </p>
                </>
              ) : (
                <>
                  <p aria-hidden="true" className="text-6xl font-semibold text-ink-faint">
                    {code`–`}
                  </p>
                  <p className="text-sm text-ink-soft">{s.listening}</p>
                </>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <div
                role="meter"
                aria-label={s.offsetMeter}
                aria-valuemin={-50}
                aria-valuemax={50}
                aria-valuenow={reading ? Math.max(-50, Math.min(50, reading.cents)) : 0}
                aria-valuetext={reading ? verdictText(reading) : s.listening}
                className="relative h-8 overflow-hidden rounded-md border border-line bg-sunken"
              >
                {/* The in-tune zone, ±3 cents of 100. */}
                <div className="absolute inset-y-0 left-[47%] w-[6%] bg-ok-soft" />
                <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                {reading ? (
                  <div
                    className={
                      reading.verdict === 'in-tune'
                        ? 'absolute inset-y-0 w-1.5 -translate-x-1/2 rounded-full bg-ok'
                        : 'absolute inset-y-0 w-1.5 -translate-x-1/2 rounded-full bg-accent'
                    }
                    style={{ left: code`${needlePosition(reading.cents) * 100}%` }}
                  />
                ) : null}
              </div>
              <div className="flex justify-between text-xs text-ink-faint" aria-hidden="true">
                <span>{s.flatEnd}</span>
                <span>{signedCents(0)}</span>
                <span>{s.sharpEnd}</span>
              </div>
            </div>

            <p className="flex min-h-7 items-center justify-center gap-2 text-lg font-medium">
              {reading ? (
                <>
                  {reading.verdict === 'in-tune' ? (
                    <Check aria-hidden="true" className="size-5 text-ok" />
                  ) : reading.verdict === 'flat' ? (
                    <ArrowUp aria-hidden="true" className="size-5 text-accent-text" />
                  ) : (
                    <ArrowDown aria-hidden="true" className="size-5 text-accent-text" />
                  )}
                  <span>{verdictText(reading)}</span>
                </>
              ) : null}
            </p>
            {shown?.holding ? (
              <p className="text-center text-xs text-ink-faint">{s.holding}</p>
            ) : null}
          </div>
        ) : (
          <EmptyState
            icon={<Mic aria-hidden="true" />}
            title={s.offTitle}
            actions={
              <Button
                variant="primary"
                icon={<Mic aria-hidden="true" />}
                disabled={phase === 'starting'}
                onClick={() => void turnOn(deviceId)}
              >
                {phase === 'starting' ? s.starting : s.turnOn}
              </Button>
            }
          >
            {s.offText}
          </EmptyState>
        )}

        {strings.length > 0 ? (
          <div className="mt-5 flex flex-col gap-2">
            <h4 className="label-caps text-ink-soft">{s.stringsHeading}</h4>
            <ol className="grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-1.5">
              {strings.map((string, index) => {
                const nearest = live && reading?.stringIndex === index;
                return (
                  <li
                    key={code`${string.number}-${string.label}`}
                    aria-current={nearest ? 'true' : undefined}
                    className={
                      nearest
                        ? 'flex flex-col items-center rounded-md border-2 border-accent bg-accent-soft py-1.5 font-semibold'
                        : 'flex flex-col items-center rounded-md border-2 border-line py-1.5'
                    }
                  >
                    <span className="sr-only">
                      {s.stringItem(string.number, string.label, hertzText(string.frequency))}
                    </span>
                    <span className="text-xs text-ink-faint tabular" aria-hidden="true">
                      {string.number}
                    </span>
                    <span className="text-base tabular" aria-hidden="true">
                      {string.label}
                    </span>
                    {nearest ? (
                      <span className="flex items-center text-xs text-accent-text">
                        <ChevronUp aria-hidden="true" className="size-3.5" />
                        <span className="sr-only">{s.nearestString}</span>
                      </span>
                    ) : (
                      <span aria-hidden="true" className="h-[1.125rem]" />
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </Pane>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {notice ? (
        <Notice tone="warn" role="status">
          {notice}
        </Notice>
      ) : null}
      <p className="text-sm text-ink-soft">{s.hint}</p>
      <Notice>{s.privacy}</Notice>
    </ToolLayout>
  );
}
