'use client';

import { Copy } from 'lucide-react';
import { createElement, type CSSProperties, type ReactNode } from 'react';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { Button, Notice, toast } from '@/ui';
import { copyFormatted } from './clipboard';
import { buildSignature, toHtml, toPlainText, type SigNode } from './logic';
import type { Options } from './options';
import { fields } from './options';
import { s } from './strings';

const REACT_ATTRIBUTES: Record<string, string> = {
  cellpadding: 'cellPadding',
  cellspacing: 'cellSpacing',
  colspan: 'colSpan',
};

function cssObject(style: Readonly<Record<string, string>> | undefined): CSSProperties {
  const result: Record<string, string> = {};
  for (const [property, value] of Object.entries(style ?? {}))
    result[property.replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase())] = value;
  return result;
}

/** Renders the signature tree as React elements; text is escaped by React. */
function render(node: SigNode | string, key: number): ReactNode {
  if (typeof node === 'string') return node;
  const style = cssObject(node.style);
  if (node.tag === 'img') {
    // Images are hosted elsewhere and this page loads nothing from other sites,
    // so the preview shows where the image will sit.
    return (
      <span
        key={key}
        style={{
          ...style,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#e4e7eb',
          color: '#52606d',
          fontSize: '11px',
          fontFamily: 'Arial, Helvetica, sans-serif',
        }}
      >
        {s.photoPlaceholder}
      </span>
    );
  }
  const props: Record<string, unknown> = { key, style };
  for (const [name, value] of Object.entries(node.attrs ?? {}))
    props[REACT_ATTRIBUTES[name] ?? name] = value;
  if (node.tag === 'a') {
    props.target = '_blank';
    props.rel = code`noopener noreferrer`;
  }
  if (node.tag === 'br') return createElement('br', { key });
  return createElement(
    node.tag,
    props,
    ...(node.children ?? []).map((child, index) => render(child, index)),
  );
}

function Footer({ values }: { values: Options }) {
  const signature = buildSignature(values);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div>
          <Button
            variant="primary"
            icon={<Copy aria-hidden="true" />}
            disabled={values.name.trim() === ''}
            onClick={() => {
              const html = toHtml(signature.root);
              const plain = toPlainText(signature.root);
              void copyFormatted(html, plain).then((ok) =>
                ok ? toast(s.copied, { tone: 'ok' }) : toast(s.copyFailed, { tone: 'danger' }),
              );
            }}
          >
            {s.copyRich}
          </Button>
        </div>
        <p className="text-sm text-ink-soft">{s.copyRichHelp}</p>
      </div>
      {signature.warnings.map((warning) => (
        <Notice key={warning} tone="warn">
          {warning}
        </Notice>
      ))}
      {signature.photo ? <Notice tone="info">{s.photoNotShown}</Notice> : null}
    </div>
  );
}

export default function EmailSignatureGenerator() {
  return (
    <VisualShell
      fields={fields}
      // Names, phone numbers and addresses stay out of the address bar.
      persist="none"
      preview={(values) => {
        const { root } = buildSignature(values);
        const name = values.name.trim();
        return (
          // A signature is read on a white message body, so it is previewed on one.
          <div
            role="group"
            aria-label={name ? s.previewAlt(name) : s.previewAltEmpty}
            className="w-full overflow-x-auto rounded-md p-5"
            style={{ backgroundColor: '#ffffff' }}
          >
            {render(root, 0)}
          </div>
        );
      }}
      code={(values) => {
        const { root } = buildSignature(values);
        return [
          { label: s.htmlCode, text: toHtml(root), filename: 'email-signature.html' },
          { label: s.plainText, text: toPlainText(root), filename: 'email-signature.txt' },
        ];
      }}
      footer={(values) => <Footer values={values} />}
    />
  );
}
