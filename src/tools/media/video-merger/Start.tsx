'use client';

import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Card, Dropzone, Spinner, ToolLayout } from '@/ui';
import { s } from './strings';

export type StartProps = {
  accept?: readonly string[];
  onFiles: (files: File[]) => void;
  onSample: () => void;
  /** What is being waited for (the sample clips, the first files), shown in place of the button. */
  busy?: string | null;
  /** Notices to show between the drop area and the sample: refusals, errors. */
  children?: ReactNode;
};

/** The tool with no clips in it: where to drop them, and sample clips to try a join with. */
export function Start({ accept, onFiles, onSample, busy, children }: StartProps) {
  return (
    <ToolLayout>
      <Dropzone
        accept={accept}
        multiple
        onFiles={onFiles}
        title={s.dropTitle}
        hint={s.dropHint}
        disabled={Boolean(busy)}
      />
      {children}
      <Card className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-ink-soft">{s.sampleNote}</p>
        {busy ? (
          <p role="status" className="flex shrink-0 items-center gap-2 text-sm text-ink-soft">
            <Spinner />
            {busy}
          </p>
        ) : (
          <Button className="shrink-0" icon={<Sparkles aria-hidden="true" />} onClick={onSample}>
            {s.trySample}
          </Button>
        )}
      </Card>
    </ToolLayout>
  );
}
