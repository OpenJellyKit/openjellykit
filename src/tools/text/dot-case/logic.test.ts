import { describe, expect, it } from 'vitest';
import { convertDelimited } from './logic';

const dot = { separator: 'dot', letters: 'lower' } as const;

describe('convertDelimited', () => {
  it('turns phrases and identifiers into dot.case', () => {
    expect(convertDelimited('user profile settings', dot)).toBe('user.profile.settings');
    expect(convertDelimited('parseHTTPResponse', dot)).toBe('parse.http.response');
    expect(convertDelimited('MAX_RETRY_COUNT', dot)).toBe('max.retry.count');
    expect(convertDelimited('background-color', dot)).toBe('background.color');
  });

  it('uses each separator', () => {
    expect(convertDelimited('src Components Button', { ...dot, separator: 'slash' })).toBe(
      'src/components/button',
    );
    expect(convertDelimited('Program Files App', { ...dot, separator: 'backslash' })).toBe(
      'program\\files\\app',
    );
  });

  it('applies each letter case', () => {
    expect(convertDelimited('apiBaseURL', { ...dot, letters: 'keep' })).toBe('api.Base.URL');
    expect(convertDelimited('apiBaseURL', { ...dot, letters: 'upper' })).toBe('API.BASE.URL');
  });

  it('converts line by line and keeps blank lines', () => {
    expect(convertDelimited('first name\n\nlast-name\n', dot)).toBe('first.name\n\nlast.name\n');
  });

  it('keeps accented and non-Latin letters', () => {
    expect(convertDelimited('Crème Brûlée recipe', dot)).toBe('crème.brûlée.recipe');
    expect(convertDelimited('Ελληνικό ΚΕΙΜΕΝΟ', dot)).toBe('ελληνικό.κειμενο');
  });

  it('gives empty output for empty or whitespace-only input', () => {
    expect(convertDelimited('', dot)).toBe('');
    expect(convertDelimited('   ', dot)).toBe('');
  });

  it('handles a large list quickly', () => {
    const input = 'someLongVariableName\n'.repeat(200_000);
    const out = convertDelimited(input, dot);
    expect(out.startsWith('some.long.variable.name\n')).toBe(true);
  });
});
