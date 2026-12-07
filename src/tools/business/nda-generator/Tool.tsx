'use client';

import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { ErrorNotice, Notice } from '@/ui';
import {
  agreementToText,
  buildAgreement,
  pdfProblems,
  signatureLines,
  type Agreement,
} from './agreement';
import { fields, type Options } from './options';
import { s } from './strings';

type Attempt = { agreement: Agreement } | { error: unknown };
const attempts = new WeakMap<Options, Attempt>();

function attempt(values: Options): Attempt {
  const cached = attempts.get(values);
  if (cached) return cached;
  let result: Attempt;
  try {
    result = { agreement: buildAgreement(values) };
  } catch (error) {
    result = { error };
  }
  attempts.set(values, result);
  return result;
}

function AgreementPreview({ agreement }: { agreement: Agreement }) {
  return (
    <article
      aria-label={s.previewLabel}
      tabIndex={0}
      className="max-h-[34rem] w-full max-w-2xl scrollbar-slim overflow-auto rounded-md border border-line bg-surface p-6 font-serif text-sm leading-relaxed text-ink shadow-lift"
    >
      {agreement.blocks.map((block, index) => {
        switch (block.kind) {
          case 'title':
            return (
              <h3 key={index} className="mb-4 text-center text-lg font-semibold">
                {block.text}
              </h3>
            );
          case 'paragraph':
            return (
              <p key={index} className="mb-3">
                {block.text}
              </p>
            );
          case 'clause':
            return (
              <section key={index} className="mb-3">
                <h4 className="font-semibold">
                  {s.clauseNumber(block.number)} {block.heading}
                </h4>
                {block.text ? <p>{block.text}</p> : null}
                {block.items ? (
                  <ol className="my-1 space-y-1 pl-6">
                    {block.items.map((item, at) => (
                      <li key={at} className="flex gap-2">
                        <span aria-hidden="true">{s.itemLetter(at)}</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                {block.after ? <p>{block.after}</p> : null}
              </section>
            );
          case 'signature': {
            const [heading, ...rest] = signatureLines(block);
            return (
              <div key={index} className="mt-5">
                <p className="font-semibold">{heading}</p>
                {rest.map((line) => (
                  <p key={line} className="mt-2">
                    {line}
                  </p>
                ))}
              </div>
            );
          }
        }
      })}
    </article>
  );
}

const fileName = (values: Options, extension: string) =>
  values.kind === 'mutual' ? code`mutual-nda.${extension}` : code`nda.${extension}`;

export default function NdaGenerator() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      preview={(values) => {
        const result = attempt(values);
        return 'agreement' in result ? (
          <AgreementPreview agreement={result.agreement} />
        ) : (
          <div className="w-full">
            <ErrorNotice error={result.error} />
          </div>
        );
      }}
      exports={(values) => [
        {
          label: s.downloadWord,
          filename: fileName(values, 'docx'),
          build: async () => {
            const { agreementToDocx } = await import('./export');
            return new Blob([(await agreementToDocx(buildAgreement(values))) as BlobPart], {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            });
          },
        },
        {
          label: s.downloadPdf,
          filename: fileName(values, 'pdf'),
          build: async () => {
            const { agreementToPdf } = await import('./export');
            return new Blob(
              [(await agreementToPdf(buildAgreement(values), values.pageSize)) as BlobPart],
              {
                type: 'application/pdf',
              },
            );
          },
        },
        {
          label: s.downloadText,
          filename: fileName(values, 'txt'),
          mime: 'text/plain',
          build: () => agreementToText(buildAgreement(values)),
        },
      ]}
      footer={(values) => {
        const result = attempt(values);
        const problems = 'agreement' in result ? pdfProblems(result.agreement) : [];
        return (
          <div className="space-y-2">
            {problems.length > 0 ? (
              <Notice tone="warn" role="status">
                {s.cannotWritePdf(problems.join(' '))}
              </Notice>
            ) : null}
            <Notice tone="info">{s.notAdvice}</Notice>
          </div>
        );
      }}
    />
  );
}
