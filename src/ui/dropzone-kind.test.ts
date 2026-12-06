import { describe, expect, it } from 'vitest';
import { acceptList } from '@/lib/file-kinds';
import { pickerNoun } from './dropzone-kind';

describe('pickerNoun', () => {
  it('names one family of file by what the input accepts', () => {
    expect(pickerNoun(acceptList(['application/pdf']))).toBe('pdf');
    expect(pickerNoun(acceptList(['image/*']))).toBe('image');
    expect(pickerNoun(acceptList(['image:raster']))).toBe('image');
    expect(pickerNoun(acceptList(['image/jpeg', 'image/png']))).toBe('image');
    expect(pickerNoun(acceptList(['audio/*']))).toBe('audio');
    expect(pickerNoun(acceptList(['video/*']))).toBe('video');
  });

  it('says files for anything, a mix, or extensions alone', () => {
    expect(pickerNoun([])).toBe('file');
    expect(pickerNoun(acceptList(['*']))).toBe('file');
    expect(pickerNoun(acceptList(['video/*', 'audio/*']))).toBe('file');
    expect(pickerNoun(acceptList(['application/pdf', 'image/*']))).toBe('file');
    expect(pickerNoun(['.pdf', '.PDF'])).toBe('file');
    expect(pickerNoun(['APPLICATION/PDF', '.pdf'])).toBe('pdf');
  });
});
