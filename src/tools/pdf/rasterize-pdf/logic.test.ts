import { describe, expect, it } from 'vitest';
import { outputName, planFor } from './logic';

describe('planFor', () => {
  it('turns the chosen resolution and quality into a JPEG plan', () => {
    expect(planFor({ dpi: '150', quality: 80 })).toEqual({
      dpi: 150,
      encoding: { kind: 'jpeg', quality: 80 },
    });
    expect(planFor({ dpi: '300', quality: 100 }).dpi).toBe(300);
    expect(planFor({ dpi: '100', quality: 30 }).encoding).toEqual({ kind: 'jpeg', quality: 30 });
  });

  it('rounds and clamps the quality', () => {
    expect(planFor({ dpi: '200', quality: 79.6 }).encoding).toEqual({ kind: 'jpeg', quality: 80 });
    expect(planFor({ dpi: '200', quality: 0 }).encoding).toEqual({ kind: 'jpeg', quality: 1 });
    expect(planFor({ dpi: '200', quality: 400 }).encoding).toEqual({ kind: 'jpeg', quality: 100 });
  });

  it('refuses a resolution the engine cannot draw at', () => {
    expect(() => planFor({ dpi: '9000' as '300', quality: 80 })).toThrow(
      'Choose a resolution between 36 and 600 DPI.',
    );
  });
});

describe('outputName', () => {
  it('marks the file as flattened', () => {
    expect(outputName('Contract.pdf')).toBe('Contract-flattened.pdf');
    expect(outputName('scan.PDF')).toBe('scan-flattened.pdf');
    expect(outputName('Résumé 🗂.pdf')).toBe('Résumé 🗂-flattened.pdf');
    expect(outputName('.pdf')).toBe('document-flattened.pdf');
  });
});
