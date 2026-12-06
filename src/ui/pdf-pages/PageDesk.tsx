'use client';

import { Suspense, lazy, useCallback, useState, type ReactNode } from 'react';
import { Button } from '../Button';
import { Dropzone } from '../Dropzone';
import { ErrorNotice, Notice, Skeleton } from '../feedback';
import { ProgressBar } from '../ProgressBar';
import { useInputLimits } from '../input-limits';
import { ToolLayout } from '../Pane';
import { useToolRuntime } from '../tool-runtime';
import type { PageDesk as Desk } from './desk';
import type { PageFeatures } from './PageGrid';
import type { PageOutputProps } from './PageOutput';
import { s } from '@/strings/ui/pdf-pages';

/*
 * The grid, its bars and the way out are most of this area's code, and none
 * of it is needed to show an empty drop area. They load when the first file
 * arrives, together with the PDF reader, so a page that is only looked at
 * stays as light as any other tool's.
 */
const loadWorkspace = () => import('./PageWorkspace');
const Workspace = lazy(loadWorkspace);
const PasswordDialog = lazy(() =>
  import('./PasswordDialog').then((module) => ({ default: module.PasswordDialog })),
);
const Output = lazy(() =>
  import('./PageOutput').then((module) => ({ default: module.PageOutput })),
);

export type PageDeskProps = {
  /** From `usePageDesk()`. */
  desk: Desk;
  features: PageFeatures;
  /** The line in the empty drop area that says what the tool is for. */
  emptyTitle?: string;
  /** The line under it that says how. */
  emptyHint?: string;
  /** What goes under the grid: the tool's way out (see `PageOutput`). */
  children?: ReactNode;
};

/** A live region and the function that speaks through it. */
function useAnnouncer(): { announce: (message: string) => void; region: ReactNode } {
  const [spoken, setSpoken] = useState({ text: '', turn: 0 });
  const announce = useCallback(
    (text: string) => setSpoken((last) => ({ text, turn: last.turn + 1 })),
    [],
  );
  return {
    announce,
    region: (
      <p role="status" aria-live="polite" className="sr-only" data-page-announcer>
        {/* A changing key makes the same sentence, said twice, be read twice. */}
        <span key={spoken.turn}>{spoken.text}</span>
      </p>
    ),
  };
}

/**
 * The whole page-organising surface: the way in for files (with the tool's
 * limits applied and a password asked for where one is needed), the files that
 * are open, the bars for selecting and acting, the grid, and whatever the tool
 * puts underneath to save the result. A tool chooses what its desk can do with
 * `features` and stays a few lines long.
 */
export function PageDesk({ desk, features, emptyTitle, emptyHint, children }: PageDeskProps) {
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const { announce, region } = useAnnouncer();
  const [refused, setRefused] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  const many = features.manyFiles === true;
  const empty = desk.sources.length === 0;
  const asking = desk.intake.find((item) => item.asked && item.status !== 'failed');
  const opening = desk.intake.filter((item) => item.status === 'opening' && !item.asked);
  const failed = desk.intake.filter((item) => item.status === 'failed');

  const take = useCallback(
    (files: File[]) => {
      const intake = admit(many ? files : files.slice(0, 1), desk.held);
      setRefused(intake.refused);
      setWarnings(intake.warnings);
      if (intake.accepted.length === 0) return;
      // Fetched while the file is being opened, so the grid is there when its pages are.
      void loadWorkspace();
      desk.addFiles(intake.accepted);
    },
    [admit, many, desk],
  );

  const accept = runtime?.files?.accept;
  const notices = (
    <>
      {refused.map((text) => (
        <Notice key={text} tone="danger" role="alert">
          {text}
        </Notice>
      ))}
      {warnings.map((text) => (
        <Notice key={text} tone="warn" role="status">
          {text}
        </Notice>
      ))}
      {failed.map((item) => (
        <ErrorNotice
          key={item.id}
          error={item.error}
          actions={
            <Button onClick={() => desk.dismiss(item.id)} className="pointer-coarse:h-11">
              {s.dismiss}
            </Button>
          }
        />
      ))}
      {opening.map((item) => (
        <div key={item.id} role="status" className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {s.opening(item.name)}
          <ProgressBar label={s.opening(item.name)} />
        </div>
      ))}
      {desk.blockedBy.map((source) => (
        <Notice
          key={source.id}
          tone="warn"
          role="status"
          title={
            source.protection === 'password'
              ? s.protectedTitle(source.name)
              : s.restrictedTitle(source.name)
          }
        >
          {source.protection === 'password' ? s.protectedBody : s.restrictedBody}
        </Notice>
      ))}
    </>
  );

  return (
    <ToolLayout>
      {region}
      {empty ? (
        <>
          <Dropzone
            accept={accept}
            multiple={many}
            onFiles={take}
            title={emptyTitle ?? (many ? s.dropTitleMany : s.dropTitle)}
            hint={emptyHint}
            disabled={desk.intake.some((item) => item.status === 'opening')}
          />
          {notices}
        </>
      ) : (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <Workspace
            desk={desk}
            features={features}
            announce={announce}
            onFiles={take}
            accept={accept}
            onReset={() => {
              setRefused([]);
              setWarnings([]);
            }}
            notices={notices}
          >
            {children}
          </Workspace>
        </Suspense>
      )}
      {asking ? (
        <Suspense fallback={null}>
          <PasswordDialog
            key={asking.id}
            item={asking}
            onSubmit={(password) => desk.unlock(asking.id, password)}
            onSkip={() => desk.dismiss(asking.id)}
          />
        </Suspense>
      ) : null}
    </ToolLayout>
  );
}

/**
 * The way out of a page desk: a button that writes the PDF in a worker, with
 * progress and a way to stop, then offers the file for download. Put it inside
 * `PageDesk`. Its code arrives with the grid.
 */
export function PageOutput(props: PageOutputProps) {
  return (
    <Suspense fallback={null}>
      <Output {...props} />
    </Suspense>
  );
}
