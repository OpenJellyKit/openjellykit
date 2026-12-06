/**
 * Reads, in the browser, the attributes a fingerprinting script reads. Every
 * probe is wrapped so that a browser that blocks or lacks one still gives the
 * rest. Nothing here leaves the page.
 */
import { code } from '@/lib/strings';
import { FONTS, sha256Hex, type Signals } from './logic';

type NavigatorExtras = Navigator & {
  deviceMemory?: number;
  globalPrivacyControl?: boolean;
};

function attempt<T>(probe: () => T, fallback: T): T {
  try {
    return probe();
  } catch {
    return fallback;
  }
}

function drawProbe(): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 60;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.textBaseline = 'top';
  context.font = '16px serif';
  context.fillStyle = '#f60';
  context.fillRect(100, 5, 80, 30);
  context.fillStyle = '#069';
  context.fillText(code`Fingerprint ✓ 1.0 Ωж`, 4, 10);
  context.fillStyle = 'rgba(102, 204, 0, 0.7)';
  context.beginPath();
  context.arc(60, 40, 18, 0, Math.PI * 2);
  context.fill();
  return canvas.toDataURL();
}

async function canvasSignal(): Promise<Signals['canvas']> {
  const first = attempt(drawProbe, null);
  const second = attempt(drawProbe, null);
  if (!first || !second || first === 'data:,') return null;
  return { hash: await sha256Hex(first), noisy: first !== second };
}

function webglSignal(): Signals['webgl'] {
  const canvas = document.createElement('canvas');
  const gl = (canvas.getContext('webgl') ??
    canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
  if (!gl) return null;
  const info = gl.getExtension(code`WEBGL_debug_renderer_info`);
  const vendor = String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR) ?? '');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  gl.getExtension(code`WEBGL_lose_context`)?.loseContext();
  // A browser that hides the hardware reports a generic name such as "WebKit WebGL".
  const unmasked =
    Boolean(info) && !/^(webkit|mozilla)?\s*webgl$/i.test(renderer.trim()) && renderer !== '';
  return { vendor, renderer, unmasked };
}

function fontSignal(): string[] {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return [];
  const sample = code`mmmmmmmmmmlli10OQ@#`;
  const bases = ['monospace', 'serif', 'sans-serif'];
  const width = (family: string) => {
    context.font = code`72px ${family}`;
    return context.measureText(sample).width;
  };
  const baseWidths = bases.map(width);
  return FONTS.filter((font) =>
    bases.some((base, index) => width(code`"${font}", ${base}`) !== baseWidths[index]),
  );
}

function media(query: string): boolean {
  return attempt(() => window.matchMedia(query).matches, false);
}

export async function collectSignals(): Promise<Signals> {
  const nav = navigator as NavigatorExtras;
  return {
    userAgent: nav.userAgent,
    platform: attempt(() => nav.platform, ''),
    languages: attempt(() => [...(nav.languages ?? [nav.language])], []),
    timeZone: attempt(() => Intl.DateTimeFormat().resolvedOptions().timeZone ?? null, null),
    screen: {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
    },
    pixelRatio: window.devicePixelRatio || 1,
    colorDepth: screen.colorDepth,
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    memory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    touchPoints: nav.maxTouchPoints ?? 0,
    doNotTrack: nav.doNotTrack === '1',
    gpc: typeof nav.globalPrivacyControl === 'boolean' ? nav.globalPrivacyControl : null,
    darkScheme: media('(prefers-color-scheme: dark)'),
    reducedMotion: media('(prefers-reduced-motion: reduce)'),
    pdfViewer: typeof nav.pdfViewerEnabled === 'boolean' ? nav.pdfViewerEnabled : null,
    canvas: await canvasSignal().catch(() => null),
    webgl: attempt(webglSignal, null),
    fonts: attempt(fontSignal, []),
  };
}
