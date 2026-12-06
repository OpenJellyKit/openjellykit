import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'browser-info',
  category: 'code',
  title: 'Browser Info',
  description:
    'See what your browser reports about itself: screen and window size, pixel ratio, languages, time zone, features and media formats.',
  intro:
    'A single page of the facts web developers and support teams ask for: screen, window and device-pixel sizes, pixel ratio, color depth, color-scheme and motion preferences, languages, locale formatting, time zone and UTC offset, logical processors and memory where the browser reveals them, the graphics renderer, and the user-agent string with the browser, engine and operating system read from it.\n\nIt also checks which web platform features exist here and which audio and video formats the browser says it can play or record. Copy the whole report as text to paste into a bug report. Everything is read inside this page and nothing is sent anywhere.',
  keywords: [
    'what is my browser',
    'user agent',
    'screen resolution',
    'viewport size',
    'device pixel ratio',
    'my time zone',
    'browser languages',
    'codec support',
    'feature detection',
    'system info',
    'webgl renderer',
  ],
  related: [
    'code/keyboard-event-inspector',
    'code/json-formatter',
    'code/regex-tester',
    'code/semver-calculator',
  ],
  howItWorks: [
    'When the page opens it reads the screen, window, media-query preferences, Intl settings and navigator properties that every page can see, and reads them again when the window is resized.',
    'Features are found by checking that each API exists. Nothing is switched on and no permission is requested, so a listed feature may still ask you before a site can use it.',
    'Media formats are the browser’s own answers to canPlayType and MediaRecorder.isTypeSupported; it answers “probably” or “maybe” because it cannot be sure until it opens a real file.',
    'Browser, engine and operating system are parsed from the user-agent string with a small library that loads after the page has opened.',
  ],
  faq: [
    {
      q: 'Does this page send my details anywhere?',
      a: 'No. The report is built in this page from what your browser exposes to every website, and it stays here unless you copy it. That also means any site you visit can read the same facts.',
    },
    {
      q: 'Why is device memory or the graphics renderer missing?',
      a: 'Some browsers withhold them to make tracking harder: Safari and Firefox do not report device memory, and the renderer may be generic or absent. The page says “Not reported” rather than guessing.',
    },
    {
      q: 'Why does the browser version look wrong?',
      a: 'Browsers increasingly freeze or simplify their user-agent string, and some extensions change it, so the browser, engine and operating system read from it may be approximate. The raw string is shown so you can check.',
    },
    {
      q: 'Why do the window size and screen size differ?',
      a: 'The screen size is the whole display in CSS pixels; the window content area excludes toolbars and the browser frame. Multiply by the pixel ratio to get physical device pixels.',
    },
  ],
});
