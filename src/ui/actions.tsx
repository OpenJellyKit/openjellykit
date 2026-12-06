'use client';

import { Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyText } from '@/lib/clipboard';
import { downloadBlob, downloadText } from '@/lib/download';
import { Button, IconButton, type ButtonSize, type ButtonVariant } from './Button';
import { DrawnCheck } from './marks';
import { toast } from './toast';
import { s } from '@/strings/ui/actions';

/** The fuller name, if it holds the words on the button: what is seen must be in what is announced. */
function nameWith(label: string, what: string | undefined): string | undefined {
  return what && what.toLowerCase().includes(label.toLowerCase()) ? what : undefined;
}

export type CopyButtonProps = {
  /** The text to copy, or a function that produces it when clicked. */
  text: string | (() => string);
  /** Button text. Omit for an icon-only button. */
  label?: string;
  /**
   * What is copied, as the button's accessible name: "Copy SHA-256". Needed
   * when the button is icon-only, and wherever several copy buttons share a
   * page. With a `label`, it is used only if it contains the label.
   */
  what?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
};

export function CopyButton({
  text,
  label,
  what,
  variant,
  size = 'sm',
  disabled,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  async function onClick() {
    const value = typeof text === 'function' ? text() : text;
    if (await copyText(value)) {
      setCopied(true);
      toast(s.copied, { tone: 'ok' });
    } else {
      toast(s.copyBlocked, { tone: 'danger' });
    }
  }

  const icon = copied ? <DrawnCheck /> : <Copy aria-hidden="true" />;
  if (!label) {
    return (
      <IconButton
        label={what ?? s.copy}
        icon={icon}
        variant={variant ?? 'ghost'}
        size={size === 'sm' ? 'sm' : 'md'}
        disabled={disabled}
        onClick={onClick}
        className={className}
      />
    );
  }
  return (
    <Button
      variant={variant ?? 'secondary'}
      size={size}
      icon={icon}
      aria-label={nameWith(label, what)}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {label}
    </Button>
  );
}

export type DownloadButtonProps = {
  /** Suggested file name, with extension. */
  filename: string;
  /** What to save: text, a Blob, or a function producing either when clicked. */
  content: string | Blob | (() => string | Blob | Promise<string | Blob>);
  /** MIME type for text content. */
  type?: string;
  label?: string;
  /** The button's accessible name when `label` alone does not say which file: "Save notes.txt". */
  what?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
};

export function DownloadButton({
  filename,
  content,
  type = 'text/plain',
  label,
  what,
  variant,
  size = 'sm',
  disabled,
  className,
}: DownloadButtonProps) {
  async function onClick() {
    try {
      const value = typeof content === 'function' ? await content() : content;
      if (typeof value === 'string') downloadText(value, filename, type);
      else downloadBlob(value, filename);
    } catch {
      toast(s.downloadFailed, { tone: 'danger' });
    }
  }

  const icon = <Download aria-hidden="true" />;
  if (!label) {
    return (
      <IconButton
        label={what ?? s.download(filename)}
        icon={icon}
        variant={variant ?? 'ghost'}
        size={size === 'sm' ? 'sm' : 'md'}
        disabled={disabled}
        onClick={onClick}
        className={className}
      />
    );
  }
  return (
    <Button
      variant={variant ?? 'secondary'}
      size={size}
      icon={icon}
      aria-label={nameWith(label, what)}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {label}
    </Button>
  );
}
