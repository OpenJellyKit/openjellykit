// EXIF: write tags into a JPEG, read them back, remove them.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  make: 'Example',
  orientation: 6,
  gps: [
    [51, 1],
    [30, 1],
    [0, 1],
  ],
  removed: true,
};

// A JPEG skeleton piexif accepts: start of image, a start-of-scan header, end
// of image (it throws on a file with no scan). It works on "binary strings",
// one character per byte.
const JPEG = '\xff\xd8\xff\xda\x00\x02\xff\xd9';

export default async function check() {
  const { default: piexif } = await import('piexifjs');
  const exif = piexif.dump({
    '0th': { [piexif.ImageIFD.Make]: 'Example', [piexif.ImageIFD.Orientation]: 6 },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: 'N',
      [piexif.GPSIFD.GPSLatitude]: [
        [51, 1],
        [30, 1],
        [0, 1],
      ],
    },
  });
  const tagged = piexif.insert(exif, JPEG);
  const read = piexif.load(tagged);
  const stripped = piexif.remove(tagged);
  return {
    make: read['0th']?.[piexif.ImageIFD.Make],
    orientation: read['0th']?.[piexif.ImageIFD.Orientation],
    gps: read.GPS?.[piexif.GPSIFD.GPSLatitude],
    removed: stripped === JPEG,
  };
}
