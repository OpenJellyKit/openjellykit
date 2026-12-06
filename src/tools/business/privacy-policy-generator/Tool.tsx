'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { buildPolicy, toHtmlDocument, toMarkdown, toPlainText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PrivacyPolicyGenerator() {
  return (
    <VisualShell
      fields={fields}
      // The business details are not secret, but nothing is gained by putting them in the address.
      persist="none"
      preview={(values) => {
        const { policy } = buildPolicy(values, new Date());
        return (
          <article
            aria-label={s.previewLabel(values.orgName.trim() || s.yourBusiness)}
            className="max-h-[36rem] w-full scrollbar-slim overflow-y-auto rounded-md border border-line bg-surface p-5 text-sm leading-relaxed text-ink"
            tabIndex={0}
          >
            <h4 className="text-xl font-semibold">{policy.title}</h4>
            <p className="mt-1 text-ink-soft italic">{policy.effective}</p>
            {policy.sections.map((section, index) => (
              <section key={section.heading} className="mt-5">
                <h5 className="text-base font-semibold">
                  {index + 1}. {section.heading}
                </h5>
                {section.blocks.map((block, blockIndex) =>
                  block.kind === 'p' ? (
                    <p key={blockIndex} className="mt-2">
                      {block.text}
                    </p>
                  ) : (
                    <ul key={blockIndex} className="mt-2 list-disc space-y-1 pl-5">
                      {block.items.map((item, itemIndex) => (
                        <li key={itemIndex}>{item}</li>
                      ))}
                    </ul>
                  ),
                )}
              </section>
            ))}
          </article>
        );
      }}
      code={(values) => {
        const { policy } = buildPolicy(values, new Date());
        return [
          { label: s.markdown, text: toMarkdown(policy), filename: 'privacy-policy.md' },
          { label: s.plainText, text: toPlainText(policy), filename: 'privacy-policy.txt' },
        ];
      }}
      exports={(values) => [
        {
          label: s.downloadHtml,
          filename: 'privacy-policy.html',
          mime: 'text/html',
          build: () => toHtmlDocument(buildPolicy(values, new Date()).policy),
        },
      ]}
      footer={(values) => {
        const { warnings } = buildPolicy(values, new Date());
        return (
          <div className="flex flex-col gap-3">
            {warnings.map((warning) => (
              <Notice key={warning} tone="warn">
                {warning}
              </Notice>
            ))}
            <Notice tone="info">{s.disclaimer}</Notice>
          </div>
        );
      }}
    />
  );
}
