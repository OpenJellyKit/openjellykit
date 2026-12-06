import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-dpi-changer', {
  dpi: 'Resolution',
  dpiHelp: 'Pixels per inch to record. 300 is usual for print, 72 or 96 for screens.',
  dpiUnit: 'DPI',
  action: 'Set DPI',
  reading: 'Reading',
  dropImagesHere: 'Drop JPEG or PNG images here',
  notSupported: 'This tool changes the DPI of JPEG and PNG files only.',
  damagedJpeg: 'This JPEG file is damaged: its header blocks do not add up.',
  damagedPng: 'This PNG file is damaged: its chunks do not add up.',
  noImageData: 'This PNG file has no image data.',
  outOfRange: (min: number, max: number) => `Choose a DPI from ${min} to ${max}.`,
  current: (dpi: string) => `Now ${dpi} DPI`,
  currentAspect: (x: string, y: string) => `Now ${x} × ${y} DPI`,
  currentNone: 'No DPI recorded',
});
