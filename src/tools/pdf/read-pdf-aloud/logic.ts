/**
 * Reading aloud, without the browser: the text split into sentences, the
 * choice of an on-device voice, and the reading queue, a state machine driven
 * by injected speak and timer functions so that every browser quirk it copes
 * with can be tested in Node.
 */

import { code } from '@/lib/strings';

// ---------------------------------------------------------------- sentences

/** Longest utterance, in characters. Some engines stop partway through long ones. */
export const MAX_UTTERANCE = 240;

// Sentence-ending marks: Latin, CJK full-width, Devanagari danda, Arabic
// question mark, Ethiopic full stop.
const TERMINAL = /[.!?…‼⁇⁈⁉。！？｡।॥؟።፧]/u;
// Full-width marks end a sentence with no space after them.
const CLOSED_TERMINAL = /[。！？｡]/u;
const CLOSER = /["'”’»」』）)\]】〕›]/u;
const OPENER = /["'“‘«「『（(\[【〔‹]/u;

// Abbreviations followed by a name, so that a full stop after them does not
// end the sentence even before a capital ("Dr. Smith", "Jan. 5"). Ones that
// often end a sentence (etc., Inc., Ltd.) are left out on purpose.
const TITLES = new Set(
  (
    code`mr mrs ms mx dr prof st sr jr rev gen col capt lt sgt hon mt ft ed approx ca cf vs viz al ` +
    code`jan feb mar apr jun jul aug sep sept oct nov dec mme mlle hr fr sra`
  ).split(' '),
);
// Abbreviations followed by a number ("No. 5", "Fig. 3"); before a word they may end a sentence.
const NUMBERED = new Set(code`no nos nr fig figs vol vols pp p ch sec art eq`.split(' '));

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /\s/u.test(character);
}

/** The word just before position `end`: back to the last space, opening marks removed. */
function wordBefore(text: string, start: number, end: number): string {
  let from = end;
  while (from > start && !isSpace(text[from - 1])) from -= 1;
  return text.slice(from, end).replace(/^[^\p{L}\p{N}]+/u, '');
}

function endsSentence(text: string, start: number, at: number, after: number): boolean {
  const mark = text[at] ?? '';
  if (CLOSED_TERMINAL.test(mark)) return true;
  if (after >= text.length) return true;
  // "3.14", "example.com": no space after the mark, no end.
  if (!isSpace(text[after])) return false;
  let next = after;
  while (next < text.length && (isSpace(text[next]) || OPENER.test(text[next] ?? ''))) next += 1;
  const following = text[next] ?? '';
  // "“Help!” she cried", "wait... and then", "etc. and so on".
  if (/\p{Ll}/u.test(following)) return false;
  if (mark === '.' && after === at + 1) {
    const word = wordBefore(text, start, at);
    // "J. R. R. Tolkien": a single capital is an initial.
    if (/^\p{Lu}$/u.test(word)) return false;
    // "e.g.", "U.S.", "Ph.D.": short letter groups joined by dots are an
    // abbreviation. A number, an address or an email ("3.14.", "example.com.")
    // ends its sentence like any other word.
    if (/^(?:\p{L}{1,3}\.)+\p{L}{1,3}$/u.test(word)) return false;
    const lower = word.toLowerCase();
    if (TITLES.has(lower)) return false;
    if (NUMBERED.has(lower) && /\p{Nd}/u.test(following)) return false;
  }
  return true;
}

/** Splits one paragraph's text into sentences, before any chunking. */
function rawSentences(paragraph: string): string[] {
  const text = paragraph.replace(/\s+/gu, ' ').trim();
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    if (!TERMINAL.test(text[i] ?? '')) {
      i += 1;
      continue;
    }
    let after = i + 1;
    while (after < text.length && TERMINAL.test(text[after] ?? '')) after += 1;
    while (after < text.length && CLOSER.test(text[after] ?? '')) after += 1;
    if (endsSentence(text, start, i, after)) {
      const sentence = text.slice(start, after).trim();
      if (sentence !== '') out.push(sentence);
      start = after;
    }
    i = after;
  }
  const rest = text.slice(start).trim();
  if (rest !== '') out.push(rest);
  return out;
}

const BREAK_AFTER = /[,;:—–]/u;
const WIDE_BREAK = /[、，；：]/u;

/**
 * Cuts a sentence longer than `max` characters into pieces of at most `max`:
 * after a comma, semicolon, colon or dash in the last 60% where there is one,
 * else at a space, else (scripts written without spaces) at `max`, never
 * inside a character and never just before a combining mark.
 */
export function chunkSentence(sentence: string, max = MAX_UTTERANCE): string[] {
  const characters = Array.from(sentence);
  if (characters.length <= max) return [sentence];
  const pieces: string[] = [];
  let from = 0;
  while (characters.length - from > max) {
    const limit = from + max;
    const floor = from + Math.floor(max * 0.4);
    let cut = -1;
    for (let k = limit; k > floor && cut < 0; k -= 1) {
      const before = characters[k - 1] ?? '';
      if (WIDE_BREAK.test(before) || (BREAK_AFTER.test(before) && isSpace(characters[k]))) cut = k;
    }
    for (let k = limit; k > floor && cut < 0; k -= 1) {
      if (isSpace(characters[k])) cut = k;
    }
    if (cut < 0) {
      cut = limit;
      while (cut > floor && /\p{M}/u.test(characters[cut] ?? '')) cut -= 1;
    }
    const piece = characters.slice(from, cut).join('').trim();
    if (piece !== '') pieces.push(piece);
    from = cut;
  }
  const last = characters.slice(from).join('').trim();
  if (last !== '') pieces.push(last);
  return pieces;
}

/**
 * The sentences of a paragraph, each short enough to speak as one utterance.
 * A sentence ends at . ! ? … (and the full-width, Devanagari, Arabic and
 * Ethiopic marks) followed by a space and not by a lower-case letter, and
 * right after 。！？. A full stop after an initial, after a word with dots
 * inside or after a title such as Dr. or No. does not end one; nor does one
 * inside a number. Text with no such marks (Thai, for one) is cut by length.
 */
export function splitSentences(paragraph: string, max = MAX_UTTERANCE): string[] {
  return rawSentences(paragraph).flatMap((sentence) => chunkSentence(sentence, max));
}

/** One sentence of the document, numbered across the whole document from 0. */
export type Sentence = { index: number; page: number; text: string };

/** A page as paragraphs of sentences, numbered on from `firstIndex`. Empty paragraphs are left out. */
export function pageSentences(
  page: number,
  paragraphs: readonly string[],
  firstIndex: number,
): Sentence[][] {
  let index = firstIndex;
  return paragraphs
    .map((paragraph) =>
      splitSentences(paragraph).map((text) => {
        const sentence = { index, page, text };
        index += 1;
        return sentence;
      }),
    )
    .filter((sentences) => sentences.length > 0);
}

/**
 * The document's sentences as they arrive, page by page: what the reading
 * queue reads from and what the page shows. Pages not read yet are
 * `undefined`; a page without text is an empty list.
 */
export class SentenceBook {
  readonly pages: (Sentence[][] | undefined)[] = [];
  pageCount = 0;
  complete = false;
  private readonly texts: string[] = [];
  private readonly pageOfSentence: number[] = [];
  private readonly firstOfPage: number[] = [];
  private readonly countOfPage: number[] = [];

  open(pageCount: number): void {
    this.pageCount = pageCount;
  }

  /** Adds the next page read. Its sentences are numbered after those already known. */
  addPage(page: number, paragraphs: readonly string[]): void {
    const sentences = pageSentences(page, paragraphs, this.texts.length);
    this.firstOfPage[page - 1] = this.texts.length;
    for (const sentence of sentences.flat()) {
      this.texts.push(sentence.text);
      this.pageOfSentence.push(page);
    }
    this.countOfPage[page - 1] = this.texts.length - (this.firstOfPage[page - 1] ?? 0);
    this.pages[page - 1] = sentences;
  }

  get count(): number {
    return this.texts.length;
  }

  text(index: number): string {
    return this.texts[index] ?? '';
  }

  /** The page a sentence is on, or null for an index past the end. */
  pageOf(index: number): number | null {
    return this.pageOfSentence[index] ?? null;
  }

  /** Where a sentence is: its page, its number on that page from 1, and the page's sentence count. */
  position(index: number): { page: number; sentence: number; total: number } | null {
    const page = this.pageOf(index);
    if (page === null) return null;
    const first = this.firstOfPage[page - 1] ?? 0;
    return { page, sentence: index - first + 1, total: this.countOfPage[page - 1] ?? 0 };
  }

  /** The first sentence on this page or a later one already read, or null. */
  firstFrom(page: number): number | null {
    for (let p = Math.max(1, page); p <= this.pages.length; p += 1) {
      const count = this.countOfPage[p - 1] ?? 0;
      if (count > 0) return this.firstOfPage[p - 1] ?? null;
    }
    return null;
  }
}

// ---------------------------------------------------------------- voices

/** What the tool needs from a `SpeechSynthesisVoice`. */
export type VoiceInfo = {
  id: string;
  name: string;
  lang: string;
  local: boolean;
  isDefault: boolean;
};

/** A stable key for a voice: some engines repeat a voiceURI across languages. */
export function voiceId(voice: { voiceURI: string; name: string; lang: string }): string {
  return [voice.voiceURI, voice.name, voice.lang].join('\u0000');
}

const tag = (language: string) => language.trim().replace(/_/g, '-').toLowerCase();
const primary = (language: string) => tag(language).split('-')[0] ?? '';

/** Whether two language tags name the same language, regions aside ("en-GB", "en_us"). */
export function sameLanguage(a: string, b: string): boolean {
  return primary(a) !== '' && primary(a) === primary(b);
}

/**
 * The voices that run on this device (`localService` true), without
 * duplicates, sorted by language and name. A network voice sends the text to
 * a speech server, so it is never offered.
 */
export function onDeviceVoices(voices: readonly VoiceInfo[]): VoiceInfo[] {
  const seen = new Set<string>();
  return voices
    .filter((voice) => {
      if (voice.local !== true || seen.has(voice.id)) return false;
      seen.add(voice.id);
      return true;
    })
    .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

/**
 * The voice to start with: one for the document's language (the exact tag
 * first, then the same language in another region; the system default first
 * among equals), else one for the browser's languages, else the system
 * default. `matched` says whether it speaks the document's language (or, when
 * the document declares none, the browser's).
 */
export function pickVoice(
  voices: readonly VoiceInfo[],
  documentLanguage: string | null,
  browserLanguages: readonly string[],
): { voice: VoiceInfo | null; matched: boolean } {
  const find = (language: string): VoiceInfo | null => {
    const exact = voices.filter((voice) => tag(voice.lang) === tag(language));
    const near = voices.filter((voice) => primary(voice.lang) === primary(language));
    for (const list of [exact, near]) {
      const chosen = list.find((voice) => voice.isDefault) ?? list[0];
      if (chosen) return chosen;
    }
    return null;
  };
  if (documentLanguage) {
    const voice = find(documentLanguage);
    if (voice) return { voice, matched: true };
  }
  for (const language of browserLanguages) {
    const voice = find(language);
    if (voice) return { voice, matched: documentLanguage === null };
  }
  const fallback = voices.find((voice) => voice.isDefault) ?? voices[0] ?? null;
  return { voice: fallback, matched: false };
}

// ---------------------------------------------------------------- the reading queue

export type UtteranceEvents = {
  onStart: () => void;
  onEnd: () => void;
  onError: (code: string) => void;
  onPause: () => void;
  onResume: () => void;
};

export type SpeechSettings = { voice: string; rate: number };

/** The speech engine as the queue uses it. In the browser, `speechSynthesis`. */
export type Speaker = {
  speak: (text: string, settings: SpeechSettings, events: UtteranceEvents) => void;
  cancel: () => void;
  pause: () => void;
  resume: () => void;
};

export type Timers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

export type QueueStatus = 'stopped' | 'playing' | 'paused' | 'waiting' | 'finished';

/**
 * Why reading stopped or skipped on its own: speech never started
 * (`silent`), an utterance was cut off (`interrupted`), the engine reported
 * an error (`failed`, with its code), the page was hidden (`hidden`), or an
 * utterance never reported its end and reading moved on (`skipped`).
 */
export type QueueProblem =
  { kind: 'silent' | 'interrupted' | 'hidden' | 'skipped' } | { kind: 'failed'; code: string };

export type QueueState = { status: QueueStatus; index: number; problem: QueueProblem | null };

export type QueueSource = {
  /** Sentences known so far. */
  count: () => number;
  text: (index: number) => string;
  /** No more sentences will come. */
  complete: () => boolean;
};

/** How long to wait for the engine to confirm a pause or a resume before working around it. */
export const CHECK_MS = 1200;
/** The least time an utterance is given before the watchdog acts. */
export const START_MS = 5000;

/** A generous upper bound on how long a sentence takes: twice a slow pace, plus slack. */
export function utteranceBudget(text: string, rate: number): number {
  const characters = Array.from(text).length;
  const perSecond = 12 * Math.max(0.1, rate);
  return Math.max(START_MS, Math.round((characters / perSecond) * 2000 + 4000));
}

/**
 * Plays sentences one at a time through a `Speaker`. Each utterance carries a
 * generation number, so the late events of one that was cancelled are
 * ignored. Pause asks the engine to pause and, if it does not confirm within
 * `CHECK_MS`, cancels so the sentence starts again on resume; resume works the
 * same way. A watchdog moves on when an utterance that started never ends,
 * and stops with a reason when one never starts. Voice and rate changes apply
 * from the next sentence.
 */
export class ReadingQueue {
  private state: QueueState = { status: 'stopped', index: 0, problem: null };
  private generation = 0;
  private started = false;
  /** An utterance has been handed to the engine and has not ended. */
  private active = false;
  /** Paused by the engine, so resuming continues mid-sentence. */
  private native = false;
  /**
   * The engine was told to pause and not to resume since. Cancelling does not
   * end a pause (Web Speech API), so the next utterance would wait for ever.
   */
  private enginePaused = false;
  private watchdog: unknown = null;
  private check: unknown = null;

  constructor(
    private readonly speaker: Speaker,
    private readonly timers: Timers,
    private readonly source: QueueSource,
    private settings: SpeechSettings,
    private readonly onChange: (state: QueueState) => void,
  ) {}

  get current(): QueueState {
    return this.state;
  }

  /** Voice and rate for the sentences to come; the one being spoken is left alone. */
  setSettings(settings: SpeechSettings): void {
    this.settings = settings;
  }

  play(): void {
    if (this.state.status === 'playing' || this.state.status === 'waiting') return;
    if (this.state.status === 'paused' && this.native) {
      this.resumeNative();
      return;
    }
    if (
      this.state.status === 'finished' ||
      (this.source.complete() && this.state.index >= this.source.count())
    ) {
      this.state = { ...this.state, index: 0 };
    }
    this.speakCurrent();
  }

  pause(): void {
    if (this.state.status === 'waiting') {
      this.set({ status: 'paused', problem: null });
      return;
    }
    if (this.state.status !== 'playing') return;
    this.clearTimers();
    this.native = true;
    const generation = this.generation;
    this.speaker.pause();
    this.enginePaused = true;
    this.set({ status: 'paused', problem: null });
    this.check = this.timers.set(() => {
      this.check = null;
      // Not confirmed: the engine may still be speaking. Stop it; the
      // sentence starts again on resume.
      if (generation === this.generation && this.native) this.halt();
    }, CHECK_MS);
  }

  toggle(): void {
    if (this.state.status === 'playing' || this.state.status === 'waiting') this.pause();
    else this.play();
  }

  stop(): void {
    this.halt();
    this.set({ status: 'stopped', problem: null });
  }

  next(): void {
    this.jump(this.state.index + 1);
  }

  previous(): void {
    this.jump(this.state.index - 1);
  }

  /** Moves to a sentence, and keeps reading if it was. */
  jump(index: number): void {
    const count = this.source.count();
    if (count === 0) return;
    const target = Math.max(0, Math.min(count - 1, Math.floor(index)));
    const reading = this.state.status === 'playing' || this.state.status === 'waiting';
    this.halt();
    this.state = { ...this.state, index: target };
    if (reading) {
      this.speakCurrent();
      return;
    }
    this.set({
      status: this.state.status === 'finished' ? 'stopped' : this.state.status,
      problem: null,
    });
  }

  /** The page was hidden: phones stop speech then, so stop cleanly and say why. */
  interrupt(): void {
    if (this.state.status !== 'playing') return;
    this.halt();
    this.set({ status: 'paused', problem: { kind: 'hidden' } });
  }

  /** More sentences have arrived. */
  more(): void {
    if (this.state.status === 'waiting') this.speakCurrent();
  }

  dispose(): void {
    this.halt();
  }

  private set(patch: Partial<QueueState>): void {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  private clearTimers(): void {
    if (this.watchdog !== null) this.timers.clear(this.watchdog);
    if (this.check !== null) this.timers.clear(this.check);
    this.watchdog = null;
    this.check = null;
  }

  /** Cancels whatever is being spoken; its late events are ignored from now on. */
  private halt(): void {
    this.clearTimers();
    this.generation += 1;
    this.native = false;
    // Cancelling an engine with nothing to cancel is not harmless: some drop
    // the next utterance when it follows a cancel too closely.
    if (this.active) this.speaker.cancel();
    this.active = false;
  }

  private speakCurrent(problem: QueueProblem | null = null): void {
    this.halt();
    const { index } = this.state;
    if (index >= this.source.count()) {
      this.set({ status: this.source.complete() ? 'finished' : 'waiting', problem });
      return;
    }
    if (this.enginePaused) {
      this.speaker.resume();
      this.enginePaused = false;
    }
    const generation = this.generation;
    const mine = () => generation === this.generation;
    const text = this.source.text(index);
    this.started = false;
    this.active = true;
    this.set({ status: 'playing', problem });
    this.speaker.speak(text, this.settings, {
      onStart: () => {
        if (mine()) this.started = true;
      },
      onEnd: () => {
        if (!mine()) return;
        this.active = false;
        if (this.state.status === 'paused') {
          // The engine finished the sentence instead of pausing: stay
          // paused, on the next sentence.
          this.clearTimers();
          this.native = false;
          const index = this.state.index + 1;
          const done = index >= this.source.count() && this.source.complete();
          this.set({ index, status: done ? 'finished' : 'paused' });
          return;
        }
        this.advance(null);
      },
      onError: (code) => {
        if (!mine()) return;
        this.active = false;
        this.halt();
        this.set({
          status: 'paused',
          problem:
            code === 'interrupted' || code === 'canceled'
              ? { kind: 'interrupted' }
              : { kind: 'failed', code },
        });
      },
      onPause: () => {
        if (!mine() || !this.native || this.check === null) return;
        this.timers.clear(this.check);
        this.check = null;
      },
      onResume: () => {
        if (!mine()) return;
        this.started = true;
        if (this.check !== null) this.timers.clear(this.check);
        this.check = null;
      },
    });
    this.armWatchdog(text);
  }

  private armWatchdog(text: string): void {
    const generation = this.generation;
    this.watchdog = this.timers.set(
      () => {
        this.watchdog = null;
        if (generation !== this.generation || this.state.status !== 'playing') return;
        if (this.started) {
          // It was spoken, but the end never came: some engines drop the event.
          this.advance({ kind: 'skipped' });
        } else {
          this.halt();
          this.set({ status: 'paused', problem: { kind: 'silent' } });
        }
      },
      utteranceBudget(text, this.settings.rate),
    );
  }

  private advance(problem: QueueProblem | null): void {
    this.state = { ...this.state, index: this.state.index + 1 };
    this.speakCurrent(problem);
  }

  private resumeNative(): void {
    this.clearTimers();
    const generation = this.generation;
    this.native = false;
    this.speaker.resume();
    this.enginePaused = false;
    this.set({ status: 'playing', problem: null });
    this.check = this.timers.set(() => {
      this.check = null;
      // Not confirmed: start the sentence again.
      if (generation === this.generation && this.state.status === 'playing') this.speakCurrent();
    }, CHECK_MS);
    this.armWatchdog(this.source.text(this.state.index));
  }
}
