'use client';

import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useLiveResult,
} from '@/ui';
import {
  ALGORITHM_NAMES,
  formatKeyPair,
  generateKeyMaterial,
  type Algorithm,
  type KeyMaterial,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type KeyRequest = { algorithm: Algorithm; round: number };
type TextRequest = { material: KeyMaterial; format: Options['format']; comment: string } | null;

export default function KeyPairGenerator() {
  const { values, set } = useFieldValues(fields);
  const [round, setRound] = useState(0);

  const keyRequest = useMemo<KeyRequest>(
    () => ({ algorithm: values.algorithm, round }),
    [values.algorithm, round],
  );
  const keys = useLiveResult(keyRequest, (request) => generateKeyMaterial(request.algorithm), 0);
  const material = keys.outcome?.ok ? keys.outcome.value : null;

  const textRequest = useMemo<TextRequest>(
    () => (material ? { material, format: values.format, comment: values.comment } : null),
    [material, values.format, values.comment],
  );
  const text = useLiveResult(
    textRequest,
    (request) =>
      request ? formatKeyPair(request.material, request.format, request.comment) : null,
    80,
  );

  const error =
    keys.outcome && !keys.outcome.ok
      ? keys.outcome.error
      : text.outcome?.ok === false
        ? text.outcome.error
        : null;
  const pair = text.outcome?.ok && !keys.pending ? text.outcome.value : null;
  const busy = keys.pending || !keys.outcome;

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-4 p-4">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
        <div>
          <Button
            variant="primary"
            icon={<RefreshCw aria-hidden="true" className="size-4" />}
            onClick={() => setRound((value) => value + 1)}
            disabled={busy}
          >
            {s.newPair}
          </Button>
        </div>
      </Card>

      <div role="status" aria-live="polite" className="min-h-6 text-sm text-ink-soft">
        {busy ? (
          <span className="inline-flex items-center gap-2">
            <Spinner />
            {s.generating}
          </span>
        ) : pair && material ? (
          <span className="flex flex-col gap-1">
            <span>{s.ready(ALGORITHM_NAMES[material.algorithm])}</span>
            <span className="font-mono text-xs break-all">
              {s.fingerprint(pair.fingerprint.label, pair.fingerprint.value)}
            </span>
          </span>
        ) : null}
      </div>

      {error ? <ErrorNotice error={error} /> : null}

      {pair && !error ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            title={s.publicKey}
            actions={
              <>
                <CopyButton text={pair.publicKey} what={s.publicKeyCopied} />
                <DownloadButton
                  filename={pair.publicFilename}
                  content={pair.publicKey}
                  label={s.download}
                />
              </>
            }
            flush
          >
            <TextArea
              label={s.publicKey}
              hideLabel
              bare
              readOnly
              rows={10}
              value={pair.publicKey}
              className="text-xs"
            />
          </Pane>
          <Pane
            title={s.privateKey}
            actions={
              <>
                <CopyButton text={pair.privateKey} what={s.privateKeyCopied} />
                <DownloadButton
                  filename={pair.privateFilename}
                  content={pair.privateKey}
                  label={s.download}
                />
              </>
            }
            flush
          >
            <TextArea
              label={s.privateKey}
              hideLabel
              bare
              readOnly
              rows={10}
              value={pair.privateKey}
              className="text-xs"
            />
          </Pane>
        </div>
      ) : null}

      {pair && !error ? <Notice tone="warn">{s.keepPrivate}</Notice> : null}
    </ToolLayout>
  );
}
