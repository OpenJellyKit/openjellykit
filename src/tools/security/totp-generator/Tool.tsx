'use client';

import { KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  buildOtpauth,
  groupCode,
  randomSecret,
  resolveConfig,
  totpAt,
  type TotpConfig,
  type TotpState,
} from './logic';
import { fields } from './options';
import { qrMatrix } from './qr';
import { s } from './strings';

/*
 * Codes change with the clock, so no shell fits: a generator shell shows a value that would go
 * stale. The secret is kept in component state only (never in the address or in storage).
 */

const TICK_MS = 250;

function useTotp(config: TotpConfig | null) {
  const [state, setState] = useState<{ config: TotpConfig; value: TotpState } | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!config) return;
    let alive = true;
    const tick = () => {
      totpAt(config, Date.now()).then(
        (value) => {
          if (!alive) return;
          setError(null);
          setState((previous) =>
            previous?.config === config &&
            previous.value.code === value.code &&
            previous.value.secondsLeft === value.secondsLeft
              ? previous
              : { config, value },
          );
        },
        (reason: unknown) => alive && setError(reason),
      );
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [config]);
  return { value: state?.config === config ? state.value : null, error };
}

function QrCode({ text, label }: { text: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matrix = useMemo(() => {
    try {
      return { ok: true as const, value: qrMatrix(text) };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [text]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matrix.ok) return;
    const { size, dark } = matrix.value;
    const quiet = 4;
    const scale = Math.max(2, Math.floor(240 / (size + quiet * 2)));
    const side = (size + quiet * 2) * scale;
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext('2d');
    if (!context) return;
    // A QR code is read as dark on light whatever the page theme.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, side, side);
    context.fillStyle = '#000000';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (dark(x, y)) context.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
      }
    }
  }, [matrix]);

  if (!matrix.ok) return <ErrorNotice error={matrix.error} />;
  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={s.qrAlt(label)}
      className="mx-auto h-auto w-full max-w-[240px] rounded-md border border-line"
    />
  );
}

export default function TotpGenerator() {
  const { values, set } = useFieldValues(fields);

  const resolved = useMemo(() => {
    try {
      return { config: resolveConfig(values), error: null };
    } catch (error) {
      return { config: null, error };
    }
  }, [values]);
  const config = resolved.config;
  const { value, error: runError } = useTotp(config);
  const link = config ? buildOtpauth(config) : '';
  const label = config ? config.issuer || config.account || s.unnamedAccount : '';

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-4">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<RefreshCw aria-hidden="true" />}
            onClick={() => set('secret', randomSecret())}
          >
            {s.newSecret}
          </Button>
          <Button variant="ghost" disabled={!values.secret} onClick={() => set('secret', '')}>
            {s.clear}
          </Button>
        </div>
        {config?.fromLink ? <Notice tone="info">{s.fromLink}</Notice> : null}
      </Card>

      {resolved.error ? <ErrorNotice error={resolved.error} /> : null}
      {runError ? <ErrorNotice error={runError} /> : null}

      {!config ? (
        resolved.error ? null : (
          <EmptyState icon={<KeyRound aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            title={s.currentCode}
            actions={
              value ? (
                <CopyButton text={value.code} what={s.copyCode} label={s.copyCode} size="sm" />
              ) : null
            }
          >
            <div className="flex flex-col gap-4">
              <p
                className="font-mono text-4xl font-semibold tracking-wider text-ink tabular sm:text-5xl"
                aria-live="polite"
                aria-atomic="true"
              >
                {value ? groupCode(value.code) : ' '}
              </p>
              <ProgressBar
                value={value ? value.secondsLeft / config.period : null}
                label={s.timeLeft}
              />
              <p className="text-sm text-ink-soft">
                {value ? s.secondsLeft(value.secondsLeft) : ' '}
              </p>
              <p className="flex items-baseline gap-2 text-sm text-ink-soft">
                <span>{s.nextCode}</span>
                <span className="font-mono text-ink tabular">
                  {value ? groupCode(value.next) : ''}
                </span>
              </p>
            </div>
          </Pane>

          <Pane
            title={s.setupQr}
            actions={
              <CopyButton
                text={config.secretText}
                what={s.copySecret}
                label={s.copySecret}
                size="sm"
              />
            }
          >
            <div className="flex flex-col gap-3">
              <QrCode text={link} label={label} />
              <Notice tone="warn" title={s.setupLink}>
                <span className="flex items-start gap-2">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {s.qrWarning}
                </span>
              </Notice>
              <p className="font-mono text-xs break-all text-ink-soft">{link}</p>
              <div>
                <CopyButton text={link} what={s.copyLink} label={s.copyLink} size="sm" />
              </div>
            </div>
          </Pane>
        </div>
      )}
    </ToolLayout>
  );
}
