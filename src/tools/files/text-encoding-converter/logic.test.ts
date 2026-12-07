import { describe, expect, it } from 'vitest';
import {
  analyzeMojibake,
  analyzeTextStats,
  buildOutputFilename,
  buildSampleFile,
  decodeBytes,
  detectBom,
  detectEncoding,
  encodeText,
  formatHexPreview,
  MOJIBAKE_SAMPLES,
} from './logic';

describe('files/text-encoding-converter logic', () => {
  it('detects all five Unicode BOM signatures accurately', () => {
    expect(detectBom(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toEqual({
      kind: 'utf-8',
      length: 3,
      hex: 'EF BB BF',
    });
    expect(detectBom(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toEqual({
      kind: 'utf-16le',
      length: 2,
      hex: 'FF FE',
    });
    expect(detectBom(new Uint8Array([0xfe, 0xff, 0x00, 0x41]))).toEqual({
      kind: 'utf-16be',
      length: 2,
      hex: 'FE FF',
    });
    expect(detectBom(new Uint8Array([0xff, 0xfe, 0x00, 0x00, 0x41, 0x00, 0x00, 0x00]))).toEqual({
      kind: 'utf-32le',
      length: 4,
      hex: 'FF FE 00 00',
    });
    expect(detectBom(new Uint8Array([0x00, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x00, 0x41]))).toEqual({
      kind: 'utf-32be',
      length: 4,
      hex: '00 00 FE FF',
    });
    expect(detectBom(new Uint8Array([0x48, 0x69]))).toEqual({
      kind: 'none',
      length: 0,
      hex: '',
    });
  });

  it('detects and decodes Windows-1252 sample with smart quotes and Euro sign', () => {
    const sample = buildSampleFile('win1252');
    const det = detectEncoding(sample.bytes);
    expect(det.encoding).toBe('windows-1252');
    expect(det.bom.kind).toBe('none');

    const dec = decodeBytes(sample.bytes, det.encoding);
    expect(dec.hadInvalidBytes).toBe(false);
    expect(dec.text).toContain('€14.50');
    expect(dec.text).toContain('Café Montmartre');
    expect(dec.text).toContain('“Espresso Blend”');
  });

  it('detects and round-trips UTF-16LE with BOM and UTF-32BE with BOM', () => {
    const sample = buildSampleFile('utf16');
    const det = detectEncoding(sample.bytes);
    expect(det.encoding).toBe('utf-16le');
    expect(det.bom.kind).toBe('utf-16le');
    const dec = decodeBytes(sample.bytes, det.encoding);
    expect(dec.text).toContain('日本語');

    const utf32 = encodeText('Hello € 🚀', 'utf-32be-bom');
    expect(utf32.bomLength).toBe(4);
    expect(detectBom(utf32.bytes).kind).toBe('utf-32be');
    expect(decodeBytes(utf32.bytes, 'utf-32be').text).toBe('Hello € 🚀');
  });

  it('detects Shift_JIS sample bytes accurately', () => {
    const sample = buildSampleFile('shiftjis');
    const det = detectEncoding(sample.bytes);
    expect(det.encoding).toBe('shift_jis');
    const dec = decodeBytes(sample.bytes, 'shift_jis');
    expect(dec.hadInvalidBytes).toBe(false);
    expect(dec.text).toContain('日本語テキスト');
    expect(dec.text).toContain('東京タワー');
  });

  it('distinguishes pure ASCII from multibyte UTF-8', () => {
    const ascii = new TextEncoder().encode('plain ascii 123\n');
    const detAscii = detectEncoding(ascii);
    expect(detAscii.encoding).toBe('utf-8');
    expect(detAscii.isPureAscii).toBe(true);

    const utf8 = new TextEncoder().encode('Café naïve — €5');
    const detUtf8 = detectEncoding(utf8);
    expect(detUtf8.encoding).toBe('utf-8');
    expect(detUtf8.isPureAscii).toBe(false);
  });

  it('applies unmappable character fallbacks when targeting legacy encodings', () => {
    const source = 'Café 🚀';
    const rep = encodeText(source, 'ascii', 'replace');
    expect(rep.unmappableCount).toBe(2);
    expect(new TextDecoder().decode(rep.bytes)).toBe('Caf? ?');

    const ent = encodeText('é', 'ascii', 'entity');
    expect(new TextDecoder().decode(ent.bytes)).toBe('&#xE9;');

    const esc = encodeText('é', 'ascii', 'escape');
    expect(new TextDecoder().decode(esc.bytes)).toBe('\\u00E9');

    const strip = encodeText('Café', 'ascii', 'strip');
    expect(new TextDecoder().decode(strip.bytes)).toBe('Caf');
  });

  it('repairs single-pass CP1252, double-encoded UTF-8, and Cyrillic mojibake', () => {
    const cp1252 = analyzeMojibake(MOJIBAKE_SAMPLES.cp1252);
    expect(cp1252.length).toBeGreaterThan(0);
    expect(cp1252[0]?.repaired).toBe(
      'Café Montmartre — “Fresh espresso” for €4.50 (Zürich & São Paulo)',
    );

    const dbl = analyzeMojibake(MOJIBAKE_SAMPLES.doubleUtf8);
    expect(dbl.length).toBeGreaterThan(0);
    expect(dbl[0]?.repaired).toBe('Resumé for François - naïve & façade (Zürich & São Paulo)');

    const cyr = analyzeMojibake(MOJIBAKE_SAMPLES.cyrillic);
    expect(cyr.length).toBeGreaterThan(0);
    expect(cyr[0]?.repaired).toBe('Привет, мир! Тест кодировки Windows-1251.');
  });

  it('returns no mojibake candidates for already-clean ASCII or clean UTF-8', () => {
    expect(analyzeMojibake('Hello world 123')).toEqual([]);
    expect(analyzeMojibake('Café Montmartre — €4.50')).toEqual([]);
  });

  it('formats hex previews, line stats, and output filenames cleanly', () => {
    expect(formatHexPreview(new Uint8Array([0xef, 0xbb, 0xbf, 0x0a]))).toEqual([
      'EF',
      'BB',
      'BF',
      '0A',
    ]);
    expect(analyzeTextStats('a\r\nb\r\nc')).toEqual({ lines: 3, chars: 7, eol: 'crlf' });
    expect(analyzeTextStats('a\nb\rc')).toEqual({ lines: 3, chars: 5, eol: 'mixed' });
    expect(buildOutputFilename('report.csv', 'utf-8-bom')).toBe('report-utf8bom.csv');
  });

  it('detects >64 KB UTF-8 buffers when a 3-byte or 4-byte character crosses byte 65535', () => {
    const encoder = new TextEncoder();

    // 3-byte UTF-8 char (€ = E2 82 AC) starting at offset 65535 (spans 65535..65537)
    const threeByteStart = encoder.encode(`${'a'.repeat(65535)}€ trailing text`);
    expect(threeByteStart.length).toBeGreaterThan(65536);
    const det3a = detectEncoding(threeByteStart);
    expect(det3a.encoding).toBe('utf-8');
    expect(det3a.isPureAscii).toBe(false);

    // 3-byte UTF-8 char starting at offset 65534 (spans 65534..65536)
    const threeByteMid = encoder.encode(`${'a'.repeat(65534)}€ trailing text`);
    const det3b = detectEncoding(threeByteMid);
    expect(det3b.encoding).toBe('utf-8');
    expect(det3b.isPureAscii).toBe(false);

    // 4-byte UTF-8 char (🚀 = F0 9F 9A 80) starting at offset 65535 (spans 65535..65538)
    const fourByteStart = encoder.encode(`${'a'.repeat(65535)}🚀 trailing text`);
    expect(fourByteStart.length).toBeGreaterThan(65536);
    const det4 = detectEncoding(fourByteStart);
    expect(det4.encoding).toBe('utf-8');
    expect(det4.isPureAscii).toBe(false);
  });

  it('round-trips large UTF-32 and single-byte strings with astral code points cleanly', () => {
    const sample = `${'Hello Café € 🚀\n'.repeat(1000)}`;
    const utf32le = encodeText(sample, 'utf-32le-bom');
    expect(utf32le.bomLength).toBe(4);
    const decoded32 = decodeBytes(utf32le.bytes, 'utf-32le');
    expect(decoded32.hadInvalidBytes).toBe(false);
    expect(decoded32.text).toBe(sample);

    const cp1252 = encodeText('Café € 🚀', 'windows-1252', 'escape');
    expect(cp1252.unmappableCount).toBe(1);
    expect(decodeBytes(cp1252.bytes, 'windows-1252').text).toBe('Café € \\u{1F680}');
  });
});
