import { describe, expect, it } from 'vitest';
import { convertCase, sentenceCase, splitWords, titleCase } from './logic';

describe('splitWords', () => {
  it('splits on separators, case steps and acronym boundaries', () => {
    expect(splitWords('hello world')).toEqual(['hello', 'world']);
    expect(splitWords('fooBarBaz')).toEqual(['foo', 'Bar', 'Baz']);
    expect(splitWords('parseHTTPResponse')).toEqual(['parse', 'HTTP', 'Response']);
    expect(splitWords('user_id-2  value')).toEqual(['user', 'id', '2', 'value']);
    expect(splitWords('version2Beta')).toEqual(['version2', 'Beta']);
  });

  it('keeps contractions together and handles accents', () => {
    expect(splitWords("don't stop")).toEqual(['dont', 'stop']);
    expect(splitWords('crème brûlée')).toEqual(['crème', 'brûlée']);
    expect(splitWords('  ...  ')).toEqual([]);
  });

  it('keeps combining marks on their letters', () => {
    // Decomposed accents, as macOS file names and many copied texts have them.
    expect(splitWords('re\u{301}sume\u{301} cafe\u{301}')).toEqual([
      're\u{301}sume\u{301}',
      'cafe\u{301}',
    ]);
    // Vowel signs and viramas are marks too.
    expect(splitWords('नमस्ते दुनिया')).toEqual(['नमस्ते', 'दुनिया']);
    expect(splitWords('สวัสดี ครับ')).toEqual(['สวัสดี', 'ครับ']);
  });

  it('finds case steps and acronym boundaries across combining marks', () => {
    expect(splitWords('cafe\u{301}Bar')).toEqual(['cafe\u{301}', 'Bar']);
    expect(splitWords('E\u{301}COLEName')).toEqual(['E\u{301}COLE', 'Name']);
  });

  it('splits an acronym only before its last capital, and only when a word follows', () => {
    expect(splitWords('HTTP')).toEqual(['HTTP']);
    expect(splitWords('ABc')).toEqual(['A', 'Bc']);
    expect(splitWords('getURLAndIDFromXMLDoc')).toEqual([
      'get',
      'URL',
      'And',
      'ID',
      'From',
      'XML',
      'Doc',
    ]);
    expect(splitWords('ÉCOLEName ЯНДЕКСКарты')).toEqual(['ÉCOLE', 'Name', 'ЯНДЕКС', 'Карты']);
  });

  it('does not make a word out of a mark that has no letter', () => {
    // U+FE0F, the emoji variation selector, is a combining mark.
    expect(splitWords('I \u{2764}\u{FE0F} tea')).toEqual(['I', 'tea']);
  });
});

describe('writing styles', () => {
  it('converts to upper and lower case with Unicode rules', () => {
    expect(convertCase('Straße Élan', 'upper')).toBe('STRASSE ÉLAN');
    expect(convertCase('ÀÉÎ Ωmega', 'lower')).toBe('àéî ωmega');
  });

  it('writes sentence case across sentences and lines', () => {
    expect(sentenceCase('HELLO WORLD. THIS IS A TEST! is it? yes')).toBe(
      'Hello world. This is a test! Is it? Yes',
    );
    expect(sentenceCase('first line\nsecond line')).toBe('First line\nSecond line');
    expect(sentenceCase('then i said i would')).toBe('Then I said I would');
  });

  it('capitalises the pronoun "i" only when it is a whole word', () => {
    // Romanian "și" and Turkish "kişi" end in an i that follows a non-ASCII letter.
    expect(sentenceCase('ion și maria. kişi')).toBe('Ion și maria. Kişi');
    expect(sentenceCase('señi i am')).toBe('Señi I am');
    // The same "ș", stored as s plus a combining comma below.
    expect(sentenceCase('ion s\u{326}i maria')).toBe('Ion s\u{326}i maria');
    expect(sentenceCase('row_i is an index, i think')).toBe('Row_i is an index, I think');
    expect(sentenceCase("i'm sure it was i")).toBe("I'm sure it was I");
    expect(sentenceCase('a 𐐨i b 😀i c')).toBe('A 𐐨i b 😀I c');
  });

  it('writes title case with small words lowered except at the edges', () => {
    expect(titleCase('the lord of the rings')).toBe('The Lord of the Rings');
    expect(titleCase('a tale of two cities')).toBe('A Tale of Two Cities');
    expect(titleCase('what are you waiting for')).toBe('What Are You Waiting For');
    expect(titleCase('WAR AND PEACE')).toBe('War and Peace');
  });

  it('capitalises after a colon and keeps punctuation', () => {
    expect(titleCase('design systems: a practical guide')).toBe(
      'Design Systems: A Practical Guide',
    );
    expect(titleCase("it's a kind of magic!")).toBe("It's a Kind of Magic!");
    expect(titleCase('notes:   the end')).toBe('Notes:   The End');
    expect(titleCase('war — a history of the world')).toBe('War — A History of the World');
    // Only a colon or dash directly before the word counts.
    expect(titleCase('ratio 3:1, of the total')).toBe('Ratio 3:1, of the Total');
  });

  it('title-cases words written with combining marks', () => {
    expect(titleCase('re\u{301}sume\u{301} cafe\u{301}')).toBe('Re\u{301}sume\u{301} Cafe\u{301}');
    expect(titleCase('the e\u{301}cole of the nord')).toBe('The E\u{301}cole of the Nord');
  });

  it('stays linear on one very long line', () => {
    const unit = 'the quick brown fox jumps over the lazy dog: a tale ';
    const titled = 'the Quick Brown Fox Jumps Over the Lazy Dog: A Tale ';
    const repeats = 16_000;
    const started = performance.now();
    const result = titleCase(unit.repeat(repeats));
    const elapsed = performance.now() - started;
    expect(result).toBe(`T${titled.repeat(repeats).slice(1)}`);
    // About 830,000 characters. Rescanning the line for every word took over
    // ten seconds here; one pass takes a small fraction of a second.
    expect(elapsed).toBeLessThan(3000);
  });

  it('title-cases each line on its own', () => {
    expect(titleCase('of mice and men\nto the lighthouse')).toBe(
      'Of Mice and Men\nTo the Lighthouse',
    );
  });
});

describe('programming styles', () => {
  const phrase = 'Total order value (USD)';

  it('converts a phrase to every convention', () => {
    expect(convertCase(phrase, 'camel')).toBe('totalOrderValueUsd');
    expect(convertCase(phrase, 'pascal')).toBe('TotalOrderValueUsd');
    expect(convertCase(phrase, 'snake')).toBe('total_order_value_usd');
    expect(convertCase(phrase, 'kebab')).toBe('total-order-value-usd');
    expect(convertCase(phrase, 'constant')).toBe('TOTAL_ORDER_VALUE_USD');
  });

  it('converts between conventions', () => {
    expect(convertCase('backgroundColor', 'kebab')).toBe('background-color');
    expect(convertCase('MAX_RETRY_COUNT', 'camel')).toBe('maxRetryCount');
    expect(convertCase('XMLHttpRequest', 'snake')).toBe('xml_http_request');
  });

  it('treats each line as a separate identifier and keeps blank lines', () => {
    expect(convertCase('first name\n\nlast name', 'snake')).toBe('first_name\n\nlast_name');
  });

  it('keeps accents and vowel signs when the text uses combining marks', () => {
    const decomposed = 're\u{301}sume\u{301} cafe\u{301}';
    expect(convertCase(decomposed, 'snake')).toBe('re\u{301}sume\u{301}_cafe\u{301}');
    expect(convertCase(decomposed, 'pascal')).toBe('Re\u{301}sume\u{301}Cafe\u{301}');
    expect(convertCase(decomposed, 'constant')).toBe('RE\u{301}SUME\u{301}_CAFE\u{301}');
    expect(convertCase('नमस्ते दुनिया', 'snake')).toBe('नमस्ते_दुनिया');
    expect(convertCase('नमस्ते दुनिया', 'camel')).toBe('नमस्तेदुनिया');
    expect(convertCase('สวัสดี ครับ', 'kebab')).toBe('สวัสดี-ครับ');
  });

  it('stays linear on one very long run of capitals', () => {
    // 240,000 capitals with no lowercase letter after them, such as a pasted
    // sequence or key. Backing off through the run from every position took
    // about forty seconds here.
    const run = 'ACGT'.repeat(60_000);
    const started = performance.now();
    const result = convertCase(run, 'snake');
    const elapsed = performance.now() - started;
    expect(result).toBe(run.toLowerCase());
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('dot.case and path/case', () => {
  it('turns phrases and identifiers in any style into dot.case', () => {
    expect(convertCase('user profile settings', 'dot')).toBe('user.profile.settings');
    expect(convertCase('userProfileLabel', 'dot')).toBe('user.profile.label');
    expect(convertCase('user_profile_label', 'dot')).toBe('user.profile.label');
    expect(convertCase('MAX_RETRY_COUNT', 'dot')).toBe('max.retry.count');
    expect(convertCase('background-color', 'dot')).toBe('background.color');
    expect(convertCase('Total order value (USD)', 'dot')).toBe('total.order.value.usd');
  });

  it('turns them into path/case with forward slashes', () => {
    expect(convertCase('Account Billing History', 'path')).toBe('account/billing/history');
    expect(convertCase('accountBillingHistory', 'path')).toBe('account/billing/history');
    expect(convertCase('src Components Button', 'path')).toBe('src/components/button');
    expect(convertCase('Total order value (USD)', 'path')).toBe('total/order/value/usd');
  });

  it('keeps an acronym as one word and starts the next at its last capital', () => {
    expect(convertCase('parseHTTPResponse', 'dot')).toBe('parse.http.response');
    expect(convertCase('apiBaseURL', 'dot')).toBe('api.base.url');
    expect(convertCase('XMLHttpRequest', 'path')).toBe('xml/http/request');
    expect(convertCase('getURLAndIDFromXMLDoc', 'path')).toBe('get/url/and/id/from/xml/doc');
    expect(convertCase('html5Video v2api', 'dot')).toBe('html5.video.v2api');
  });

  it('treats separators already in the text as word breaks and collapses runs of them', () => {
    expect(convertCase('src/UserProfile', 'path')).toBe('src/user/profile');
    expect(convertCase('app.user..profile', 'dot')).toBe('app.user.profile');
    expect(convertCase('C:\\Program Files\\App', 'path')).toBe('c/program/files/app');
    expect(convertCase('a -- b __ c', 'dot')).toBe('a.b.c');
  });

  it('leaves nothing at either end', () => {
    expect(convertCase('  .hidden file.  ', 'dot')).toBe('hidden.file');
    expect(convertCase('/var/log/', 'path')).toBe('var/log');
    expect(convertCase('...', 'dot')).toBe('');
    expect(convertCase('   ', 'path')).toBe('');
  });

  it('removes an apostrophe without splitting the word', () => {
    expect(convertCase('user’s name', 'dot')).toBe('users.name');
    expect(convertCase("don't stop", 'path')).toBe('dont/stop');
  });

  it('converts line by line, keeps blank lines and reads Windows line ends', () => {
    expect(convertCase('first name\n\nlast-name\n', 'dot')).toBe('first.name\n\nlast.name\n');
    expect(convertCase('Home Page\r\nUser Settings', 'path')).toBe('home/page\nuser/settings');
    // A separator at the end of one line never joins it to the next.
    expect(convertCase('one two.\n.three', 'dot')).toBe('one.two\nthree');
  });

  it('keeps accented and non-Latin letters, lowercased by Unicode rules', () => {
    expect(convertCase('Crème Brûlée recipe', 'dot')).toBe('crème.brûlée.recipe');
    expect(convertCase('Ελληνικό ΚΕΙΜΕΝΟ', 'dot')).toBe('ελληνικό.κειμενο');
    expect(convertCase('ÉCOLEName ЯНДЕКСКарты', 'path')).toBe('école/name/яндекс/карты');
    expect(convertCase('re\u{301}sume\u{301} cafe\u{301}', 'dot')).toBe(
      're\u{301}sume\u{301}.cafe\u{301}',
    );
    expect(convertCase('नमस्ते दुनिया', 'path')).toBe('नमस्ते/दुनिया');
    expect(convertCase('I \u{2764}\u{FE0F} tea 🎉', 'dot')).toBe('i.tea');
  });

  it('finds the same words as snake_case and kebab-case do', () => {
    const lines = [
      'parseHTTPResponse',
      'version2Beta',
      'user_id-2  value',
      'E\u{301}COLEName',
      "it's a kind of magic!",
      'ABc',
      '',
    ];
    for (const line of lines) {
      const snake = convertCase(line, 'snake');
      expect(convertCase(line, 'dot'), line).toBe(snake.replaceAll('_', '.'));
      expect(convertCase(line, 'path'), line).toBe(snake.replaceAll('_', '/'));
    }
  });

  it('handles a large list quickly', () => {
    const input = 'someLongVariableName\n'.repeat(200_000);
    const started = performance.now();
    const dotted = convertCase(input, 'dot');
    const elapsed = performance.now() - started;
    expect(dotted.startsWith('some.long.variable.name\n')).toBe(true);
    expect(dotted).toHaveLength('some.long.variable.name\n'.length * 200_000);
    expect(elapsed).toBeLessThan(3000);
  });

  it('stays linear on one very long run of capitals', () => {
    const run = 'ACGT'.repeat(60_000);
    const started = performance.now();
    expect(convertCase(run, 'path')).toBe(run.toLowerCase());
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('edge cases', () => {
  it('returns empty output for empty input in every style', () => {
    for (const style of [
      'sentence',
      'lower',
      'upper',
      'title',
      'camel',
      'pascal',
      'snake',
      'kebab',
      'constant',
      'dot',
      'path',
    ] as const) {
      expect(convertCase('', style)).toBe('');
    }
  });
});
