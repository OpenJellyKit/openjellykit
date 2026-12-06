import type { ReactNode } from 'react';

/** Title block for the simple content pages. */
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8">
      {eyebrow ? <p className="label-caps">{eyebrow}</p> : null}
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {children ? (
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{children}</p>
      ) : null}
    </header>
  );
}
