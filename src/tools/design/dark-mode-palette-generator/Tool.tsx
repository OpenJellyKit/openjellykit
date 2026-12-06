'use client';

import { VisualShell } from '@/shells';
import { ErrorNotice, Notice } from '@/ui';
import {
  darkPaletteFor,
  formatRatio,
  inkOn,
  toCss,
  toCssAttribute,
  toJson,
  type DarkPalette,
} from './logic';
import type { Options } from './options';
import { fields } from './options';
import { s } from './strings';

function attempt(values: Options): { palette: DarkPalette } | { error: unknown } {
  try {
    return { palette: darkPaletteFor(values) };
  } catch (error) {
    return { error };
  }
}

function Theme({ palette, theme }: { palette: DarkPalette; theme: 'light' | 'dark' }) {
  const page = theme === 'light' ? palette.lightBackground : palette.darkBackground;
  const ink = inkOn(page);
  const title = s.themeLabel(theme === 'light' ? s.lightTheme : s.darkTheme);
  // The palette is the tool's output, so its colors are inline styles.
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-1 flex-col gap-2 rounded-md border border-line p-3"
      style={{ background: page, color: ink }}
    >
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {palette.tokens.map((token) => {
          const hex = token[theme];
          const ratio = formatRatio(theme === 'light' ? token.lightRatio : token.darkRatio);
          return (
            <li key={token.name} className="flex items-center gap-2 font-mono text-xs">
              <span
                aria-hidden="true"
                className="size-6 shrink-0 rounded-sm"
                style={{ background: hex, boxShadow: `inset 0 0 0 1px ${ink}33` }}
              />
              <span className="min-w-0 flex-1 truncate">{token.name}</span>
              <span>{hex}</span>
              <span className="w-16 text-right">
                {token.isBackground ? s.pageColor : s.ratio(ratio)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function DarkModePaletteGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const result = attempt(values);
        if ('error' in result) return <ErrorNotice error={result.error} />;
        return (
          <div className="flex w-full flex-col gap-3 sm:flex-row">
            <Theme palette={result.palette} theme="light" />
            <Theme palette={result.palette} theme="dark" />
          </div>
        );
      }}
      code={(values) => {
        const result = attempt(values);
        if ('error' in result) return [];
        const { palette } = result;
        return [
          { label: s.cssMedia, text: toCss(palette), filename: 'theme.css' },
          { label: s.cssAttribute, text: toCssAttribute(palette), filename: 'theme.css' },
          { label: s.json, text: toJson(palette), filename: 'tokens.json' },
        ];
      }}
      footer={(values) => {
        const result = attempt(values);
        if ('error' in result) return null;
        const capped = result.palette.tokens.filter((t) => t.capped).map((t) => t.name);
        const translucent = result.palette.tokens.some((t) => t.translucent);
        return (
          <div className="flex flex-col gap-2">
            {capped.length ? <Notice tone="warn">{s.capped(capped)}</Notice> : null}
            {translucent ? <Notice tone="info">{s.translucent}</Notice> : null}
            <Notice tone="info">{s.how}</Notice>
          </div>
        );
      }}
    />
  );
}
