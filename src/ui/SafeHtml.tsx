'use client';

import { useEffect, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { sanitizeHtml, type SanitizeProfile } from '@/lib/sanitize';
import { s } from '@/strings/ui/safe-html';
import { ErrorNotice } from './feedback';

export type SafeHtmlProps = {
  /** Untrusted HTML. It is sanitised with DOMPurify before it is rendered. */
  html: string;
  profile?: SanitizeProfile;
  className?: string;
};

type Sanitised = { ok: true; html: string } | { ok: false; error: ToolError };

/**
 * The only sanctioned way to render HTML that came from user input.
 * `dangerouslySetInnerHTML` is banned everywhere else by lint.
 *
 * Sanitising is asynchronous (DOMPurify loads on first use). While a new
 * input is being sanitised, the last sanitised HTML stays on screen, so a live
 * preview never flashes blank or loses its scroll position. If sanitising
 * cannot run at all, an error says so; nothing unsanitised is ever shown.
 */
export function SafeHtml({ html, profile = 'html', className }: SafeHtmlProps) {
  const [clean, setClean] = useState<Sanitised | null>(null);

  useEffect(() => {
    let alive = true;
    sanitizeHtml(html, profile).then(
      (result) => {
        if (alive) setClean({ ok: true, html: result });
      },
      (cause: unknown) => {
        if (!alive) return;
        setClean({ ok: false, error: new ToolError(s.failed, { detail: s.failedDetail, cause }) });
      },
    );
    return () => {
      alive = false;
    };
  }, [html, profile]);

  if (clean && !clean.ok) return <ErrorNotice error={clean.error} className={className} />;
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean?.html ?? '' }} />;
}
