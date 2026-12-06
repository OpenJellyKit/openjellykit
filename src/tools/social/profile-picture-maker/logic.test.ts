import { describe, expect, it } from 'vitest';
import { avatarGeometry, fileName, placePhoto, sideFor } from './logic';

const centred = { zoom: 100, focusX: 50, focusY: 50 };

describe('avatarGeometry', () => {
  it('makes a full circle with no ring', () => {
    expect(avatarGeometry(800, 0, 'circle')).toEqual({
      outer: { x: 0, y: 0, side: 800, radius: 400 },
      inner: { x: 0, y: 0, side: 800, radius: 400 },
      ring: 0,
    });
  });

  it('insets the photo by the ring width on every side', () => {
    const { inner, ring } = avatarGeometry(800, 5, 'circle');
    expect(ring).toBe(40);
    expect(inner).toEqual({ x: 40, y: 40, side: 720, radius: 360 });
  });

  it('keeps rounded corners concentric so the ring has an even width', () => {
    const { outer, inner } = avatarGeometry(1000, 4, 'rounded');
    expect(outer.radius).toBe(200);
    expect(inner.radius).toBe(160);
    expect(outer.radius - inner.radius).toBe(inner.x);
  });

  it('uses square corners for the square shape', () => {
    const { outer, inner } = avatarGeometry(400, 10, 'square');
    expect(outer.radius).toBe(0);
    expect(inner).toEqual({ x: 40, y: 40, side: 320, radius: 0 });
  });

  it('caps the ring at the slider maximum and ignores nonsense', () => {
    expect(avatarGeometry(100, 99, 'circle').ring).toBe(15);
    expect(avatarGeometry(100, -5, 'circle').ring).toBe(0);
    expect(avatarGeometry(100, Number.NaN, 'circle').ring).toBe(0);
  });
});

describe('placePhoto', () => {
  it('covers the box with a landscape photo, centred', () => {
    const box = { x: 0, y: 0, side: 800, radius: 400 };
    expect(placePhoto({ width: 1600, height: 800 }, box, centred)).toEqual({
      x: -400,
      y: 0,
      width: 1600,
      height: 800,
    });
  });

  it('covers the box with a portrait photo and respects the focus', () => {
    const box = { x: 40, y: 40, side: 720, radius: 360 };
    const top = placePhoto({ width: 300, height: 600 }, box, { ...centred, focusY: 0 });
    expect(top).toEqual({ x: 40, y: 40, width: 720, height: 1440 });
    const bottom = placePhoto({ width: 300, height: 600 }, box, { ...centred, focusY: 100 });
    expect(bottom.y + bottom.height).toBe(760);
  });

  it('zooms around the focus point and can zoom out below cover', () => {
    const box = { x: 0, y: 0, side: 100, radius: 50 };
    expect(placePhoto({ width: 100, height: 100 }, box, { ...centred, zoom: 200 })).toEqual({
      x: -50,
      y: -50,
      width: 200,
      height: 200,
    });
    expect(placePhoto({ width: 100, height: 100 }, box, { ...centred, zoom: 50 })).toEqual({
      x: 25,
      y: 25,
      width: 50,
      height: 50,
    });
  });

  it('handles a one-pixel photo and an extreme panorama', () => {
    const box = { x: 0, y: 0, side: 512, radius: 0 };
    expect(placePhoto({ width: 1, height: 1 }, box, centred).width).toBe(512);
    const pano = placePhoto({ width: 20_000, height: 100 }, box, { ...centred, focusX: 0 });
    expect(pano).toMatchObject({ x: 0, y: 0, height: 512, width: 102_400 });
  });
});

describe('sideFor and fileName', () => {
  it('reads the size option and keeps it within canvas limits', () => {
    expect(sideFor('800')).toBe(800);
    expect(sideFor('1080')).toBe(1080);
    expect(sideFor('999999')).toBe(2048);
    expect(sideFor('nonsense')).toBe(800);
  });

  it('names the file after the shape and size', () => {
    expect(fileName('circle', 400)).toBe('profile-picture-circle-400');
  });
});
