'use client';

import { VisualShell } from '@/shells';
import { ErrorNotice, Notice } from '@/ui';
import { buildCss, formatRatio, previewCss, PREVIEW_CLASS, thumbContrast } from './logic';
import type { Options } from './options';
import { fields } from './options';
import { s } from './strings';

function cssOrError(values: Options): { css: string } | { error: unknown } {
  try {
    return { css: buildCss(values) };
  } catch (error) {
    return { error };
  }
}

export default function ScrollbarStyler() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => (
        <div className="flex w-full flex-col gap-3">
          <style>{previewCss(values)}</style>
          {/* The box must be focusable so it can be scrolled with the keyboard. */}
          <div
            role="region"
            aria-label={s.previewLabel}
            tabIndex={0}
            className={`${PREVIEW_CLASS} h-64 w-full overflow-auto rounded-md border border-line bg-surface p-4 text-ink`}
          >
            <p className="mb-3 text-lg font-semibold">{s.previewHeading}</p>
            <p className="mb-3">{s.previewBody}</p>
            <p className="mb-3 whitespace-nowrap">{s.previewWide}</p>
            <p className="mb-3">{s.previewMore}</p>
            <p className="mb-3">{s.previewBody}</p>
            <p>{s.previewMore}</p>
          </div>
        </div>
      )}
      code={(values) => {
        const result = cssOrError(values);
        return 'css' in result
          ? [{ label: s.css, text: result.css, filename: 'scrollbar.css' }]
          : [];
      }}
      footer={(values) => {
        const result = cssOrError(values);
        if ('error' in result) return <ErrorNotice error={result.error} />;
        const ratio = thumbContrast(values);
        const shown = formatRatio(ratio);
        return (
          <div className="flex flex-col gap-2">
            {ratio < 3 ? (
              <Notice tone="warn">{s.contrast(shown)}</Notice>
            ) : (
              <Notice tone="info">{s.contrastOk(shown)}</Notice>
            )}
            <Notice tone="info">{s.safariNote}</Notice>
          </div>
        );
      }}
    />
  );
}
