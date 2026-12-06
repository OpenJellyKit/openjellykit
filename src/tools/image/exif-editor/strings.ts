import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/exif-editor', {
  // Fields.
  dateTaken: 'Date taken',
  dateHint: 'Year-month-day and 24-hour time, for example 2024-06-01 14:30:00.',
  datePlaceholder: 'YYYY-MM-DD HH:MM:SS',
  make: 'Camera make',
  model: 'Camera model',
  artist: 'Artist',
  copyright: 'Copyright',
  description: 'Description',
  location: 'Location',
  latitude: 'Latitude',
  longitude: 'Longitude',
  latitudeHint: 'Degrees, −90 to 90. South is negative.',
  longitudeHint: 'Degrees, −180 to 180. West is negative.',
  keepOrientation: 'Keep the orientation',
  keepOrientationHelp:
    'Keeps the one field that tells viewers to turn the photo, so it still shows the right way up.',

  // States of a field.
  notInPhoto: 'Not in this photo',
  willRemove: (field: string) => `${field} will be removed`,
  changed: 'Changed',
  remove: (field: string) => `Remove ${field.toLowerCase()}`,
  keep: (field: string) => `Keep ${field.toLowerCase()}`,
  removeAll: 'Remove all EXIF',
  removeAllHint:
    'Takes out the whole EXIF block: camera, settings, dates, location and the small preview copy.',

  // Layout.
  dropTitle: 'Drop a JPEG photo here',
  dropHint: 'One JPEG at a time. Only its EXIF block is rewritten; the picture is not touched.',
  loadSample: 'Load a sample photo',
  clear: 'Close this photo',
  photo: 'Photo',
  previewAlt: (name: string) => `Preview of ${name}`,
  fieldsTitle: 'EXIF fields',
  reset: 'Undo all changes',
  apply: 'Save changes',
  applyRemoveAll: 'Remove EXIF',
  emptyTitle: 'No photo yet',
  emptyText: 'Choose a JPEG to see and change what its EXIF block says.',
  working: 'Writing the EXIF block',
  download: (name: string) => `Download ${name}`,
  sampleName: 'sample-photo.jpg',
  sampleMake: 'Example Optics',
  sampleModel: 'EX-100',
  sampleArtist: 'Alex Rivera',
  sampleCopyright: '© 2024 Alex Rivera',
  sampleDescription: 'Harbour at dawn',
  sampleDate: '2024-06-01 06:12:45',
  sampleLatitude: '43.2965',
  sampleLongitude: '5.3698',

  // About the file.
  fileName: 'File',
  fileSize: 'Size',
  exifSize: 'EXIF block',
  none: 'None',
  orientation: 'Orientation',
  orientationValue: (value: number) =>
    value === 1
      ? '1 (upright)'
      : `${value} (${
          {
            2: 'mirrored',
            3: 'turned 180°',
            4: 'mirrored and turned 180°',
            5: 'mirrored and turned 90° left',
            6: 'turned 90° right',
            7: 'mirrored and turned 90° right',
            8: 'turned 90° left',
          }[value] ?? 'not a standard value'
        }); left as it is`,
  thumbnail: 'Preview copy inside EXIF',
  yes: 'Yes',
  no: 'No',
  bytes: (count: number) => formatBytes(count),

  // Notices.
  noExif: 'This photo has no EXIF block. Fields you fill in are written into a new one.',
  damaged:
    'This photo’s EXIF block is damaged and cannot be read. Saving replaces it with a block that holds only the fields below; removing EXIF takes it out.',
  truncated:
    'This file seems to end before its picture does, so the photo may be incomplete. Its EXIF can still be edited.',
  unknownTags: (count: number) =>
    `${pluralize(count, 'field')} in this photo’s EXIF ${count === 1 ? 'is' : 'are'} not in the EXIF standard list this tool knows, and will not be carried over when you save changes.`,
  xmpLocation:
    'This photo also records a location in its XMP block, which this tool does not change. A saved copy still holds that location, whatever you do to the EXIF location here.',
  unchanged: 'Nothing is changed yet. Edit or remove a field first.',
  saved: (set: number, removed: number) =>
    set === 0 && removed === 0
      ? 'Saved with no field changed.'
      : `Saved: ${[set > 0 ? `${pluralize(set, 'field')} written` : '', removed > 0 ? `${pluralize(removed, 'field')} removed` : ''].filter(Boolean).join(', ')}. The picture data is unchanged.`,
  removedAll: 'EXIF removed. The picture data is unchanged.',
  removedAllKeptOrientation: 'EXIF removed except the orientation. The picture data is unchanged.',
  thumbnailDropped:
    'The preview copy inside the EXIF block was damaged and has been left out. Viewers make a new one when they need it.',
  exifSizeChange: (before: number, after: number) =>
    `EXIF block: ${formatBytes(before)} before, ${after === 0 ? 'none' : formatBytes(after)} after.`,

  // Errors.
  notJpeg: 'This file is not a JPEG. This tool edits EXIF in JPEG files only.',
  cutShort: 'This JPEG is cut short before its picture data begins, so it cannot be edited.',
  damagedJpeg: 'This JPEG’s structure is damaged, so it cannot be edited safely.',
  badDate: (text: string) =>
    `“${text}” is not a date and time this tool can read. Write it as 2024-06-01 14:30:00.`,
  badLatitude: (text: string) =>
    `“${text}” is not a latitude. Write degrees from −90 to 90, for example 48.8584 or −33.8568.`,
  badLongitude: (text: string) =>
    `“${text}” is not a longitude. Write degrees from −180 to 180, for example 2.2945 or 151.2153.`,
  locationNeedsBoth: 'A location needs both a latitude and a longitude.',
  tooLong: (field: string, max: number) =>
    `${field} is longer than ${formatNumber(max)} bytes, which is more than this tool writes into one field.`,
  blockTooLarge:
    'With these changes the EXIF block would be larger than the 64 KB a JPEG allows. Shorten the text you added.',
  cannotRewrite:
    'This photo’s EXIF holds a field this tool cannot write back. Remove all EXIF instead, or leave the photo as it is.',
});
