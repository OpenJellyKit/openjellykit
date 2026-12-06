'use client';

import { useMemo, type CSSProperties } from 'react';
import { VisualShell } from '@/shells';
import { ErrorNotice, Notice } from '@/ui';
import { resolveRendered } from './detect';
import { buildPairing, type Pairing, type ParsedStack } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function attempt(values: Inputs): { pairing: Pairing } | { error: unknown } {
  try {
    return { pairing: buildPairing(values) };
  } catch (error) {
    return { error };
  }
}

function Sample({ values, pairing }: { values: Inputs; pairing: Pairing }) {
  // The fonts are the tool's output, so they are inline styles.
  const head: CSSProperties = {
    fontFamily: pairing.heading.css,
    fontWeight: Number(values.weight),
    lineHeight: 1.2,
  };
  const body: CSSProperties = { fontFamily: pairing.body.css, lineHeight: 1.6 };

  if (values.layout === 'landing')
    return (
      <div className="flex flex-col gap-4 text-ink" style={body}>
        <h2 className="text-3xl sm:text-5xl" style={head}>
          {s.landingTitle}
        </h2>
        <p className="text-lg text-ink-soft">{s.landingLead}</p>
        <span className="self-start rounded-md bg-accent px-4 py-2 text-on-accent">
          {s.landingCta}
        </span>
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              [s.feature1, s.feature1Body],
              [s.feature2, s.feature2Body],
              [s.feature3, s.feature3Body],
            ] as const
          ).map(([title, text]) => (
            <div key={title} className="flex flex-col gap-1">
              <h3 className="text-xl" style={head}>
                {title}
              </h3>
              <p className="text-sm text-ink-soft">{text}</p>
            </div>
          ))}
        </div>
      </div>
    );

  if (values.layout === 'card')
    return (
      <div className="grid gap-4 text-ink sm:grid-cols-2" style={body}>
        {(
          [
            [s.card1Title, s.card1Body, s.card1Meta],
            [s.card2Title, s.card2Body, s.card2Meta],
          ] as const
        ).map(([title, text, meta]) => (
          <div key={title} className="flex flex-col gap-2 rounded-md border border-line p-4">
            <h3 className="text-2xl" style={head}>
              {title}
            </h3>
            <p>{text}</p>
            <p className="text-sm text-ink-soft">{meta}</p>
          </div>
        ))}
      </div>
    );

  return (
    <article className="flex max-w-prose flex-col gap-3 text-ink" style={body}>
      <p className="text-xs tracking-wider text-ink-soft uppercase">{s.articleKicker}</p>
      <h2 className="text-3xl sm:text-4xl" style={head}>
        {s.articleTitle}
      </h2>
      <p className="text-sm text-ink-soft">{s.articleMeta}</p>
      <p className="text-lg">{s.articleLead}</p>
      <p>{s.articleBody}</p>
      <h3 className="mt-2 text-2xl" style={head}>
        {s.articleSubhead}
      </h3>
      <p>{s.articleBody2}</p>
    </article>
  );
}

function rendered(role: string, stack: ParsedStack): string | null {
  const result = resolveRendered(stack.families);
  if (result.kind === 'font') return s.rendersAs(role, result.family);
  if (result.kind === 'generic') return s.notInstalled(role, result.family);
  return null;
}

function Findings({ pairing }: { pairing: Pairing }) {
  const key = `${pairing.heading.css}|${pairing.body.css}`;
  const lines = useMemo(
    () => [rendered(s.headingRole, pairing.heading), rendered(s.bodyRole, pairing.body)],
    // The stacks are fully described by their CSS.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return (
    <div className="flex flex-col gap-3">
      <Notice tone="info" role="status">
        {pairing.advice}
      </Notice>
      <Notice tone="neutral">
        <ul className="flex flex-col gap-1">
          {lines.map((line) => (line ? <li key={line}>{line}</li> : null))}
          <li>{s.installNote}</li>
        </ul>
      </Notice>
    </div>
  );
}

export default function FontPairing() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const result = attempt(values);
        if ('error' in result) return <ErrorNotice error={result.error} />;
        return (
          <section aria-label={s.previewLabel} className="w-full overflow-hidden">
            <Sample values={values} pairing={result.pairing} />
          </section>
        );
      }}
      code={(values) => {
        const result = attempt(values);
        if ('error' in result) return [];
        return [{ label: s.cssLabel, text: result.pairing.css, filename: 'fonts.css' }];
      }}
      footer={(values) => {
        const result = attempt(values);
        if ('error' in result) return null;
        return <Findings pairing={result.pairing} />;
      }}
    />
  );
}
