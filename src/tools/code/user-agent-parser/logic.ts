import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

/** The parts of bowser's result this tool uses. */
export type ParsedUserAgent = {
  browser: { name?: string; version?: string };
  os: { name?: string; version?: string; versionName?: string };
  platform: { type?: string; vendor?: string; model?: string };
  engine: { name?: string; version?: string };
};

const MAX_LENGTH = 2048;

/** Trims the text and removes a copied "User-Agent:" header name. */
export function cleanUserAgent(text: string): string {
  const trimmed = text.trim().replace(/^user-agent\s*:\s*/i, '');
  if (trimmed === '') throw new ToolError(s.empty);
  if (trimmed.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  if (/[\r\n]/.test(trimmed)) throw new ToolError(s.oneAtATime);
  return trimmed;
}

const DEVICES: Record<string, string> = {
  desktop: s.desktop,
  mobile: s.mobile,
  tablet: s.tablet,
  tv: s.tv,
  bot: s.bot,
};

function named(name: string | undefined, version: string | undefined): string | null {
  if (!name) return null;
  return version ? s.withVersion(name, version) : name;
}

function majorOnly(name: string | undefined, version: string | undefined): string | null {
  if (!name) return null;
  const major = version?.split('.')[0];
  return major ? s.withVersion(name, major) : name;
}

/** Turns bowser's result into the readout. Pure: tested without the library. */
export function describeUserAgent(ua: string, parsed: ParsedUserAgent): Readout {
  const { browser, os, platform, engine } = parsed;
  const browserText = named(browser.name, browser.version);
  const osText = os.name
    ? os.version && os.versionName && os.versionName !== os.version
      ? s.osWithName(os.name, os.version, os.versionName)
      : (named(os.name, os.version) ?? os.name)
    : null;
  const device = (platform.type && DEVICES[platform.type]) || s.unknownDevice;
  const recognised = Boolean(browser.name || os.name || platform.type);
  // Firefox fixes the Gecko/ token at the build date 20100101; its engine version is the rv: value.
  const engineVersion =
    engine.name === 'Gecko' && /^\d{8}$/.test(engine.version ?? '')
      ? /rv:([\d.]+)/.exec(ua)?.[1]
      : engine.version;

  const notes: ReadoutSection[] = [];
  // These versions are frozen by the browsers, so they say nothing about the real system.
  const frozenOs: string[] = [];
  if (/Windows NT 10\.0/.test(ua)) frozenOs.push(s.windowsNote);
  if (/Mac OS X 10_15_7/.test(ua)) frozenOs.push(s.macNote);
  if (/Android 10; K\)/.test(ua)) frozenOs.push(s.androidNote);
  if (platform.type === 'bot') notes.push({ kind: 'note', tone: 'info', text: s.botNote });
  for (const text of frozenOs) notes.push({ kind: 'note', tone: 'info', text });
  if (/(?:Chrome|CriOS|Edg|OPR)\/\d+\.0\.0\.0\b/.test(ua)) {
    notes.push({ kind: 'note', tone: 'info', text: s.reducedNote });
  }
  if (!recognised) notes.push({ kind: 'note', tone: 'warn', text: s.notRecognisedNote });

  const shortBrowser = majorOnly(browser.name, browser.version) ?? s.unknown;
  const shortOs = frozenOs.length > 0 ? os.name : named(os.name, os.versionName ?? os.version);
  const summary = !recognised
    ? { tone: 'warn' as const, text: s.notRecognised }
    : {
        tone: 'ok' as const,
        text: shortOs
          ? s.summary(shortBrowser, shortOs, device)
          : s.summaryNoOs(shortBrowser, device),
      };

  return {
    summary,
    sections: [
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.browser, value: browserText ?? s.unknown },
          { label: s.engine, value: named(engine.name, engineVersion) ?? s.unknown },
          { label: s.os, value: osText ?? s.unknown },
          { label: s.device, value: device },
          ...(platform.vendor ? [{ label: s.vendor, value: platform.vendor }] : []),
          ...(platform.model ? [{ label: s.model, value: platform.model }] : []),
        ],
      },
      ...notes,
    ],
  };
}

export async function inspectUserAgent(text: string): Promise<Readout> {
  const ua = cleanUserAgent(text);
  const { default: Bowser } = await import('bowser');
  return describeUserAgent(ua, Bowser.parse(ua));
}
