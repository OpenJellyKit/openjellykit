'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useStore } from '@/ui/store-hooks';
import { useChromeCode } from './lazy-chrome';
import { applySettings, settingsStore } from './settings-store';
import type { StarPromptWords } from './StarPrompt';
import { canShowStarPrompt, STAR_PROMPT_DELAY_MS } from './star-prompt-storage';

const loadStarPrompt = () => import('./StarPrompt');

/** Keeps <html> in step with the stored settings and the system theme. */
export function ThemeSync() {
  const settings = useStore(settingsStore);

  useEffect(() => {
    applySettings(settings);
    if (settings.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applySettings(settings);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [settings]);

  return null;
}

/**
 * Header button that flips between light and dark. Both icons are rendered
 * (by the server component that places this button) and CSS shows the right
 * one, so the server HTML is correct for any theme. Its words are passed in
 * the same way, so the strings table stays out of every page's script.
 */
export function ThemeToggle({
  sun,
  moon,
  label,
  title,
}: {
  sun: ReactNode;
  moon: ReactNode;
  label: string;
  title: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={() => {
        const dark = document.documentElement.dataset.theme === 'dark';
        settingsStore.set((current) => ({ ...current, theme: dark ? 'light' : 'dark' }));
      }}
      className="flex size-9 press-small items-center justify-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
    >
      <span className="hidden dark:flex [&>svg]:size-[1.125rem]">{sun}</span>
      <span className="flex dark:hidden [&>svg]:size-[1.125rem]">{moon}</span>
    </button>
  );
}

/**
 * Ultra-thin mount shell for the floating GitHub Star prompt. Lives in this
 * module (already shared by every route) so adding it costs no extra client
 * chunk; the prompt UI itself is fetched lazily only when eligible and after
 * a polite delay on a visible tab.
 */
export function StarPromptMount({
  repoUrl,
  githubIcon,
  starIcon,
  closeIcon,
  words,
}: {
  repoUrl: string;
  githubIcon: ReactNode;
  starIcon: ReactNode;
  closeIcon: ReactNode;
  words: StarPromptWords;
}) {
  const [closed, setClosed] = useState(false);
  const code = useChromeCode(loadStarPrompt);
  const { request, status } = code;
  const handleClose = useCallback(() => setClosed(true), []);

  useEffect(() => {
    if (closed || status === 'ready' || !canShowStarPrompt()) return;
    let timer: number | null = null;
    const arm = () => {
      if (document.hidden || timer !== null || !canShowStarPrompt()) return;
      timer = window.setTimeout(() => {
        timer = null;
        if (!document.hidden && canShowStarPrompt()) request();
      }, STAR_PROMPT_DELAY_MS);
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      } else {
        arm();
      }
    };
    arm();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [closed, request, status]);

  if (closed || !code.Component) return null;
  return (
    <code.Component
      repoUrl={repoUrl}
      githubIcon={githubIcon}
      starIcon={starIcon}
      closeIcon={closeIcon}
      words={words}
      onClose={handleClose}
    />
  );
}
