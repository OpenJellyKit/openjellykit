'use client';

import { RotateCw } from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  type ComponentType,
  type ErrorInfo,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { Button } from '@/ui/Button';
import { Notice, Skeleton } from '@/ui/feedback';
import { ToolRuntimeProvider, type ToolRuntime } from '@/ui/tool-runtime';
import { code } from '@/lib/strings';
import { s } from '@/strings/site/tool';
import { reportCaughtError } from './error-reports-setting';
import { attemptChunkReload, isLoadFailure, pageNavigation } from './load-failure';
import { offlineStore } from './offline-client';

type ToolModule = { default: ComponentType };
type Loader = () => Promise<ToolModule>;
type LazyTool = LazyExoticComponent<ComponentType>;

function ToolSkeleton() {
  return (
    <div data-tool-loading className="flex min-h-[26rem] flex-col gap-4" aria-busy="true">
      <span className="sr-only" role="status">
        {s.loadingTool}
      </span>
      <Skeleton className="h-14" />
      <div className="grid flex-1 gap-4 lg:grid-cols-2">
        <Skeleton className="min-h-64" />
        <Skeleton className="min-h-64 max-lg:hidden" />
      </div>
    </div>
  );
}

type BoundaryProps = { onRetry: () => void; children: ReactNode };
type BoundaryState = { error: Error | null; reloading: boolean };

class ToolBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null, reloading: false };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error, reloading: false };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Tool failed', error, info.componentStack);
    if (isLoadFailure(error)) {
      if (attemptChunkReload(window.location.pathname)) {
        this.setState({ reloading: true });
        return;
      }
      // Suppress expected offline and known stale-deploy chunk failures, while
      // still reporting genuinely broken deploys that persist after a reload.
      if (navigator.onLine && !offlineStore.get().stale) {
        reportCaughtError(error);
      }
      return;
    }
    // The boundary keeps the error from reaching the window, so the error
    // report listener is handed it directly (a no-op where there is none).
    reportCaughtError(error);
  }

  override render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    if (reloading) return <ToolSkeleton />;
    const loadFailure = isLoadFailure(error);
    const stale = offlineStore.get().stale;
    const online = typeof navigator !== 'undefined' && navigator.onLine;
    const offerReload = loadFailure && (stale || online);
    const offerRetry = !(loadFailure && stale);
    return (
      <div data-tool-error>
        <Notice
          tone="danger"
          role="alert"
          title={loadFailure ? s.thisToolDidNotFinish : s.thisToolRanIntoA}
          actions={
            <>
              {offerReload ? (
                <Button
                  size="sm"
                  icon={<RotateCw aria-hidden="true" />}
                  onClick={() => pageNavigation.reload()}
                >
                  {s.reloadPage}
                </Button>
              ) : null}
              {offerRetry ? (
                <Button
                  size="sm"
                  variant={offerReload ? 'secondary' : undefined}
                  icon={offerReload ? undefined : <RotateCw aria-hidden="true" />}
                  onClick={(event) => {
                    // This button goes away with the notice. Focus moves to the
                    // tool's own region, which stays, so it is not dropped on <body>.
                    const region = event.currentTarget.closest<HTMLElement>('[data-tool]');
                    this.setState({ error: null, reloading: false });
                    this.props.onRetry();
                    region?.focus({ preventScroll: true });
                  }}
                >
                  {s.tryAgain}
                </Button>
              ) : null}
            </>
          }
        >
          {loadFailure && !offerReload ? s.checkYourConnectionAnd : s.reloadingItUsuallyHelps}
        </Notice>
      </div>
    );
  }
}

export type ToolHostProps = {
  /** The route's slug. On a preset route this is the preset's, and its host's code loads. */
  slug: string;
  /** What the tool is told about the page it is on, from its meta.ts. */
  runtime?: ToolRuntime;
};

/**
 * Renders the lazy component it is handed. Kept separate so its type is stable.
 * The tool's code arrives after the page, so it fades in where its placeholder
 * was rather than replacing it in one frame.
 */
function ToolSlot({ tool: Tool }: { tool: LazyTool }) {
  return (
    <div data-tool-arrived className="animate-fade">
      <Tool />
    </div>
  );
}

/**
 * Builds the component that mounts a category's tools on demand.
 *
 * Each generated src/generated/hosts/<category>.tsx calls this with a map of
 * slug -> dynamic import. A tool page therefore downloads its own tool's code
 * and nothing else. Tools render on the client only: they are free to use
 * browser APIs during render and cannot cause hydration mismatches.
 */
export function createToolHost(category: string, loaders: Record<string, Loader>) {
  const cache = new Map<string, LazyTool>();
  /** Tools whose code has arrived: they render at once, with nothing to wait for. */
  const arrived = new Set<string>();

  function resolve(slug: string): LazyTool | null {
    const loader = loaders[slug];
    if (!loader) return null;
    let tool = cache.get(slug);
    if (!tool) {
      const next: LazyTool = lazy(() => {
        let pending: Promise<ToolModule>;
        try {
          pending = loader();
        } catch (error) {
          if (cache.get(slug) === next) cache.delete(slug);
          return Promise.reject(error);
        }
        return pending.then(
          (module) => {
            arrived.add(slug);
            return module;
          },
          (error) => {
            if (cache.get(slug) === next) cache.delete(slug);
            throw error;
          },
        );
      });
      cache.set(slug, next);
      tool = next;
    }
    return tool;
  }

  function ToolHost({ slug, runtime }: ToolHostProps) {
    // Wait until the route itself has committed before mounting the lazy tool,
    // so client-side navigations (and their view transitions) commit the shell
    // and update the URL immediately rather than holding for tool chunks. A
    // tool whose code has already arrived (coming back to it) suspends nothing,
    // so it renders in the navigation's own commit instead of behind a
    // placeholder for a frame. Never true while hydrating: no tool has loaded yet.
    const [readySlug, setReadySlug] = useState<string | null>(null);
    const [, setAttempt] = useState(0);
    const tool = resolve(slug);
    const loaded = arrived.has(slug);

    useEffect(() => {
      if (!tool || loaded || readySlug === slug) return;
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setReadySlug(slug);
      });
      return () => {
        cancelled = true;
      };
    }, [slug, tool, loaded, readySlug]);

    if (!tool) {
      return (
        <Notice tone="danger" role="alert" title={s.thisToolIsNotAvailable}>
          {s.notRegistered(code`${category}/${slug}`)}
        </Notice>
      );
    }

    return (
      // Keyed by slug so an error in one tool does not stick when moving to another.
      <ToolBoundary key={slug} onRetry={() => setAttempt((current) => current + 1)}>
        {readySlug === slug || loaded ? (
          <Suspense fallback={<ToolSkeleton />}>
            <ToolRuntimeProvider value={runtime ?? null}>
              <ToolSlot tool={tool} />
            </ToolRuntimeProvider>
            {/* Appears only once the tool's code has loaded and rendered. */}
            <span data-tool-ready hidden />
          </Suspense>
        ) : (
          <ToolSkeleton />
        )}
      </ToolBoundary>
    );
  }

  ToolHost.displayName = `ToolHost(${category})`;
  return ToolHost;
}
