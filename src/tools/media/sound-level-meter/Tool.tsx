'use client';

import { Mic, MicOff, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  audioConstraints,
  captureProblem,
  createLevelMeter,
  detectCapture,
  listDevices,
  NO_SOUND_NOTICE,
  openStream,
  SilenceWatch,
  watchDevices,
  type CaptureDevice,
  type CaptureHandle,
  type LevelMeter,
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
  FLOOR_DB,
  LevelSession,
  TIME_CONSTANT_MS,
  durationText,
  historyPoints,
  historySummary,
  levelFraction,
  levelText,
  processingWarning,
  type LevelSnapshot,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: no shell listens to a microphone. The microphone opens
 * only from a tap (iOS needs that), with the browser's sound processing
 * turned off where it allows, and its tracks end on Stop, on a device change,
 * on leaving the page and on unmount. The bar moves every animation frame,
 * straight in the DOM; the figures and the graph re-render five times a second.
 */

const REFRESH_MS = 200;
const GRAPH = { width: 600, height: 160 };
const GRID_DB = [-20, -40, -60];

type Phase = 'off' | 'starting' | 'live';

export default function SoundLevelMeter() {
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
  const [kept, setKept] = useState<string | null>(null);
  const [devices, setDevices] = useState<CaptureDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [snapshot, setSnapshot] = useState<LevelSnapshot | null>(null);
  const [noSound, setNoSound] = useState(false);

  const handleRef = useRef<CaptureHandle | null>(null);
  const meterRef = useRef<LevelMeter | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const sessionRef = useRef(new LevelSession(TIME_CONSTANT_MS[values.response]));
  const barRef = useRef<HTMLDivElement>(null);
  const peakRef = useRef<HTMLDivElement>(null);

  const micOff = useCallback(() => {
    openingRef.current?.abort();
    openingRef.current = null;
    meterRef.current?.close();
    meterRef.current = null;
    handleRef.current?.stop();
    handleRef.current = null;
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

  useEffect(() => {
    sessionRef.current.setTimeConstant(TIME_CONSTANT_MS[values.response]);
  }, [values.response]);

  useEffect(() => {
    if (phase !== 'live') return;
    let frame = 0;
    let lastRefresh = -Infinity;
    let silent = false;
    const watch = new SilenceWatch();
    const step = (time: number) => {
      const meter = meterRef.current;
      const session = sessionRef.current;
      if (meter) {
        const level = meter.read();
        session.push(level, time);
        if (watch.push(level.rmsDb, time) !== silent) {
          silent = !silent;
          setNoSound(silent);
        }
        const now = session.snapshot();
        if (now && barRef.current && peakRef.current) {
          barRef.current.style.transform = code`scaleX(${levelFraction(now.current)})`;
          peakRef.current.style.left = code`${levelFraction(now.peak) * 100}%`;
        }
        if (time - lastRefresh >= REFRESH_MS) {
          lastRefresh = time;
          setSnapshot(now);
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // iOS may hold the audio clock until a tap; any tap on the page starts it.
    const wake = () => meterRef.current?.resume();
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
    setKept(null);
    setPhase('starting');
    const opening = new AbortController();
    openingRef.current = opening;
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
      openingRef.current = null;
      const meter = createLevelMeter(handle.stream);
      if (!meter) {
        handle.stop();
        throw new ToolError(s.noAudio);
      }
      handleRef.current = handle;
      meterRef.current = meter;
      const track = handle.stream.getAudioTracks()[0];
      setKept(track ? processingWarning(track.getSettings()) : null);
      track?.addEventListener('ended', () => {
        if (handleRef.current !== handle) return;
        micOff();
        setPhase('off');
        setNotice(s.micEnded);
      });
      sessionRef.current.reset();
      setSnapshot(null);
      setPhase('live');
      // Names are only given once permission has been granted.
      setDevices((await listDevices()).microphones);
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      openingRef.current = null;
      setError(caught);
      setPhase('off');
    }
  }

  function turnOff() {
    micOff();
    setPhase('off');
    setSnapshot(sessionRef.current.snapshot());
  }

  function resetPeak() {
    sessionRef.current.resetPeak();
    setSnapshot(sessionRef.current.snapshot());
  }

  function resetAll() {
    sessionRef.current.reset();
    setSnapshot(null);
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
  const startButton = (
    <Button
      variant="primary"
      icon={<Mic aria-hidden="true" />}
      disabled={phase === 'starting'}
      onClick={() => void turnOn(deviceId)}
    >
      {phase === 'starting' ? s.starting : s.turnOn}
    </Button>
  );
  const history = snapshot?.history ?? [];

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
        title={s.meterPane}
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
        {live || snapshot ? (
          <div className="flex flex-col gap-5">
            {live ? null : <div className="flex justify-center">{startButton}</div>}
            {live && noSound ? (
              <Notice tone="warn" role="status" title={NO_SOUND_NOTICE.message}>
                {NO_SOUND_NOTICE.hint}
              </Notice>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm text-ink-soft">{s.current}</span>
                <span className="text-4xl font-semibold tabular">
                  {snapshot ? levelText(snapshot.current) : s.silent}
                </span>
              </div>
              <div
                role="meter"
                aria-label={s.levelMeter}
                aria-valuemin={FLOOR_DB}
                aria-valuemax={0}
                aria-valuenow={
                  snapshot
                    ? Math.round(Math.max(FLOOR_DB, Math.min(0, snapshot.current)))
                    : FLOOR_DB
                }
                aria-valuetext={snapshot ? levelText(snapshot.current) : s.silent}
                className="relative h-4 overflow-hidden rounded-full bg-sunken"
              >
                <div
                  ref={barRef}
                  className="absolute inset-0 origin-left bg-accent"
                  style={{
                    transform: code`scaleX(${snapshot ? levelFraction(snapshot.current) : 0})`,
                  }}
                />
                <div
                  ref={peakRef}
                  className="absolute inset-y-0 w-0.5 -translate-x-full bg-ink"
                  style={{ left: code`${snapshot ? levelFraction(snapshot.peak) * 100 : 0}%` }}
                />
              </div>
              <div
                className="flex justify-between text-xs text-ink-faint tabular"
                aria-hidden="true"
              >
                <span>{s.axisLabel(FLOOR_DB)}</span>
                <span>{s.axisLabel(-40)}</span>
                <span>{s.axisLabel(0)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
              <div className="flex flex-col">
                <span className="text-sm text-ink-soft">{s.peakHold}</span>
                <span className="text-xl font-semibold tabular">
                  {snapshot ? levelText(snapshot.peak) : s.silent}
                </span>
                <span className="text-xs text-ink-faint">{s.peakHint}</span>
              </div>
              <Button size="sm" icon={<RotateCcw aria-hidden="true" />} onClick={resetPeak}>
                {s.resetPeak}
              </Button>
            </div>
            {snapshot?.clipped ? (
              <Notice tone="warn" role="status">
                {s.clipping}
              </Notice>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <h4 className="label-caps text-ink-soft">{s.sessionHeading}</h4>
                <Button size="sm" variant="ghost" onClick={resetAll}>
                  {s.resetAll}
                </Button>
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: s.minimum, value: snapshot ? levelText(snapshot.minimum) : s.silent },
                  { label: s.average, value: snapshot ? levelText(snapshot.average) : s.silent },
                  { label: s.maximum, value: snapshot ? levelText(snapshot.maximum) : s.silent },
                  { label: s.measuredFor, value: durationText(snapshot?.durationMs ?? 0) },
                ].map((item) => (
                  <div key={item.label} className="flex flex-col">
                    <dt className="text-xs text-ink-soft">{item.label}</dt>
                    <dd className="font-medium tabular">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-ink-faint">{s.averageHint}</p>
            </div>

            <div className="flex flex-col gap-2">
              <h4 className="label-caps text-ink-soft">{s.historyHeading}</h4>
              <div className="relative h-40 rounded-md border border-line bg-sunken">
                <svg
                  role="img"
                  aria-label={historySummary(history)}
                  viewBox={code`0 0 ${GRAPH.width} ${GRAPH.height}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 size-full"
                >
                  {GRID_DB.map((db) => {
                    const y = (1 - levelFraction(db)) * GRAPH.height;
                    return (
                      <line
                        key={db}
                        x1={0}
                        x2={GRAPH.width}
                        y1={y}
                        y2={y}
                        className="text-line-strong"
                        stroke="currentColor"
                        strokeDasharray="4 4"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                  {history.length > 1 ? (
                    <polyline
                      points={historyPoints(history, GRAPH.width, GRAPH.height)}
                      fill="none"
                      className="text-accent"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : null}
                </svg>
                {GRID_DB.map((db) => (
                  <span
                    key={db}
                    aria-hidden="true"
                    className="absolute left-1 -translate-y-1/2 text-xs text-ink-faint tabular"
                    style={{ top: code`${(1 - levelFraction(db)) * 100}%` }}
                  >
                    {s.axisLabel(db)}
                  </span>
                ))}
              </div>
              <p className="text-xs text-ink-faint">
                {history.length > 1 ? s.graphCaption : s.historyEmpty}
              </p>
            </div>
          </div>
        ) : (
          <EmptyState icon={<Mic aria-hidden="true" />} title={s.offTitle} actions={startButton}>
            {s.offText}
          </EmptyState>
        )}
      </Pane>

      {error ? <ErrorNotice error={error} /> : null}
      {notice ? (
        <Notice tone="warn" role="status">
          {notice}
        </Notice>
      ) : null}
      {kept ? (
        <Notice tone="warn" role="status">
          {kept}
        </Notice>
      ) : null}
      <Notice>{s.relativeNote}</Notice>
      <p className="text-sm text-ink-soft">{s.processingOff}</p>
      <Notice>{s.privacy}</Notice>
    </ToolLayout>
  );
}
