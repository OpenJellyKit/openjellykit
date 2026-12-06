import { describe, expect, it } from 'vitest';
import { noticeFor, transliterate } from './logic';
import type { Options } from './options';

const t = (text: string, cyrillic: Options['cyrillic'] = 'ru') =>
  transliterate(text, { cyrillic }).output;

describe('Russian (passport, ICAO 9303)', () => {
  it('matches passport spellings', () => {
    expect(t('Щукина Юлия Сергеевна')).toBe('Shchukina Iuliia Sergeevna');
    expect(t('Алёна Подъячева')).toBe('Alena Podieiacheva');
    expect(t('Москва, Хабаровск, Царёв, Ильич')).toBe('Moskva, Khabarovsk, Tsarev, Ilich');
    expect(t('Санкт-Петербург')).toBe('Sankt-Peterburg');
  });

  it('keeps the case of the source word', () => {
    expect(t('ЩУКИНА ЮЛИЯ')).toBe('SHCHUKINA IULIIA');
    expect(t('Я и Ж')).toBe('Ia i Zh');
    expect(t('ЖЖ')).toBe('ZHZH');
  });
});

describe('Ukrainian (national, 2010)', () => {
  it('matches the examples in the resolution', () => {
    expect(t('Згорани, Розгон', 'uk')).toBe('Zghorany, Rozghon');
    expect(t('Київ, Запоріжжя, Харків', 'uk')).toBe('Kyiv, Zaporizhzhia, Kharkiv');
    expect(t('Юрій, Олексій, Феодосія', 'uk')).toBe('Yurii, Oleksii, Feodosiia');
    expect(t('Їжакевич, Яготин, Йосипівка, Єнакієве', 'uk')).toBe(
      'Yizhakevych, Yahotyn, Yosypivka, Yenakiieve',
    );
    expect(t('Ґалаґан, Щербухи', 'uk')).toBe('Galagan, Shcherbukhy');
  });

  it('drops the apostrophe and the soft sign inside words', () => {
    expect(t("Знам'янка, п’ять, Короп’є", 'uk')).toBe('Znamianka, piat, Koropie');
    expect(t('Тернопіль', 'uk')).toBe('Ternopil');
  });

  it('keeps an apostrophe that is not inside a Cyrillic word', () => {
    expect(t("'Київ' і rock'n'roll", 'uk')).toBe("'Kyiv' i rock'n'roll");
  });
});

describe('Bulgarian (official, 2009)', () => {
  it('matches the law’s spellings', () => {
    expect(t('София, България, Пловдив', 'bg')).toBe('Sofia, Bulgaria, Plovdiv');
    expect(t('Българско, БЪЛГАРИЯ', 'bg')).toBe('Balgarsko, BULGARIA');
    expect(t('Щастие, Търново, Юлия', 'bg')).toBe('Shtastie, Tarnovo, Yulia');
    expect(t('Ястребино, Хасково, Цар', 'bg')).toBe('Yastrebino, Haskovo, Tsar');
  });

  it('writes я as ya unless it ends a word after и', () => {
    expect(t('Илиян', 'bg')).toBe('Iliyan');
  });
});

describe('Serbian (Latin alphabet)', () => {
  it('converts letter for letter', () => {
    expect(t('Београд, Ђорђе, Љубљана, Њива', 'sr')).toBe('Beograd, Đorđe, Ljubljana, Njiva');
    expect(t('Џеп, ћевапи, чаша, жаба, шума, Јован', 'sr')).toBe(
      'Džep, ćevapi, čaša, žaba, šuma, Jovan',
    );
    expect(t('ЉУБАВ, ЏЕП', 'sr')).toBe('LJUBAV, DŽEP');
  });

  it('writes letters Serbian does not use with ISO 9 and counts them', () => {
    expect(transliterate('Сыр', { cyrillic: 'sr' })).toEqual({
      output: 'Syr',
      letters: 3,
      fallback: 1,
      untouched: 0,
    });
  });
});

describe('ISO 9', () => {
  it('gives one Latin letter for each Cyrillic letter', () => {
    expect(t('Щукина Юлия', 'iso9')).toBe('Ŝukina Ûliâ');
    expect(t('объём, Ёлка', 'iso9')).toBe('obʺëm, Ëlka');
    expect(t('Київ, Ґанок, Љубав, Џеп', 'iso9')).toBe('Kiïv, G\u0300anok, L\u0302ubav, D\u0302ep');
    expect(t('эхо, ћ, ќ, ѓ, ѕ, ј, ў', 'iso9')).toBe('èho, ć, ḱ, ǵ, ẑ, ǰ, ŭ');
  });

  it('never needs a fallback', () => {
    expect(transliterate('Щёлково Київ Ђорђе Ўзбек', { cyrillic: 'iso9' }).fallback).toBe(0);
  });

  it('counts the letters no scheme here covers, rather than passing them over in silence', () => {
    expect(transliterate('Қазақ әні', { cyrillic: 'iso9' })).toEqual({
      output: 'Қazaқ әnì',
      letters: 5,
      fallback: 0,
      untouched: 3,
    });
    expect(transliterate('ϝ ϐ', { cyrillic: 'ru' }).untouched).toBe(2);
  });
});

describe('noticeFor', () => {
  const notice = (text: string, cyrillic: Options['cyrillic'] = 'ru') =>
    noticeFor(transliterate(text, { cyrillic }));

  it('reports both ISO 9 letters and letters left as written when a text has both', () => {
    const result = transliterate('Київ Қазақ', { cyrillic: 'ru' });
    expect(result.fallback).toBeGreaterThan(0);
    expect(result.untouched).toBeGreaterThan(0);
    expect(noticeFor(result)).toEqual({ kind: 'untouchedAndFallback', tone: 'warn' });
  });

  it('picks the other notices as before', () => {
    expect(notice('Қазақ', 'iso9')).toEqual({ kind: 'untouched', tone: 'warn' });
    expect(notice('ϝ')).toEqual({ kind: 'untouched', tone: 'warn' });
    expect(notice('Hello')).toEqual({ kind: 'nothing', tone: 'neutral' });
    expect(notice('')).toEqual({ kind: 'nothing', tone: 'neutral' });
    expect(notice('Київ')).toEqual({ kind: 'fallback', tone: 'warn' });
    expect(notice('Москва')).toEqual({ kind: 'converted', tone: 'info' });
  });
});

describe('Greek (ELOT 743)', () => {
  it('matches passport spellings', () => {
    expect(t('Αθήνα, Θεσσαλονίκη, Πειραιάς')).toBe('Athina, Thessaloniki, Peiraias');
    expect(t('Ευαγγελία Καραγκούνη')).toBe('Evangelia Karagkouni');
    expect(t('Ψυχή, Ξάνθη, Χανιά')).toBe('Psychi, Xanthi, Chania');
  });

  it('writes αυ and ευ as av/ev or af/ef by what follows', () => {
    expect(t('αυτοκίνητο, ευχαριστώ, αύριο, Ευρώπη')).toBe('aftokinito, efcharisto, avrio, Evropi');
    expect(t('ταυ')).toBe('taf');
  });

  it('treats a diaeresis as two separate vowels', () => {
    expect(t('Ταϋγετος, προϊόν')).toBe('Taygetos, proion');
  });

  it('writes μπ as b at the edges of a word and mp inside', () => {
    expect(t('Μπάμπης, Μπακογιάννη, λάμπα')).toBe('Bampis, Bakogianni, lampa');
  });

  it('handles γγ, γξ, γχ and ου', () => {
    expect(t('Άγγελος, σφίγξ, μελαγχολία, Κουκουλάκης')).toBe(
      'Angelos, sfinx, melancholia, Koukoulakis',
    );
  });

  it('keeps capitals in words written in capitals', () => {
    expect(t('ΘΕΣΣΑΛΟΝΙΚΗ, ΕΥΑΓΓΕΛΙΑ')).toBe('THESSALONIKI, EVANGELIA');
    expect(t('Ουρανός, ΟΥΡΑΝΟΣ')).toBe('Ouranos, OURANOS');
  });

  it('turns the Greek question mark into ?', () => {
    expect(t('Τι κάνεις\u037e')).toBe('Ti kaneis?');
  });

  it('is transliterated whatever Cyrillic scheme is chosen', () => {
    expect(t('Αθήνα', 'sr')).toBe('Athina');
  });
});

describe('everything else', () => {
  it('leaves Latin, digits, emoji and other scripts alone', () => {
    const text = 'Hello, 123! 😀 日本語 עברית';
    expect(transliterate(text, { cyrillic: 'ru' })).toEqual({
      output: text,
      letters: 0,
      fallback: 0,
      untouched: 0,
    });
  });

  it('accepts letters typed with separate accent marks', () => {
    expect(t('и\u0306 е\u0308', 'ru')).toBe('i e');
    expect(t('α\u0301λφα', 'ru')).toBe('alfa');
  });

  it('handles empty input and mixed lines', () => {
    expect(t('')).toBe('');
    expect(t('Привет, world!\nΓεια σου')).toBe('Privet, world!\nGeia sou');
  });

  it('is fast on large input', () => {
    const big = 'Съешь же ещё этих мягких французских булок. '.repeat(20_000);
    const started = performance.now();
    const result = transliterate(big, { cyrillic: 'ru' });
    expect(result.output.startsWith('Sieesh zhe eshche etikh miagkikh frantsuzskikh bulok. ')).toBe(
      true,
    );
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
