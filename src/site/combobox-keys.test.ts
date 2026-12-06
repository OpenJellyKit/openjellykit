import { describe, expect, it } from 'vitest';
import { isComposing } from './combobox-keys';

describe('isComposing', () => {
  it('is true while an input method is composing, however the browser says so', () => {
    expect(isComposing({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isComposing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isComposing({ isComposing: true, keyCode: 229 })).toBe(true);
  });

  it('is false for ordinary keys', () => {
    expect(isComposing({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(isComposing({ isComposing: false, keyCode: 40 })).toBe(false);
    expect(isComposing({ isComposing: false, keyCode: 0 })).toBe(false);
  });
});
