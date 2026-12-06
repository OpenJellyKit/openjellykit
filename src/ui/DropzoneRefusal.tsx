'use client';

import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { offerFiles } from '@/lib/file-entry';
import { toolPath } from '@/lib/tool-path';
import { s } from '@/strings/ui/dropzone';
import { Button, buttonClass } from './Button';
import { Notice } from './feedback';
import { describeRefusal, refusalRoutes, type RefusalRoute } from './refusal';
import type { ToolRuntime } from './tool-runtime';

/** How long a refusal notice waits for its ways out before it shows without them. */
const ROUTES_WAIT_MS = 1500;

/**
 * Where to look when no tool for a refused file is known: the home page, whose search covers every
 * tool.
 */
const EVERY_TOOL = '/';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Refusal = {
  title: string;
  lines: string[];
  routes: RefusalRoute[];
  /** False while the ways out are still being looked up. */
  settled: boolean;
  /**
   * Whether the site answered for its list of tools. If it did, the file launcher's code can load
   * too, and the refused files are offered to it, still in memory; if not, a plain link to every
   * tool is the way out that cannot fail.
   */
  reachable: boolean;
  /** The refused files themselves, for the launcher. Held in memory only, like the tool's own. */
  files: File[];
};

export type DropzoneRefusalProps = {
  refused: File[];
  accept: readonly string[];
  runtime: ToolRuntime | null;
  onDismiss: () => void;
  onFindTool: () => void;
};

/**
 * Lazy-loaded refusal notice for `Dropzone`. Only downloaded when a user actually drops or picks
 * a file a tool cannot take, keeping `Notice`, `Button`, `ArrowRight`, `offerFiles` and refusal
 * routing out of every file tool's initial bundle.
 */
export function DropzoneRefusal({
  refused,
  accept,
  runtime,
  onDismiss,
  onFindTool,
}: DropzoneRefusalProps) {
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // One notice is one intake (Dropzone keys it by intake): what was refused is fixed at mount, so a
  // parent that re-renders with an equal but new `accept` array does not start the lookup again.
  const [request] = useState(() => ({ refused, accept, runtime }));

  useEffect(() => {
    let live = true;
    const { refused, accept, runtime } = request;
    const here = {
      title: runtime?.title ?? s.thisTool,
      href: runtime ? toolPath(runtime.host) : '',
      accept,
    };
    const files = refused.map((file) => ({ name: file.name, type: file.type }));

    void (async () => {
      try {
        const routes = refusalRoutes(files, here).then(
          (found) => ({ routes: found, reachable: true }),
          () => ({ routes: [], reachable: false }),
        );
        const said = await describeRefusal(files, here);
        // The notice waits briefly for the ways out, so it is announced once, whole.
        const ready = await Promise.race([routes, wait(ROUTES_WAIT_MS).then(() => null)]);
        if (!live) return;
        setRefusal({
          ...said,
          routes: ready?.routes ?? [],
          reachable: ready?.reachable ?? false,
          settled: ready !== null,
          files: refused,
        });
        if (ready === null) {
          const late = await routes;
          if (live) {
            setRefusal((now) => (now ? { ...now, ...late, settled: true } : now));
          }
        }
      } catch {
        if (!live) return;
        const first = refused[0];
        setRefusal({
          title:
            refused.length === 1 && first
              ? s.notAddedOne(first.name)
              : s.notAddedMany(refused.length),
          lines: [],
          routes: [],
          settled: true,
          reachable: false,
          files: refused,
        });
      }
    })();

    return () => {
      live = false;
    };
  }, [request]);

  if (!refusal) return null;

  /** Hands the refused files to the file launcher, which lists every tool that fits them. */
  function findTool(files: File[]) {
    onFindTool();
    offerFiles({ files, source: 'drop', find: true });
  }

  return (
    <Notice
      tone="warn"
      role="alert"
      title={refusal.title}
      actions={
        <>
          {refusal.routes.map((route) => (
            <a
              key={route.href}
              href={route.href}
              className={buttonClass('secondary', 'md', 'h-auto! min-h-11 py-2 whitespace-normal!')}
            >
              {route.text}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
          ))}
          {refusal.settled && refusal.reachable ? (
            <Button
              variant="secondary"
              className="min-h-11"
              onClick={() => findTool(refusal.files)}
            >
              {s.findAnotherTool}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Button>
          ) : null}
          {refusal.settled && !refusal.reachable && refusal.routes.length === 0 ? (
            // eslint-disable-next-line @next/next/no-html-link-for-pages -- the kit may not import the site's Link; a full load is fine
            <a href={EVERY_TOOL} className={buttonClass('secondary', 'md', 'min-h-11')}>
              {s.findAnotherTool}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
          ) : null}
          <Button variant="ghost" className="min-h-11" onClick={onDismiss}>
            {s.dismiss}
          </Button>
        </>
      }
    >
      {refusal.lines.length > 0 ? (
        <ul data-refused-files className="flex flex-col gap-0.5">
          {refusal.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </Notice>
  );
}
