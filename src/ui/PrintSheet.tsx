'use client';

import { useEffect, useState } from 'react';
import type { InputLine } from '@/lib/summary';
import { s } from '@/strings/ui/print';
import { useToolRuntime } from './tool-runtime';

/*
 * What only paper shows. A printed tool page is the result and not the page
 * around it: the print rules in src/app/globals.css leave out the site's
 * header and footer, the breadcrumb, the article and every button. These two
 * pieces add what the paper then lacks: what was entered, and where and when
 * it was worked out. Both are hidden on screen and from screen readers there.
 *
 * Printing is the browser's own: the page is laid out on the device and
 * handed to the system's print dialog. Nothing is sent anywhere.
 */

/** Opens the browser's print dialog for the page as it stands. */
export function printPage(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') window.print();
}

/** The values a result was worked out from, as a short list. Shown on paper only. */
export function PrintInputs({ inputs }: { inputs: readonly InputLine[] }) {
  if (inputs.length === 0) return null;
  return (
    <section data-print-inputs="" className="hidden print:block">
      <h3 className="label-caps mb-1.5">{s.inputs}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-0.5 text-sm">
        {inputs.map((line) => (
          <div key={line.label} className="contents">
            <dt className="text-ink-soft">{line.label}</dt>
            <dd className="font-mono break-words text-ink tabular">{line.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The page's address without anything after it: no query, no fragment. */
function barePage(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * The last line of a printed result: the tool, the day, and the page's
 * address. `link` adds the fragment that holds the form's values, so the
 * address on paper reopens the same calculation; leave it out for a tool
 * whose inputs should not travel in a link. Shown on paper only.
 */
export function PrintFooter({ link = false }: { link?: boolean }) {
  const runtime = useToolRuntime();
  const [stamp, setStamp] = useState<{ date: string; address: string } | null>(null);

  useEffect(() => {
    // Read when the print dialog opens: the day and the form may both have moved on.
    function read() {
      setStamp({
        date: new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
          dateStyle: 'long',
        }).format(new Date()),
        address: link ? window.location.href : barePage(),
      });
    }
    read();
    window.addEventListener('beforeprint', read);
    return () => window.removeEventListener('beforeprint', read);
  }, [link]);

  if (!stamp) return null;
  return (
    <p
      data-print-footer=""
      className="hidden border-t border-line pt-2 text-xs break-all text-ink-soft print:block"
    >
      {runtime?.title ? s.workedOut(runtime.title, stamp.date) : s.workedOutOn(stamp.date)}
      <span aria-hidden="true">{' · '}</span>
      {stamp.address}
    </p>
  );
}
