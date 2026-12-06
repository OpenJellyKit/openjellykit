'use client';

import { useEffect, type ReactNode } from 'react';
import { useStore } from '@/ui/store-hooks';
import { applySettings, settingsStore } from './settings-store';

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
