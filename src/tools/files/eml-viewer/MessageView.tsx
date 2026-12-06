'use client';

import { Paperclip } from 'lucide-react';
import { useMemo, useState, type Ref } from 'react';
import {
  headerLines,
  preferredBody,
  secureEmailHtml,
  type EmailFile,
  type EmailLink,
  type EmailMessage,
} from '@/engines/email-message';
import { zipFiles } from '@/lib/download';
import { bytesToBlob } from '@/lib/files';
import { code } from '@/lib/strings';
import {
  Badge,
  CopyButton,
  DownloadButton,
  Notice,
  Pane,
  Readout,
  SafeHtml,
  Segmented,
} from '@/ui';
import { headerReadout, zipName } from './logic';
import { s } from './strings';

const HTML_CLASS =
  'relative isolate min-w-0 overflow-x-auto text-[15px] leading-7 break-words text-ink [&_a]:text-accent-text [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_blockquote]:text-ink-soft [&_h1]:my-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:my-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:my-2 [&_h3]:font-semibold [&_hr]:my-4 [&_hr]:border-line [&_img]:inline-block [&_img]:h-auto [&_img]:max-w-full [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:overflow-x-auto [&_table]:max-w-full [&_td]:p-1 [&_td]:align-top [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6';

type View = 'text' | 'html';

const OUTLOOK_TYPE = code`application/vnd.ms-outlook`;

export function MessageView({
  message,
  fileName,
  headingRef,
}: {
  message: EmailMessage;
  fileName: string;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const header = useMemo(() => headerReadout(message), [message]);
  const files = [...message.attachments, ...message.inlineImages];
  return (
    <div className="space-y-4">
      <Pane title={s.message}>
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="mb-3 text-lg font-semibold break-words text-ink focus:outline-none"
        >
          {message.subject?.trim() || s.noSubject}
        </h3>
        <Readout data={header} />
        {message.incomplete ? (
          <Notice tone="warn" className="mt-3">
            {message.format === 'msg' ? s.incompleteOutlook : s.incomplete}
          </Notice>
        ) : null}
        {message.richTextOnly ? (
          <Notice tone="info" className="mt-3">
            {s.richTextOnly}
          </Notice>
        ) : null}
      </Pane>
      <BodyPane message={message} />
      <Pane
        title={s.attachments(message.attachments.length)}
        actions={
          files.length > 1 ? (
            <DownloadButton
              filename={zipName(fileName)}
              label={s.downloadAll}
              content={() =>
                zipFiles(files.map((file) => ({ name: file.name, blob: blobOf(file) })))
              }
            />
          ) : null
        }
      >
        {message.attachments.length === 0 ? (
          <p className="text-sm text-ink-soft">{s.noAttachments}</p>
        ) : (
          <FileList files={message.attachments} />
        )}
        {message.inlineImages.length > 0 ? (
          <>
            <h4 className="mt-4 mb-2 text-sm font-semibold text-ink">
              {s.inlineImages(message.inlineImages.length)}
            </h4>
            <FileList files={message.inlineImages} />
          </>
        ) : null}
      </Pane>
      {message.headers.length > 0 ? (
        <details className="rounded-lg border border-line bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink">
            {s.allHeaders(message.headers.length)}
          </summary>
          <div className="space-y-2 border-t border-line p-3">
            <CopyButton text={() => headerLines(message)} label={s.copyHeaders} size="sm" />
            <pre
              tabIndex={0}
              className="max-h-96 overflow-auto rounded-md bg-sunken p-3 font-mono text-xs break-words whitespace-pre-wrap text-ink"
            >
              {headerLines(message)}
            </pre>
          </div>
        </details>
      ) : null}
    </div>
  );
}

function blobOf(file: EmailFile): Blob {
  return bytesToBlob(file.bytes, file.type);
}

function FileList({ files }: { files: EmailFile[] }) {
  return (
    <ul className="divide-y divide-line">
      {files.map((file) => (
        <li key={file.name} className="flex items-start gap-3 py-2">
          <Paperclip aria-hidden="true" className="mt-1 size-4 shrink-0 text-ink-faint" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-all text-ink">{file.name}</p>
            <p className="text-xs text-ink-soft">{s.fileFacts(file.type, file.size)}</p>
            {file.originalName !== null && file.originalName !== file.name ? (
              <p className="text-xs break-all text-ink-soft">{s.renamed(file.originalName)}</p>
            ) : null}
            {file.message ? (
              <p className="text-xs text-ink-soft">
                {file.type === OUTLOOK_TYPE ? s.attachedOutlookMessage : s.attachedMessage}
              </p>
            ) : null}
          </div>
          <DownloadButton filename={file.name} content={() => blobOf(file)} />
        </li>
      ))}
    </ul>
  );
}

function BodyPane({ message }: { message: EmailMessage }) {
  const preferred = preferredBody(message);
  const [view, setView] = useState<View>(preferred === 'html' ? 'html' : 'text');
  const both = Boolean(message.text?.trim() && message.html?.trim());
  const shown: View = both ? view : preferred === 'html' ? 'html' : 'text';
  return (
    <Pane
      title={s.body}
      actions={
        both ? (
          <Segmented<View>
            label={s.view}
            hideLabel
            value={view}
            onChange={setView}
            options={[
              { value: 'text', label: s.plainText },
              { value: 'html', label: s.formatted },
            ]}
          />
        ) : null
      }
    >
      {preferred === 'none' ? (
        <p className="text-sm text-ink-soft">{s.noBody}</p>
      ) : shown === 'text' ? (
        <pre
          tabIndex={0}
          className="max-h-[70vh] overflow-auto font-sans text-[15px] leading-7 break-words whitespace-pre-wrap text-ink"
        >
          {message.text}
        </pre>
      ) : (
        <HtmlBody html={message.html ?? ''} inline={message.inlineImages} />
      )}
    </Pane>
  );
}

function HtmlBody({ html, inline }: { html: string; inline: EmailFile[] }) {
  const secured = useMemo(() => secureEmailHtml(html, inline), [html, inline]);
  return (
    <div className="space-y-3">
      <Notice
        tone={secured.mismatchedLinks > 0 ? 'warn' : secured.blockedImages > 0 ? 'info' : 'neutral'}
      >
        <span className="block">{s.formattedNote}</span>
        {secured.mismatchedLinks > 0 ? (
          <span className="block font-medium">{s.mismatchedLinks(secured.mismatchedLinks)}</span>
        ) : null}
        {secured.blockedImages > 0 ? (
          <span className="block">{s.blockedImages(secured.blockedImages)}</span>
        ) : null}
        {secured.trackingPixels > 0 ? (
          <span className="block">{s.trackingPixels(secured.trackingPixels)}</span>
        ) : null}
        {secured.blockedStyles > 0 ? (
          <span className="block">{s.blockedStyles(secured.blockedStyles)}</span>
        ) : null}
        {secured.blockedOther > 0 ? (
          <span className="block">{s.blockedOther(secured.blockedOther)}</span>
        ) : null}
      </Notice>
      <SafeHtml html={secured.html} className={HTML_CLASS} />
      {secured.linkCount > 0 ? (
        <LinkList
          links={secured.links}
          total={secured.linkCount}
          open={secured.mismatchedLinks > 0}
        />
      ) : null}
    </div>
  );
}

function LinkList({ links, total, open }: { links: EmailLink[]; total: number; open: boolean }) {
  return (
    <details open={open} className="rounded-md border border-line">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-ink">
        {s.links(total)}
      </summary>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-left text-xs text-ink-soft">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {s.colLinkText}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {s.colLinkTarget}
              </th>
            </tr>
          </thead>
          <tbody>
            {links.map((link, index) => (
              <tr key={index} className="border-t border-line align-top">
                <td className="max-w-48 px-3 py-1.5 break-words text-ink">
                  {link.text || s.noLinkText}
                  {link.mismatch ? (
                    <Badge tone="warn" className="mt-1 block w-fit">
                      {s.mismatch}
                    </Badge>
                  ) : null}
                </td>
                <td className="px-3 py-1.5 font-mono text-xs break-all text-ink">{link.href}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {links.length < total ? (
          <p className="border-t border-line px-3 py-2 text-xs text-ink-soft">
            {s.linksCapped(links.length, total)}
          </p>
        ) : null}
      </div>
    </details>
  );
}
