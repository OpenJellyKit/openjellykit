'use client';

import { Eraser, ImageIcon, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DownloadButton,
  EmptyState,
  ErrorNotice,
  IconButton,
  Notice,
  Pane,
  Readout,
  ReadoutStatus,
  TextArea,
  ToolLayout,
  useInputLimits,
  useLiveResult,
  useObjectUrl,
} from '@/ui';
import { decodeImageText, describeDecoded, fileName } from './logic';
import { s } from './strings';

/*
 * A custom layout: text goes in, but what comes out is an image to look at and save, which the
 * text shells cannot show. The preview is always an <img> element pointing at the decoded bytes,
 * never markup put into the page, so an SVG with scripts in it is drawn as a picture and nothing
 * in it runs.
 */

type Drawn = { url: string; width: number; height: number } | { url: string; failed: true };

export default function Base64ToImage() {
  const { checkText } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  const { outcome } = useLiveResult(text, (current) => decodeImageText(current), 150);
  const decoded = outcome?.ok && text.trim() ? outcome.value : null;
  const blob = useMemo(
    () => (decoded ? new Blob([decoded.bytes], { type: decoded.mime }) : null),
    [decoded],
  );
  const url = useObjectUrl(blob);
  const shown = drawn && drawn.url === url ? drawn : null;
  const readout = decoded
    ? describeDecoded(decoded, shown ? ('failed' in shown ? 'failed' : shown) : null)
    : null;

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.input}
          flush
          actions={
            <>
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
                  setText('');
                  setRefusal(null);
                }}
              />
            </>
          }
        >
          <TextArea
            label={s.inputLabel}
            hideLabel
            bare
            mono
            value={text}
            onChange={take}
            placeholder={s.placeholder}
            className="h-56 break-all lg:h-96"
          />
        </Pane>

        <Pane
          title={s.result}
          actions={
            decoded ? (
              <DownloadButton
                filename={fileName(decoded)}
                content={blob ?? ''}
                type={decoded.mime}
                label={s.save(fileName(decoded))}
                variant="primary"
                size="sm"
              />
            ) : null
          }
        >
          <div className="flex flex-col gap-4">
            <ReadoutStatus summary={readout?.summary} />
            {refusal ? <ErrorNotice error={refusal} /> : null}
            {outcome && !outcome.ok && text.trim() ? <ErrorNotice error={outcome.error} /> : null}
            {decoded && url ? (
              <>
                {shown && 'failed' in shown ? (
                  <Notice tone="warn">{s.cannotShow(decoded.label)}</Notice>
                ) : (
                  <img
                    key={url}
                    src={url}
                    alt={s.previewAlt(decoded.label)}
                    className="checker mx-auto max-h-80 max-w-full rounded-md"
                    onLoad={(event) =>
                      setDrawn({
                        url,
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      })
                    }
                    onError={() => setDrawn({ url, failed: true })}
                  />
                )}
                {readout ? <Readout data={{ ...readout, summary: undefined }} /> : null}
              </>
            ) : !outcome || outcome.ok || !text.trim() ? (
              <EmptyState icon={<ImageIcon aria-hidden="true" />} title={s.emptyTitle}>
                {s.emptyText}
              </EmptyState>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
