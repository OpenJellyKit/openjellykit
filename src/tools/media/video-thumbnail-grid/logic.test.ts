import { describe, expect, it } from 'vitest';
import { lastFrameTime } from '@/engines/video-frames';
import { defaultValues } from '@/lib/fields';
import { planSheet } from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const hd = { duration: 60, width: 1920, height: 1080 };
const file = { name: 'holiday.mp4', size: 52_428_800 };
const roomy = 100_000_000;

describe('planSheet', () => {
  it('takes frames from the middle of equal parts, with whole-second labels', () => {
    const plan = planSheet({ ...defaults, count: 4 }, hd, file, roomy);
    expect(plan.times).toEqual([7.5, 22.5, 37.5, 52.5]);
    expect(plan.labels).toEqual(['0:08', '0:23', '0:38', '0:53']);
  });

  it('uses tenths or hundredths when pictures are close together', () => {
    expect(
      planSheet({ ...defaults, count: 10 }, { ...hd, duration: 5 }, file, roomy).labels[0],
    ).toBe('0:00.3');
    expect(
      planSheet({ ...defaults, count: 10 }, { ...hd, duration: 1 }, file, roomy).labels[0],
    ).toBe('0:00.05');
  });

  it('never asks for a time past the last frame', () => {
    const plan = planSheet({ ...defaults, count: 1 }, { ...hd, duration: 0.02 }, file, roomy);
    expect(plan.times[0]).toBeLessThanOrEqual(lastFrameTime(0.02));
  });

  it('lays out the default sheet: 16 pictures, 4 columns of 320 px, header and labels', () => {
    const plan = planSheet(defaults, hd, file, roomy);
    expect(plan.layout.columns).toBe(4);
    expect(plan.layout.rows).toBe(4);
    expect(plan.layout.cells).toHaveLength(16);
    expect(plan.layout.cells[0]?.width).toBe(320);
    expect(plan.layout.cells[0]?.height).toBe(180);
    expect(plan.layout.width).toBe(20 * 2 + 4 * 320 + 3 * 10);
    expect(plan.header).toEqual({
      title: 'holiday.mp4',
      details: 'Length 1:00  ·  1,920 × 1,080  ·  50 MB',
    });
    expect(plan.metrics.labelHeight).toBe(36);
    expect(plan.type).toBe('image/jpeg');
    expect(plan.fileName).toBe('holiday-contact-sheet.jpg');
  });

  it('leaves out labels and header when asked, and saves PNG', () => {
    const plan = planSheet(
      { ...defaults, labels: false, header: false, format: 'png', theme: 'dark' },
      hd,
      file,
      roomy,
    );
    expect(plan.labels).toEqual([]);
    expect(plan.header).toBeNull();
    expect(plan.layout.header).toBeNull();
    expect(plan.metrics.labelHeight).toBe(0);
    expect(plan.colors.background).toBe('#121212');
    expect(plan.fileName).toBe('holiday-contact-sheet.png');
  });

  it('keeps portrait videos in their shape', () => {
    const plan = planSheet(defaults, { duration: 30, width: 1080, height: 1920 }, file, roomy);
    expect(plan.layout.cells[0]?.height).toBe(569);
  });

  it('keeps columns to the number of pictures', () => {
    const plan = planSheet({ ...defaults, count: 2, columns: 10 }, hd, file, roomy);
    expect(plan.layout.columns).toBe(2);
  });

  it('refuses a sheet the browser cannot draw, in words', () => {
    expect(() =>
      planSheet({ ...defaults, count: 100, columns: 10, size: '640' }, hd, file, 4096 * 4096),
    ).toThrow(/pixel picture is more than this browser can draw/);
    expect(() =>
      planSheet({ ...defaults, count: 100, columns: 10, size: '640' }, hd, file, roomy),
    ).not.toThrow();
  });

  it('handles a file name with no extension or in another script', () => {
    expect(planSheet(defaults, hd, { name: 'clip', size: 1 }, roomy).fileName).toBe(
      'clip-contact-sheet.jpg',
    );
    expect(planSheet(defaults, hd, { name: '旅行 🎥.webm', size: 1 }, roomy).fileName).toBe(
      '旅行 🎥-contact-sheet.jpg',
    );
  });
});
