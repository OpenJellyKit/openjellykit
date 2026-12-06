'use client';

import { Download, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playSynth, renderWav, type Playback } from '@/engines/tone-synth';
import { downloadBlob } from '@/lib/download';
import { isAbortError } from '@/lib/errors';
import {
  Button,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import { dialPlan, dialReadout, wavName } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: none of the shells plays sound. The options stay out of
 * the address because the number may be private; the readout and any error
 * are worked out from them on every change.
 */
export default function DtmfToneGenerator() {
  const { values, set } = useFieldValues(fields);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const playback = useRef<Playback | null>(null);
  const job = useRef<AbortController | null>(null);

  const outcome = useMemo(() => {
    try {
      const plan = dialPlan(values);
      return { plan, readout: dialReadout(plan, values), error: null };
    } catch (error) {
      return { plan: null, readout: null, error };
    }
  }, [values]);

  // A change of options stops the sound, so what is heard always matches what is shown.
  const change: typeof set = (key, value) => {
    playback.current?.stop();
    setActionError(null);
    set(key, value);
  };

  useEffect(
    () => () => {
      playback.current?.stop();
      job.current?.abort();
    },
    [],
  );

  function togglePlay() {
    if (playing) {
      playback.current?.stop();
      return;
    }
    if (!outcome.plan) return;
    setActionError(null);
    try {
      playback.current = playSynth(
        outcome.plan.spec,
        () => {
          playback.current = null;
          setPlaying(false);
          setSilent(false);
        },
        setSilent,
      );
      setSilent(false);
      setPlaying(true);
    } catch (error) {
      setActionError(error);
    }
  }

  async function download() {
    if (rendering) {
      job.current?.abort();
      return;
    }
    const { plan } = outcome;
    if (!plan) return;
    setActionError(null);
    const controller = new AbortController();
    job.current = controller;
    setRendering(true);
    try {
      const blob = await renderWav(plan.spec, values.bitDepth, controller.signal);
      downloadBlob(blob, wavName(plan.items));
    } catch (error) {
      if (!isAbortError(error)) setActionError(error);
    } finally {
      setRendering(false);
      job.current = null;
    }
  }

  const error = outcome.error ?? actionError;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Pane title={s.options}>
          <FieldsForm fields={fields} values={values} onChange={change} layout="stack" />
        </Pane>
        <div className="flex min-w-0 flex-col gap-4">
          <Notice tone="warn">{s.volumeWarning}</Notice>
          <Pane title={s.result}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  icon={playing ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
                  onClick={togglePlay}
                  disabled={!outcome.readout}
                  aria-pressed={playing}
                >
                  {playing ? s.stop : s.play}
                </Button>
                <Button
                  icon={<Download aria-hidden="true" />}
                  onClick={() => void download()}
                  disabled={!outcome.readout}
                >
                  {rendering ? s.cancel : s.download}
                </Button>
              </div>
              {rendering ? <ProgressBar value={null} label={s.rendering} /> : null}
              {playing ? (
                <p role="status" className="text-sm text-ink-soft">
                  {silent ? s.silent : s.playing}
                </p>
              ) : null}
              {error ? <ErrorNotice error={error} /> : null}
              {outcome.readout ? <Readout data={outcome.readout} /> : null}
            </div>
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
