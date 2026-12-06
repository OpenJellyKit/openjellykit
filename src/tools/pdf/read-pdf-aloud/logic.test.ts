import { describe, expect, it } from 'vitest';
import {
  CHECK_MS,
  MAX_UTTERANCE,
  ReadingQueue,
  START_MS,
  chunkSentence,
  onDeviceVoices,
  pageSentences,
  pickVoice,
  sameLanguage,
  SentenceBook,
  splitSentences,
  utteranceBudget,
  voiceId,
  type QueueState,
  type Speaker,
  type SpeechSettings,
  type Timers,
  type UtteranceEvents,
  type VoiceInfo,
} from './logic';

describe('splitSentences', () => {
  it('splits ordinary prose at full stops, question and exclamation marks', () => {
    expect(splitSentences('It rained. Did it stop? No! We stayed in.')).toEqual([
      'It rained.',
      'Did it stop?',
      'No!',
      'We stayed in.',
    ]);
  });

  it('keeps titles, initials and inner-dot abbreviations with what follows', () => {
    expect(
      splitSentences('Dr. Smith met J. R. R. Tolkien in the U.S. on Jan. 5. They talked.'),
    ).toEqual(['Dr. Smith met J. R. R. Tolkien in the U.S. on Jan. 5.', 'They talked.']);
    expect(splitSentences('See Fig. 3 and No. 12, e.g. the last one. Done.')).toEqual([
      'See Fig. 3 and No. 12, e.g. the last one.',
      'Done.',
    ]);
  });

  it('does not split decimals, versions or addresses', () => {
    expect(splitSentences('Pi is 3.14159 and v2.0.1 is at example.com today. Next.')).toEqual([
      'Pi is 3.14159 and v2.0.1 is at example.com today.',
      'Next.',
    ]);
  });

  it('ends a sentence after a decimal, an address or an email that ends it', () => {
    expect(splitSentences('The value is 3.14. Next is 2.71.')).toEqual([
      'The value is 3.14.',
      'Next is 2.71.',
    ]);
    expect(
      splitSentences('See https://example.com/a.b?c=d. Then go to www.example.org. Done.'),
    ).toEqual(['See https://example.com/a.b?c=d.', 'Then go to www.example.org.', 'Done.']);
    expect(splitSentences('Write to a.b@example.com. Thanks. Meet at 5 p.m. Monday.')).toEqual([
      'Write to a.b@example.com.',
      'Thanks.',
      'Meet at 5 p.m. Monday.',
    ]);
    expect(splitSentences('She has a Ph.D. In physics too.')).toEqual([
      'She has a Ph.D. In physics too.',
    ]);
  });

  it('ends a sentence after etc. or Inc. before a capital, not before a lower-case word', () => {
    expect(splitSentences('Apples, pears etc. are fruit. Bread etc. Then more.')).toEqual([
      'Apples, pears etc. are fruit.',
      'Bread etc.',
      'Then more.',
    ]);
  });

  it('keeps closing quotes with their sentence and does not split before a lower-case speaker tag', () => {
    expect(splitSentences('“Help!” she cried. “Who’s there?” He waited.')).toEqual([
      '“Help!” she cried.',
      '“Who’s there?”',
      'He waited.',
    ]);
    expect(splitSentences('He said "stop." Then left.')).toEqual(['He said "stop."', 'Then left.']);
  });

  it('treats ellipses like the other marks', () => {
    expect(splitSentences('Well... maybe. Wait… No. Hmm?! Yes.')).toEqual([
      'Well... maybe.',
      'Wait…',
      'No.',
      'Hmm?!',
      'Yes.',
    ]);
  });

  it('splits Chinese and Japanese at full-width marks with no space', () => {
    expect(splitSentences('今日は雨です。明日は晴れ？そうです！')).toEqual([
      '今日は雨です。',
      '明日は晴れ？',
      'そうです！',
    ]);
    expect(splitSentences('他说：“好。”我们走吧。')).toEqual(['他说：“好。”', '我们走吧。']);
  });

  it('splits Hindi at the danda and Arabic at its question mark', () => {
    expect(splitSentences('यह एक वाक्य है। यह दूसरा है।')).toEqual(['यह एक वाक्य है।', 'यह दूसरा है।']);
    expect(splitSentences('كيف حالك؟ أنا بخير.')).toEqual(['كيف حالك؟', 'أنا بخير.']);
  });

  it('keeps emoji and accents whole', () => {
    expect(splitSentences('Ça va 😀. Très bien.')).toEqual(['Ça va 😀.', 'Très bien.']);
  });

  it('gives nothing for empty or blank text, and one sentence for text without marks', () => {
    expect(splitSentences('')).toEqual([]);
    expect(splitSentences('   \n  ')).toEqual([]);
    expect(splitSentences('no marks at all')).toEqual(['no marks at all']);
  });

  it('chunks very long sentences so no utterance is too long', () => {
    const long = Array.from({ length: 60 }, (_, i) => `clause number ${i}`).join(', ') + '.';
    const pieces = splitSentences(long);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((piece) => Array.from(piece).length <= MAX_UTTERANCE)).toBe(true);
    expect(pieces.join(' ')).toBe(long);
    expect(pieces[0]?.endsWith(',')).toBe(true);
  });
});

describe('chunkSentence', () => {
  it('cuts at spaces when there is no punctuation', () => {
    const pieces = chunkSentence('word '.repeat(30).trim(), 20);
    expect(pieces.every((piece) => piece.length <= 20 && !piece.startsWith(' '))).toBe(true);
    expect(pieces.join(' ')).toBe('word '.repeat(30).trim());
  });

  it('cuts text without spaces at the limit, never inside a character or before a mark', () => {
    const thai = 'ก'.repeat(50);
    expect(chunkSentence(thai, 20).map((p) => p.length)).toEqual([20, 20, 10]);
    const emoji = '😀'.repeat(45);
    expect(chunkSentence(emoji, 20).map((p) => Array.from(p).length)).toEqual([20, 20, 5]);
    const accented = 'é'.repeat(30);
    for (const piece of chunkSentence(accented, 15)) {
      expect(/^\p{M}/u.test(piece)).toBe(false);
    }
  });

  it('prefers a full-width comma in CJK text', () => {
    const text = `${'字'.repeat(15)}，${'字'.repeat(15)}`;
    expect(chunkSentence(text, 20)).toEqual([`${'字'.repeat(15)}，`, '字'.repeat(15)]);
  });

  it('stays fast on a hostile single sentence of a million characters', () => {
    const started = performance.now();
    const pieces = chunkSentence('x'.repeat(1_000_000));
    expect(pieces).toHaveLength(Math.ceil(1_000_000 / MAX_UTTERANCE));
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('pageSentences', () => {
  it('numbers sentences across paragraphs from the given index and drops empty ones', () => {
    const page = pageSentences(4, ['One. Two.', '', 'Three.'], 10);
    expect(page).toEqual([
      [
        { index: 10, page: 4, text: 'One.' },
        { index: 11, page: 4, text: 'Two.' },
      ],
      [{ index: 12, page: 4, text: 'Three.' }],
    ]);
  });
});

describe('SentenceBook', () => {
  it('numbers sentences across pages and finds where each one is', () => {
    const book = new SentenceBook();
    book.open(3);
    book.addPage(1, ['One. Two.']);
    book.addPage(2, []);
    book.addPage(3, ['Three.', 'Four. Five.']);
    book.complete = true;
    expect(book.count).toBe(5);
    expect(book.text(3)).toBe('Four.');
    expect(book.text(99)).toBe('');
    expect(book.pageOf(2)).toBe(3);
    expect(book.pageOf(5)).toBeNull();
    expect(book.position(4)).toEqual({ page: 3, sentence: 3, total: 3 });
    expect(book.position(1)).toEqual({ page: 1, sentence: 2, total: 2 });
    expect(book.position(9)).toBeNull();
    expect(book.pages[1]).toEqual([]);
  });

  it('finds the first sentence from a page on, skipping pages without text', () => {
    const book = new SentenceBook();
    book.open(4);
    book.addPage(1, ['A.']);
    book.addPage(2, []);
    book.addPage(3, ['B.']);
    expect(book.firstFrom(2)).toBe(1);
    expect(book.firstFrom(0)).toBe(0);
    expect(book.firstFrom(4)).toBeNull();
    expect(book.pages[3]).toBeUndefined();
  });

  it('holds a thousand pages without trouble', () => {
    const book = new SentenceBook();
    book.open(1000);
    const started = performance.now();
    for (let page = 1; page <= 1000; page += 1) {
      book.addPage(
        page,
        Array.from({ length: 6 }, () => 'A sentence here. And another one there.'),
      );
    }
    expect(book.count).toBe(12_000);
    expect(book.position(11_999)).toEqual({ page: 1000, sentence: 12, total: 12 });
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

const voice = (name: string, lang: string, local = true, isDefault = false): VoiceInfo => ({
  id: voiceId({ voiceURI: name, name, lang }),
  name,
  lang,
  local,
  isDefault,
});

describe('voices', () => {
  it('offers only on-device voices, once each, sorted', () => {
    const offered = onDeviceVoices([
      voice('Zed', 'en-US'),
      voice('Cloud', 'en-US', false),
      voice('Anna', 'de-DE'),
      voice('Zed', 'en-US'),
      voice('Amy', 'en-US'),
    ]);
    expect(offered.map((v) => v.name)).toEqual(['Anna', 'Amy', 'Zed']);
  });

  it('keys voices by URI, name and language', () => {
    expect(voiceId({ voiceURI: 'u', name: 'n', lang: 'en' })).not.toBe(
      voiceId({ voiceURI: 'u', name: 'n', lang: 'fr' }),
    );
  });

  const voices = [
    voice('Amy', 'en-GB'),
    voice('Bob', 'en-US', true, true),
    voice('Claire', 'fr-FR'),
    voice('Dora', 'fr-CA'),
  ];

  it('picks the exact language first, then the same language elsewhere', () => {
    expect(pickVoice(voices, 'fr-CA', ['en-US'])).toEqual({ voice: voices[3], matched: true });
    expect(pickVoice(voices, 'fr-BE', ['en-US'])).toEqual({ voice: voices[2], matched: true });
    expect(pickVoice(voices, 'en', [])).toEqual({ voice: voices[1], matched: true });
    expect(pickVoice(voices, 'EN_gb', [])).toEqual({ voice: voices[0], matched: true });
  });

  it('falls back to the browser language and says the document language has no voice', () => {
    expect(pickVoice(voices, 'ja', ['fr-FR', 'en'])).toEqual({ voice: voices[2], matched: false });
    expect(pickVoice(voices, null, ['en-GB'])).toEqual({ voice: voices[0], matched: true });
    expect(pickVoice(voices, 'ja', ['ko'])).toEqual({ voice: voices[1], matched: false });
  });

  it('has nothing to pick from no voices', () => {
    expect(pickVoice([], 'en', ['en'])).toEqual({ voice: null, matched: false });
  });
});

// ---------------------------------------------------------------- the queue

type Spoken = { text: string; settings: SpeechSettings; events: UtteranceEvents };

function harness(sentences: string[], complete = true) {
  const spoken: Spoken[] = [];
  const calls: string[] = [];
  const speaker: Speaker = {
    speak: (text, settings, events) => {
      calls.push(`speak:${text}`);
      spoken.push({ text, settings, events });
    },
    cancel: () => calls.push('cancel'),
    pause: () => calls.push('pause'),
    resume: () => calls.push('resume'),
  };
  let now = 0;
  let nextId = 0;
  const pending = new Map<number, { at: number; run: () => void }>();
  const timers: Timers = {
    set: (run, ms) => {
      nextId += 1;
      pending.set(nextId, { at: now + ms, run });
      return nextId;
    },
    clear: (handle) => {
      pending.delete(handle as number);
    },
  };
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...pending.entries()]
        .filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      pending.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = until;
  };
  const source = { list: [...sentences], complete };
  const states: QueueState[] = [];
  const queue = new ReadingQueue(
    speaker,
    timers,
    {
      count: () => source.list.length,
      text: (i) => source.list[i] ?? '',
      complete: () => source.complete,
    },
    { voice: 'v1', rate: 1 },
    (state) => states.push(state),
  );
  const last = () => spoken.at(-1) as Spoken;
  return { queue, spoken, calls, advance, source, states, last, pending };
}

describe('ReadingQueue', () => {
  it('reads sentence after sentence and finishes', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    expect(h.queue.current).toEqual({ status: 'playing', index: 0, problem: null });
    h.last().events.onStart();
    h.last().events.onEnd();
    expect(h.last().text).toBe('Two.');
    expect(h.queue.current.index).toBe(1);
    h.last().events.onEnd();
    expect(h.queue.current.status).toBe('finished');
    h.queue.play();
    expect(h.last().text).toBe('One.');
  });

  it('does nothing with no sentences but finish or wait', () => {
    const done = harness([]);
    done.queue.play();
    expect(done.queue.current.status).toBe('finished');
    const waiting = harness([], false);
    waiting.queue.play();
    expect(waiting.queue.current.status).toBe('waiting');
  });

  it('waits for sentences still being read from the PDF, then carries on', () => {
    const h = harness(['One.'], false);
    h.queue.play();
    h.last().events.onEnd();
    expect(h.queue.current).toMatchObject({ status: 'waiting', index: 1 });
    h.source.list.push('Two.');
    h.queue.more();
    expect(h.last().text).toBe('Two.');
    h.source.complete = true;
    h.last().events.onEnd();
    expect(h.queue.current.status).toBe('finished');
  });

  it('pauses and resumes in the engine when the engine confirms', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    const first = h.last();
    first.events.onStart();
    h.queue.pause();
    first.events.onPause();
    h.advance(CHECK_MS * 3);
    expect(h.calls).toEqual(['speak:One.', 'pause']);
    expect(h.queue.current.status).toBe('paused');
    h.queue.play();
    first.events.onResume();
    h.advance(CHECK_MS * 3);
    expect(h.calls.slice(2)).toEqual(['resume']);
    first.events.onEnd();
    expect(h.last().text).toBe('Two.');
  });

  it('falls back to stopping and restarting the sentence when pause is not confirmed', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.last().events.onStart();
    h.queue.pause();
    h.advance(CHECK_MS);
    expect(h.calls.slice(-2)).toEqual(['pause', 'cancel']);
    // The cancelled utterance's late events change nothing.
    h.spoken[0]?.events.onError('interrupted');
    h.spoken[0]?.events.onEnd();
    expect(h.queue.current).toMatchObject({ status: 'paused', index: 0, problem: null });
    h.queue.play();
    expect(h.calls.at(-1)).toBe('speak:One.');
    expect(h.spoken).toHaveLength(2);
  });

  it('restarts the sentence when resume is not confirmed', () => {
    const h = harness(['One.']);
    h.queue.play();
    h.last().events.onStart();
    h.queue.pause();
    h.last().events.onPause();
    h.queue.play();
    expect(h.calls.at(-1)).toBe('resume');
    h.advance(CHECK_MS);
    expect(h.calls.slice(-2)).toEqual(['cancel', 'speak:One.']);
    expect(h.queue.current.status).toBe('playing');
  });

  it('moves on when an utterance that started never ends, and says so', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.last().events.onStart();
    h.advance(utteranceBudget('One.', 1) - 1);
    expect(h.spoken).toHaveLength(1);
    h.advance(1);
    expect(h.last().text).toBe('Two.');
    expect(h.queue.current).toMatchObject({
      status: 'playing',
      index: 1,
      problem: { kind: 'skipped' },
    });
  });

  it('stops and says why when speech never starts', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.advance(START_MS);
    expect(h.queue.current).toEqual({ status: 'paused', index: 0, problem: { kind: 'silent' } });
    expect(h.calls.at(-1)).toBe('cancel');
  });

  it('gives long sentences and slow rates more time', () => {
    expect(utteranceBudget('Short.', 1)).toBe(START_MS);
    expect(utteranceBudget('x'.repeat(240), 0.5)).toBeGreaterThan(
      utteranceBudget('x'.repeat(240), 2),
    );
  });

  it('reports engine errors in words it can name, and stops', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.last().events.onError('synthesis-failed');
    expect(h.queue.current).toEqual({
      status: 'paused',
      index: 0,
      problem: { kind: 'failed', code: 'synthesis-failed' },
    });
    h.queue.play();
    h.last().events.onError('interrupted');
    expect(h.queue.current.problem).toEqual({ kind: 'interrupted' });
  });

  it('skips forward and back, staying within the document, and keeps reading', () => {
    const h = harness(['One.', 'Two.', 'Three.']);
    h.queue.play();
    h.queue.next();
    expect(h.last().text).toBe('Two.');
    h.queue.next();
    h.queue.next();
    expect(h.queue.current.index).toBe(2);
    h.queue.previous();
    h.queue.previous();
    h.queue.previous();
    expect(h.queue.current.index).toBe(0);
    expect(h.queue.current.status).toBe('playing');
    // Events from the sentences skipped over are ignored.
    h.spoken[1]?.events.onEnd();
    expect(h.queue.current.index).toBe(0);
  });

  it('moves without speaking while stopped or paused', () => {
    const h = harness(['One.', 'Two.', 'Three.']);
    h.queue.jump(2);
    expect(h.spoken).toHaveLength(0);
    expect(h.queue.current).toMatchObject({ status: 'stopped', index: 2 });
    h.queue.play();
    expect(h.last().text).toBe('Three.');
    h.queue.pause();
    h.queue.previous();
    expect(h.queue.current).toMatchObject({ status: 'paused', index: 1 });
    h.queue.play();
    expect(h.last().text).toBe('Two.');
  });

  it('applies a new voice or rate from the next sentence', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.queue.setSettings({ voice: 'v2', rate: 1.5 });
    expect(h.spoken).toHaveLength(1);
    expect(h.last().settings).toEqual({ voice: 'v1', rate: 1 });
    h.last().events.onEnd();
    expect(h.last().settings).toEqual({ voice: 'v2', rate: 1.5 });
  });

  it('stops cleanly when the page is hidden and starts the sentence again after', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.queue.interrupt();
    expect(h.queue.current).toEqual({ status: 'paused', index: 0, problem: { kind: 'hidden' } });
    h.queue.play();
    expect(h.last().text).toBe('One.');
    expect(h.queue.current.problem).toBeNull();
  });

  it('stops, toggles and disposes, leaving no timers behind', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.toggle();
    expect(h.queue.current.status).toBe('playing');
    h.queue.toggle();
    expect(h.queue.current.status).toBe('paused');
    h.queue.stop();
    expect(h.queue.current).toEqual({ status: 'stopped', index: 0, problem: null });
    expect(h.pending.size).toBe(0);
    h.queue.play();
    h.queue.dispose();
    expect(h.pending.size).toBe(0);
    expect(h.calls.at(-1)).toBe('cancel');
  });

  it('cancels only when something is being spoken', () => {
    const h = harness(['One.', 'Two.']);
    h.queue.play();
    h.last().events.onEnd();
    h.last().events.onEnd();
    expect(h.calls).toEqual(['speak:One.', 'speak:Two.']);
    h.queue.stop();
    expect(h.calls).not.toContain('cancel');
  });

  it('stays paused when the engine finishes the sentence instead of pausing', () => {
    const h = harness(['One.', 'Two.', 'Three.']);
    h.queue.play();
    h.last().events.onStart();
    h.queue.pause();
    // Not paused by the engine: the sentence runs to its end inside the check.
    h.last().events.onEnd();
    h.advance(CHECK_MS * 3);
    expect(h.spoken).toHaveLength(1);
    expect(h.queue.current).toMatchObject({ status: 'paused', index: 1 });
    h.queue.play();
    expect(h.last().text).toBe('Two.');
  });

  it('never speaks into an engine left paused, whatever ends the pause', () => {
    // As the Web Speech API defines it: cancel() leaves a paused engine
    // paused, and an utterance spoken then waits for resume().
    const pausedAtLastSpeak = (calls: string[]) => {
      let paused = false;
      let atSpeak = false;
      for (const call of calls) {
        if (call === 'pause') paused = true;
        else if (call === 'resume') paused = false;
        else if (call.startsWith('speak:')) atSpeak = paused;
      }
      return atSpeak;
    };
    const confirmed = (h: ReturnType<typeof harness>) => {
      h.queue.play();
      h.last().events.onStart();
      h.queue.pause();
      h.last().events.onPause();
    };
    const skipped = harness(['One.', 'Two.']);
    confirmed(skipped);
    skipped.queue.next();
    skipped.queue.play();
    expect(skipped.last().text).toBe('Two.');
    expect(pausedAtLastSpeak(skipped.calls)).toBe(false);

    const stopped = harness(['One.', 'Two.']);
    confirmed(stopped);
    stopped.queue.stop();
    stopped.queue.play();
    expect(pausedAtLastSpeak(stopped.calls)).toBe(false);

    const unconfirmed = harness(['One.', 'Two.']);
    unconfirmed.queue.play();
    unconfirmed.last().events.onStart();
    unconfirmed.queue.pause();
    unconfirmed.advance(CHECK_MS);
    unconfirmed.queue.play();
    expect(unconfirmed.last().text).toBe('One.');
    expect(pausedAtLastSpeak(unconfirmed.calls)).toBe(false);

    const finishedInstead = harness(['One.', 'Two.']);
    finishedInstead.queue.play();
    finishedInstead.queue.pause();
    finishedInstead.last().events.onEnd();
    finishedInstead.queue.play();
    expect(finishedInstead.last().text).toBe('Two.');
    expect(pausedAtLastSpeak(finishedInstead.calls)).toBe(false);
  });

  it('pausing while waiting for pages carries on from there, not from the start', () => {
    const h = harness(['One.', 'Two.'], false);
    h.queue.play();
    h.last().events.onEnd();
    h.last().events.onEnd();
    expect(h.queue.current).toMatchObject({ status: 'waiting', index: 2 });
    h.queue.pause();
    h.queue.play();
    expect(h.spoken.map((spoken) => spoken.text)).toEqual(['One.', 'Two.']);
    expect(h.queue.current).toMatchObject({ status: 'waiting', index: 2 });
    h.queue.stop();
    h.queue.play();
    expect(h.spoken).toHaveLength(2);
    h.source.list.push('Three.');
    h.queue.more();
    expect(h.last().text).toBe('Three.');
  });

  it('compares languages without their regions', () => {
    expect(sameLanguage('en-GB', 'EN_us')).toBe(true);
    expect(sameLanguage('fr', 'en')).toBe(false);
    expect(sameLanguage('', '')).toBe(false);
  });

  it('announces every change of state', () => {
    const h = harness(['One.']);
    h.queue.play();
    h.last().events.onEnd();
    expect(h.states.map((state) => state.status)).toEqual(['playing', 'finished']);
  });
});
