import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_DETAILED,
  PROMO_PHRASES,
  RISKY_PHRASES,
  MAX_SUBJECTS,
  PHONE_SUBJECT_CHARS,
  analyzeSubject,
  findPhrases,
  inspect,
  subjectLines,
  truncate,
} from './logic';
import { s } from './strings';

const check = (subject: string, label: string) =>
  analyzeSubject(subject).checks.filter((c) => c.label === label);

describe('analyzeSubject: counting', () => {
  it('counts characters as people see them', () => {
    expect(analyzeSubject('Hello').characters).toBe(5);
    expect(analyzeSubject('Café crème').characters).toBe(10);
    expect(analyzeSubject('Café').characters).toBe(4);
    expect(analyzeSubject('👨‍👩‍👧 family').characters).toBe(8);
    expect(analyzeSubject('日本語のメール').characters).toBe(7);
  });

  it('counts words and emoji', () => {
    const r = analyzeSubject('Your list is here 📚🎄 don’t miss it');
    expect(r.words).toBe(7);
    expect(r.emoji).toBe(2);
    expect(analyzeSubject('👍🏽').emoji).toBe(1);
  });

  it('counts flags, keycaps and emoji-style symbols, but not ® or ™ written as text', () => {
    expect(analyzeSubject('Shipping to 🇬🇧 🇫🇷 and 🇺🇸').emoji).toBe(3);
    expect(analyzeSubject('Top 3️⃣ picks').emoji).toBe(1);
    expect(analyzeSubject('We ❤️ you ☀️').emoji).toBe(2);
    expect(analyzeSubject('Acme® Cloud™ © 2026').emoji).toBe(0);
    expect(analyzeSubject('Acme®').checks.find((c) => c.label === s.emojiLabel)?.text).toBe(
      s.emojiNone,
    );
  });
});

describe('analyzeSubject: length bands', () => {
  it('flags empty, short, good, phone-cut and long', () => {
    expect(check('', s.lengthLabel)[0]?.tone).toBe('danger');
    expect(check('Hi', s.lengthLabel)[0]?.tone).toBe('warn');
    expect(check('Your weekly digest is ready', s.lengthLabel)[0]?.tone).toBe('ok');
    expect(check('x'.repeat(PHONE_SUBJECT_CHARS), s.lengthLabel)[0]?.tone).toBe('ok');
    expect(check('x'.repeat(PHONE_SUBJECT_CHARS + 1), s.lengthLabel)[0]?.tone).toBe('info');
    expect(check('x'.repeat(71), s.lengthLabel)[0]?.tone).toBe('warn');
    expect(check('x'.repeat(71), s.lengthLabel)[0]?.text).toBe(s.lengthLong(71));
  });
});

describe('analyzeSubject: capitals and punctuation', () => {
  it('finds words in capitals, ignoring short acronyms', () => {
    expect(check('LAST CHANCE for the sale', s.capsLabel)[0]?.text).toBe(
      s.capsSome('LAST, CHANCE'),
    );
    expect(check('New FAQ for EU users', s.capsLabel)[0]?.tone).toBe('warn');
    expect(check('Meet the UK team', s.capsLabel)[0]?.tone).toBe('ok');
    expect(check('BIG NEWS TODAY', s.capsLabel)[0]?.tone).toBe('danger');
    expect(check('ПОСЛЕДНИЙ ШАНС', s.capsLabel)[0]?.tone).toBe('danger');
    expect(check('日本語のメール', s.capsLabel)[0]?.tone).toBe('ok');
  });

  it('flags runs and repeats of exclamation marks', () => {
    expect(check('Sale!!!', s.punctuationLabel)[0]?.text).toBe(s.punctuationRun('!!!'));
    expect(check('Really?!', s.punctuationLabel)[0]?.text).toBe(s.punctuationRun('?!'));
    expect(check('Yes! Now! Go!', s.punctuationLabel)[0]?.text).toBe(s.punctuationMany(3));
    expect(check('Done!', s.punctuationLabel)[0]?.tone).toBe('ok');
  });

  it('grades emoji', () => {
    expect(check('Plain', s.emojiLabel)[0]?.tone).toBe('neutral');
    expect(check('Party 🎉', s.emojiLabel)[0]?.tone).toBe('info');
    expect(check('🎉🎉🎉🎉 party', s.emojiLabel)[0]?.tone).toBe('warn');
  });
});

describe('findPhrases', () => {
  it('matches whole words only', () => {
    expect(findPhrases('Free shipping', PROMO_PHRASES)).toEqual(['Free']);
    expect(findPhrases('Freedom of speech', PROMO_PHRASES)).toEqual([]);
    expect(findPhrases('A carefree weekend', PROMO_PHRASES)).toEqual([]);
    expect(findPhrases('Salesforce update', PROMO_PHRASES)).toEqual([]);
  });

  it('matches phrases with symbols and apostrophes of either kind', () => {
    expect(findPhrases('Get 50% off today', PROMO_PHRASES)).toEqual(['% off']);
    expect(findPhrases("Don't miss this", PROMO_PHRASES)).toEqual(["Don't miss"]);
    expect(findPhrases('You’ve won a trip', RISKY_PHRASES)).toEqual(['You’ve won']);
    expect(findPhrases('100% organic', PROMO_PHRASES)).toEqual(['100%']);
    expect(findPhrases('2100% growth', PROMO_PHRASES)).toEqual([]);
  });

  it('reports a later whole-word match after an earlier partial one', () => {
    expect(findPhrases('Freebies and free tea', PROMO_PHRASES)).toEqual(['free']);
  });

  it('copes with text whose lower case has another length', () => {
    expect(findPhrases('İstanbul free tour', PROMO_PHRASES)).toEqual(['free']);
  });

  it('is fast on long hostile input', () => {
    const start = performance.now();
    findPhrases('fre'.repeat(50_000), [...PROMO_PHRASES, ...RISKY_PHRASES]);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('analyzeSubject: other checks', () => {
  it('separates promotional and risky phrases', () => {
    const r = analyzeSubject('Congratulations, claim your prize – free');
    const phrases = r.checks.filter((c) => c.label === s.phrasesLabel);
    expect(phrases.map((c) => c.tone)).toEqual(['warn', 'info']);
    expect(r.flagged).toEqual(['Congratulations', 'claim your prize', 'prize', 'free']);
  });

  it('flags a fake reply prefix, currency runs, merge tags and spacing', () => {
    expect(check('RE: your invoice', s.replyLabel)[0]?.text).toBe(s.replyFake('RE:'));
    expect(check('Fwd: notes', s.replyLabel)).toHaveLength(1);
    expect(check('Regarding notes', s.replyLabel)).toHaveLength(0);
    expect(check('Win $$$ now', s.currencyLabel)).toHaveLength(1);
    expect(check('Only $5', s.currencyLabel)).toHaveLength(0);
    expect(check('Hi {{first_name}}', s.mergeLabel)[0]?.text).toBe(s.mergeFound('{{first_name}}'));
    expect(check('Hi *|FNAME|*', s.mergeLabel)).toHaveLength(1);
    expect(check(' padded', s.spacingLabel)).toHaveLength(1);
    expect(check('two  spaces', s.spacingLabel)).toHaveLength(1);
  });

  it('counts only warnings and dangers as issues', () => {
    expect(analyzeSubject('Your weekly digest is ready').issues).toBe(0);
    expect(analyzeSubject('LAST CHANCE!!! act now').issues).toBe(2);
  });
});

describe('truncate', () => {
  it('cuts at characters as people see them and adds an ellipsis', () => {
    expect(truncate('abcdef', 3)).toEqual({ text: 'abc…', cut: true });
    expect(truncate('abc', 3)).toEqual({ text: 'abc', cut: false });
    expect(truncate('👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧', 2)).toEqual({ text: '👨‍👩‍👧👨‍👩‍👧…', cut: true });
    expect(truncate('ab  cd', 3).text).toBe('ab…');
  });
});

describe('inspect', () => {
  it('refuses input with no subject', () => {
    expect(() => inspect('', { preheader: '' })).toThrow(ToolError);
    expect(() => inspect(' \n\t\n', { preheader: '' })).toThrow(s.noSubject);
  });

  it('reports one subject in full, with the preview line', () => {
    const r = inspect('Your weekly digest is ready', { preheader: 'Five stories worth your time' });
    expect(r.summary).toEqual({ tone: 'ok', text: s.summaryClean });
    const preview = r.sections.find((x) => x.kind === 'rows' && x.title === s.previewTitle);
    expect(preview?.kind === 'rows' && preview.rows[2]?.value).toBe(
      'Your weekly digest is ready – Five stories worth your time',
    );
  });

  it('says what an empty preview shows', () => {
    const r = inspect('Hello there friends', { preheader: '   ' });
    const preview = r.sections.find((x) => x.kind === 'rows' && x.title === s.previewTitle);
    expect(preview?.kind === 'rows' && preview.rows[1]?.value).toBe(s.noPreheader);
  });

  it('compares several subjects and caps the detail', () => {
    const text = Array.from({ length: MAX_SUBJECTS + 5 }, (_, i) => `Subject number ${i}`).join(
      '\n',
    );
    const r = inspect(text, { preheader: '' });
    expect(r.summary?.text).toBe(s.summaryMany(MAX_SUBJECTS));
    expect(r.sections[0]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: s.moreLines(MAX_SUBJECTS, MAX_SUBJECTS + 5),
    });
    const table = r.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_SUBJECTS);
    expect(r.sections.filter((x) => x.kind === 'stats')).toHaveLength(MAX_DETAILED);
  });

  it('splits lines and skips blank ones', () => {
    expect(subjectLines('a\r\n\r\nb\n  \nc')).toEqual(['a', 'b', 'c']);
  });
});
