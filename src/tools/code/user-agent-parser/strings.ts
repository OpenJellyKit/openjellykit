import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('code/user-agent-parser', {
  inputLabel: 'User-agent string',
  placeholder: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 …',
  resultTitle: 'Parsed',
  emptyHint:
    'Paste a user-agent string from a log or a request header. “Load sample input” fills in the one this browser sends.',
  details: 'Details',
  browser: 'Browser',
  engine: 'Engine',
  os: 'Operating system',
  device: 'Device type',
  vendor: 'Device vendor',
  model: 'Device model',
  unknown: 'Not stated',
  withVersion: (name: string, version: string) => `${name} ${version}`,
  osWithName: (name: string, version: string, versionName: string) =>
    `${name} ${version} (${versionName})`,
  summary: (browser: string, os: string, device: string) => `${browser} on ${os} · ${device}`,
  summaryNoOs: (browser: string, device: string) => `${browser} · ${device}`,
  notRecognised: 'Not a browser this tool recognises',
  notRecognisedNote:
    'A client can put anything in its User-Agent header. This one does not match any known browser, crawler or operating system.',
  desktop: 'Desktop',
  mobile: 'Mobile phone',
  tablet: 'Tablet',
  tv: 'TV',
  bot: 'Bot or crawler',
  unknownDevice: 'Unknown device',
  botNote: 'This identifies an automated client such as a search engine crawler, not a person.',
  windowsNote:
    'Windows 11 still reports itself as Windows NT 10.0, so this may be Windows 10 or Windows 11.',
  macNote:
    'Browsers on macOS 11 and later still report 10.15.7, so the real macOS version is not in the string.',
  androidNote:
    'Chrome on Android reports “Android 10; K” for every phone, hiding the real Android version and model.',
  reducedNote:
    'Chromium-based browsers now send only the major version: the digits after it are always zeros.',
  empty: 'Paste a user-agent string.',
  oneAtATime: 'Paste one user-agent string at a time, on a single line.',
  tooLong: 'That is far longer than any real user-agent string.',
});
