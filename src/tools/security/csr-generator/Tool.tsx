'use client';

import { FileKey } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  CopyButton,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Readout,
  Spinner,
  TextArea,
  ToolLayout,
  useFieldValues,
  useLiveResult,
} from '@/ui';
import {
  KEY_TYPE_NAMES,
  generateRequestKey,
  requestContent,
  requestReadout,
  signRequest,
  type RequestKey,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type SignInput = { key: RequestKey; values: Options } | null;

export default function CsrGenerator() {
  const { values, set } = useFieldValues(fields);
  const [key, setKey] = useState<RequestKey | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);

  // Once there is a key, the request is signed again with it whenever the subject or names change.
  const input = useMemo<SignInput>(() => (key ? { key, values } : null), [key, values]);
  const signed = useLiveResult(
    input,
    async (next) => (next ? signRequest(next.key, await requestContent(next.values)) : null),
    150,
  );

  async function create() {
    setCreating(true);
    setCreateError(null);
    try {
      // Check the form first, so that no key is made for a request that cannot be signed.
      await requestContent(values);
      setKey(await generateRequestKey(values.keyType));
    } catch (error) {
      setCreateError(error);
    } finally {
      setCreating(false);
    }
  }

  const signError = signed.outcome?.ok === false ? signed.outcome.error : null;
  const error = createError ?? signError;
  const result = signed.outcome?.ok && !error ? signed.outcome.value : null;
  const busy = creating || (key !== null && !signed.outcome);

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-4 p-4">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
        <div>
          <Button
            variant="primary"
            icon={<FileKey aria-hidden="true" className="size-4" />}
            onClick={() => void create()}
            disabled={creating}
          >
            {key ? s.createAgain : s.create}
          </Button>
        </div>
      </Card>

      <div role="status" aria-live="polite" className="min-h-6 text-sm text-ink-soft">
        {busy ? (
          <span className="inline-flex items-center gap-2">
            <Spinner />
            {s.creating}
          </span>
        ) : result && key ? (
          s.ready(KEY_TYPE_NAMES[key.type])
        ) : null}
      </div>

      {error ? <ErrorNotice error={error} /> : null}

      {key && key.type !== values.keyType && !creating ? (
        <Notice tone="info">{s.keyTypeChanged(KEY_TYPE_NAMES[values.keyType])}</Notice>
      ) : null}

      {!key && !creating && !error ? (
        <Pane title={s.request}>
          <EmptyState icon={<FileKey aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        </Pane>
      ) : null}

      {result && key ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Pane
              title={s.request}
              actions={
                <>
                  <CopyButton text={result.csrPem} what={s.requestCopied} />
                  <DownloadButton
                    filename={result.csrFilename}
                    content={result.csrPem}
                    type="application/pkcs10"
                    label={s.download}
                  />
                </>
              }
              flush
            >
              <TextArea
                label={s.request}
                hideLabel
                bare
                readOnly
                mono
                rows={12}
                value={result.csrPem}
                className="text-xs"
              />
            </Pane>
            <Pane
              title={s.privateKey}
              actions={
                <>
                  <CopyButton text={result.keyPem} what={s.privateKeyCopied} />
                  <DownloadButton
                    filename={result.keyFilename}
                    content={result.keyPem}
                    type="application/x-pem-file"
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
                mono
                rows={12}
                value={result.keyPem}
                className="text-xs"
              />
            </Pane>
          </div>
          <Notice tone="warn">{s.keepKey}</Notice>
          <Pane title={s.details}>
            <Readout data={requestReadout(result, key.type)} />
          </Pane>
        </>
      ) : null}
    </ToolLayout>
  );
}
