import { code } from '@/lib/strings';
import { CODECS, type CodecId, type FeatureId, type ParsedAgent, type Snapshot } from './logic';

/*
 * Reads what this browser reports about itself. Every probe checks that an API exists before
 * touching it, and asks for no permission: presence is reported, nothing is requested.
 */

const LOSE_CONTEXT = code`WEBGL_lose_context`;

type Nav = Navigator & {
  deviceMemory?: number;
  gpu?: unknown;
  bluetooth?: unknown;
  usb?: unknown;
  serial?: unknown;
  wakeLock?: unknown;
};

function media(query: string): boolean {
  return typeof matchMedia === 'function' && matchMedia(query).matches;
}

function canvasEncodes(type: string): boolean {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL(type).startsWith(`data:${type}`);
  } catch {
    return false;
  }
}

type GlInfo = { webgl: boolean; webgl2: boolean; gpu: string | null };

function probeGl(): GlInfo {
  const info: GlInfo = { webgl: false, webgl2: false, gpu: null };
  try {
    const gl2 = document.createElement('canvas').getContext('webgl2');
    if (gl2) {
      info.webgl2 = true;
      gl2.getExtension(LOSE_CONTEXT)?.loseContext();
    }
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      info.webgl = true;
      const renderer: unknown = gl.getParameter(gl.RENDERER);
      if (typeof renderer === 'string' && renderer) info.gpu = renderer;
      gl.getExtension(LOSE_CONTEXT)?.loseContext();
    }
  } catch {
    // A browser with graphics disabled throws here; that is reported as "not available".
  }
  return info;
}

let stable: {
  features: Snapshot['features'];
  codecs: Snapshot['codecs'];
  gpu: string | null;
} | null = null;

/** Features and codecs do not change while the page is open, so they are probed once. */
function probeStable() {
  if (stable) return stable;
  const nav = navigator as Nav;
  const g = globalThis as Record<string, unknown>;
  const gl = probeGl();
  const features: Record<FeatureId, boolean> = {
    serviceWorker: 'serviceWorker' in nav,
    worker: typeof Worker === 'function',
    wasm: typeof WebAssembly === 'object',
    sharedMemory:
      typeof SharedArrayBuffer === 'function' && globalThis.crossOriginIsolated === true,
    webgl: gl.webgl,
    webgl2: gl.webgl2,
    webgpu: 'gpu' in nav,
    offscreen: typeof OffscreenCanvas === 'function',
    indexedDb: typeof indexedDB === 'object' && indexedDB !== null,
    clipboard: typeof nav.clipboard?.writeText === 'function',
    share: typeof nav.share === 'function',
    webrtc: typeof g.RTCPeerConnection === 'function',
    notifications: typeof g.Notification === 'function',
    geolocation: 'geolocation' in nav,
    bluetooth: 'bluetooth' in nav,
    usb: 'usb' in nav,
    serial: 'serial' in nav,
    filePicker: typeof g.showOpenFilePicker === 'function',
    compression: typeof g.CompressionStream === 'function',
    wakeLock: 'wakeLock' in nav,
    vibrate: typeof nav.vibrate === 'function',
    webauthn: typeof g.PublicKeyCredential === 'function',
    payment: typeof g.PaymentRequest === 'function',
    segmenter: typeof (Intl as Record<string, unknown>).Segmenter === 'function',
    viewTransitions:
      typeof (document as unknown as Record<string, unknown>).startViewTransition === 'function',
    webpEncode: canvasEncodes('image/webp'),
    avifEncode: canvasEncodes('image/avif'),
  };

  const codecs: Snapshot['codecs'] = {};
  const video = document.createElement('video');
  const recorder = typeof MediaRecorder === 'function' ? MediaRecorder : null;
  for (const id of Object.keys(CODECS) as CodecId[]) {
    const { mime, record } = CODECS[id];
    let play: '' | 'maybe' | 'probably' = '';
    try {
      const answer = video.canPlayType(mime);
      play = answer === 'probably' || answer === 'maybe' ? answer : '';
    } catch {
      play = '';
    }
    let canRecord: boolean | null = null;
    if (record) {
      try {
        canRecord = recorder ? recorder.isTypeSupported(record) : false;
      } catch {
        canRecord = false;
      }
    }
    codecs[id] = { play, record: canRecord };
  }
  stable = { features, codecs, gpu: gl.gpu };
  return stable;
}

function pointerKind(): Snapshot['pointer'] {
  if (typeof matchMedia !== 'function') return null;
  if (media('(pointer: fine)')) return 'fine';
  if (media('(pointer: coarse)')) return 'coarse';
  if (media('(pointer: none)')) return 'none';
  return null;
}

export function collect(now = new Date()): Snapshot {
  const nav = navigator as Nav;
  const { features, codecs, gpu } = probeStable();
  const resolved = Intl.DateTimeFormat().resolvedOptions();
  const hoverKnown = typeof matchMedia === 'function';
  return {
    screen: {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
    },
    colorDepth: screen.colorDepth,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    pixelRatio: window.devicePixelRatio || 1,
    orientation: screen.orientation?.type ?? null,
    colorScheme: media('(prefers-color-scheme: dark)')
      ? 'dark'
      : media('(prefers-color-scheme: light)')
        ? 'light'
        : null,
    reducedMotion: media('(prefers-reduced-motion: reduce)'),
    pointer: pointerKind(),
    hover: hoverKnown ? media('(hover: hover)') : null,
    language: nav.language ?? '',
    languages: [...(nav.languages ?? [])],
    locale: resolved.locale,
    timeZone: resolved.timeZone ?? '',
    offsetMinutes: -now.getTimezoneOffset(),
    numberExample: new Intl.NumberFormat().format(1234567.89),
    dateExample: new Intl.DateTimeFormat(undefined, {
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(now),
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    touchPoints: nav.maxTouchPoints ?? 0,
    gpu,
    cookies: nav.cookieEnabled,
    online: nav.onLine,
    secure: window.isSecureContext,
    isolated: globalThis.crossOriginIsolated === true,
    userAgent: nav.userAgent,
    features,
    codecs,
  };
}

/** Browser, engine and OS from the user-agent string, loaded only when the page asks. */
export async function parseAgent(userAgent: string): Promise<ParsedAgent> {
  const { parse } = await import('bowser');
  const result = parse(userAgent);
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ') || null;
  return {
    browser: join(result.browser.name, result.browser.version),
    engine: join(result.engine.name, result.engine.version),
    os: join(result.os.name, result.os.versionName ?? result.os.version),
    platform: result.platform.type ?? null,
  };
}
