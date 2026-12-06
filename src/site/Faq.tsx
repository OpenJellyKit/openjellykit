import { ChevronRight } from './icons';
import { Link } from './Link';

type FaqEntry = {
  q: string;
  a: string;
  /** A page or site the answer points to, shown after it. */
  link?: { href: string; label: string; external?: boolean };
};

/**
 * Questions and answers, each one folded until it is asked. Used by the home
 * page and by every tool page, so the two read as the same list.
 *
 * It is the browser's own disclosure: a question is a `summary`, which a
 * keyboard and a screen reader already know how to open. An open question
 * keeps its ink and takes the accent on its chevron, so in a long list the
 * answers being read are easy to find again.
 */
export function Faq({ items }: { items: readonly FaqEntry[] }) {
  return (
    <div className="max-w-[68ch] divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-lift">
      {items.map((item) => (
        <details key={item.q} className="group open:bg-sunken/40">
          <summary className="flex min-h-12 items-center justify-between gap-4 px-4 py-3 text-[15px] leading-snug font-medium text-ink shade hover:bg-sunken/60 focus-visible:-outline-offset-2">
            {item.q}
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-ink-faint glide group-open:rotate-90 group-open:text-accent-text"
            />
          </summary>
          <p className="px-4 pt-1 pb-4 text-[15px] leading-relaxed text-ink-soft">
            {item.a}
            {item.link ? (
              <>
                {' '}
                {item.link.external ? (
                  <a
                    href={item.link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent-text underline-offset-4 hover:underline"
                  >
                    {item.link.label}
                  </a>
                ) : (
                  <Link
                    href={item.link.href}
                    className="font-medium text-accent-text underline-offset-4 hover:underline"
                  >
                    {item.link.label}
                  </Link>
                )}
              </>
            ) : null}
          </p>
        </details>
      ))}
    </div>
  );
}
