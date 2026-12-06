import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/audio-tag-editor', {
  dropTitle: 'Drop an MP3 file here',
  dropHint: 'MP3 only. The file stays on your device.',
  changeFile: 'Open another MP3',
  trySample: 'Try a sample MP3',
  sampleName: 'sample-silence.mp3',
  sampleTitle: 'Morning Static',
  sampleArtist: 'The Quiet Hours',
  sampleAlbum: 'Rooms Without Echo',
  sampleYear: '2024',
  sampleTrack: '3/9',
  sampleGenre: 'Ambient',
  sampleComment: 'Ten seconds of silence, generated in your browser.',
  reading: 'Reading the tags',
  saving: 'Writing the new file',
  emptyTitle: 'No MP3 yet',
  emptyText:
    'Open an MP3 to see its title, artist, album, cover art and the rest, change them, and save a new copy.',

  tagsPane: 'Tags',
  coverPane: 'Cover art',
  filePane: 'File',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  albumArtist: 'Album artist',
  year: 'Year',
  yearHint: 'Four digits, such as 1999',
  track: 'Track',
  trackHint: 'A number, or number/total such as 3/12',
  disc: 'Disc',
  discHint: 'A number, or number/total such as 1/2',
  genre: 'Genre',
  composer: 'Composer',
  comment: 'Comment',

  noCover: 'No cover art',
  coverAlt: (name: string) => `Cover art for ${name}`,
  coverFacts: (kind: string, bytes: number) => `${kind}, ${formatBytes(bytes)}`,
  chooseCover: 'Drop a JPEG or PNG for the cover',
  chooseCoverHint: 'Replaces the current cover. Up to 10 MB.',
  removeCover: 'Remove cover',
  undoCover: 'Restore the original cover',

  save: 'Save MP3',
  revert: 'Undo my changes',
  saved: (name: string, bytes: number) =>
    `Saved ${name} (${formatBytes(bytes)}). The audio was copied byte for byte; only the tags changed.`,

  streamFacts: (version: string, bitrate: number, sampleRate: number, channels: string) =>
    `Audio: MPEG-${version} Layer III, ${bitrate} kbps, ${sampleRate / 1000} kHz, ${channels}`,
  streamFactsVbr: (version: string, sampleRate: number, channels: string) =>
    `Audio: MPEG-${version} Layer III, variable bit rate, ${sampleRate / 1000} kHz, ${channels}`,
  stereo: 'stereo',
  jointStereo: 'joint stereo',
  dualChannel: 'dual channel',
  mono: 'mono',
  sourceTag: (version: string) => `Tag in the file: ID3v${version}`,
  noTag: 'Tag in the file: none',
  writesAs: 'Saved as an ID3v2.3 tag, which every current player reads.',
  v1Removed:
    'The file also has an old ID3v1 tag at its end. It will be removed; its values were used above where the newer tag had none.',
  extraTags: (count: number) =>
    count === 1
      ? 'The file has a second ID3 tag after the first, left there by another program. It is kept as it is; a few players may show its older values instead of yours.'
      : `The file has ${count} more ID3 tags after the first, left there by other programs. They are kept as they are; a few players may show their older values instead of yours.`,
  apeKept:
    'The file also has an APE tag near its end (often written by volume-levelling programs). It is kept as it is and not edited here; a few players read it before the ID3 tag and may still show its values.',
  lyrics3Hidden:
    'The file also has a Lyrics3 block near its end. It stays in the file, but programs find it just before the old ID3v1 tag, which is removed, so they may no longer read it.',
  lyrics3Kept:
    'The file also has a Lyrics3 block near its end. It is kept as it is and not edited here.',
  keptIntro: 'Kept as they are (this form does not show them):',
  lostIntro: 'Will not be kept in the new file:',
  changedIntro: 'Kept, but not exactly as they were:',
  renamedIntro:
    'Kept under their ID3v2.4 names, which ID3v2.3 does not have, so a player that reads only ID3v2.3 may not show them:',
  convertedFrom: (ids: string[]) =>
    `from ${ids.length > 1 ? `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}` : (ids[0] ?? '')}`,
  frameLine: (name: string, id: string) => `${name} (${id})`,
  frameLineDetail: (name: string, id: string, detail: string) => `${name} (${id}, ${detail})`,
  lostLine: (what: string, reason: string) => `${what}: ${reason}`,

  reasonCompressed: 'stored compressed or encrypted, which this tool cannot convert',
  reasonDiscard: 'marked by the program that wrote it to be dropped when the tag changes',
  reasonOldVersion: 'from an ID3v2.2 tag, which this tool cannot convert',
  reasonEncoding: 'its text uses an encoding that ID3v2.3 does not have',
  reasonPositional: 'it only has meaning inside the original tag',
  reasonFullDate: (date: string) => `the full date was ${date}; only the year is kept`,
  reasonDamaged: (bytes: number) => `${formatBytes(bytes)} at the end of the tag could not be read`,
  reasonTooMany: 'the tag holds more frames than this tool reads',
  reasonOffsetInTag:
    'its byte position pointed inside the old tag, so only its start and end times are kept',
  reasonOffsetUnchecked:
    'it is stored compressed or encrypted, so its byte positions cannot be moved with the audio and may point to the wrong place',
  reasonOffsetPastEnd:
    'its byte position pointed past the end of the audio, so it now points to the end of the audio',
  unreadableRest: 'Rest of the tag',
  inChapter: (element: string) => `in chapter “${element}”`,
  inContents: (element: string) => `in table of contents “${element}”`,

  nameLyrics: 'Lyrics',
  nameSyncedLyrics: 'Synchronised lyrics',
  nameRating: 'Rating',
  namePlayCount: 'Play count',
  nameChapter: 'Chapter',
  nameChapterList: 'Table of contents',
  namePrivate: 'Private data',
  nameCustomText: 'Custom text',
  nameCustomLink: 'Custom link',
  nameLink: 'Link',
  nameFileId: 'Unique file identifier',
  nameObject: 'Embedded object',
  namePicture: 'Picture',
  nameBpm: 'Beats per minute',
  nameKey: 'Musical key',
  nameCopyright: 'Copyright',
  namePublisher: 'Publisher',
  nameEncodedBy: 'Encoded by',
  nameEncoder: 'Encoder settings',
  nameLength: 'Length',
  nameIsrc: 'ISRC',
  nameGrouping: 'Grouping',
  nameSubtitle: 'Subtitle',
  nameLyricist: 'Lyricist',
  nameConductor: 'Conductor',
  nameRemixer: 'Remixer',
  nameLanguage: 'Language',
  nameMedia: 'Media type',
  nameSortAlbum: 'Album sort order',
  nameSortArtist: 'Artist sort order',
  nameSortTitle: 'Title sort order',
  nameSortAlbumArtist: 'Album artist sort order',
  nameCompilation: 'Compilation',
  nameVolume: 'Volume adjustment',
  nameCdId: 'CD identifier',
  nameDate: 'Date',
  nameTime: 'Time',
  nameOriginalYear: 'Original year',
  nameReleaseDate: 'Release date',
  nameRecordingDate: 'Recording date',
  nameComment: 'Comment',
  nameMood: 'Mood',
  nameEncodingTime: 'Encoding time',
  nameTaggingTime: 'Tagging time',
  nameProductionNotice: 'Production notice',
  nameSetSubtitle: 'Set subtitle',
  nameEqualisation: 'Equalisation',
  nameCredits: 'Credits',
  nameSeek: 'Seek point',
  nameSignature: 'Signature',
  nameOther: 'Other frame',

  notMp3Named: (format: string) =>
    `This is ${format}, not an MP3. This tool edits the tags of MP3 files only.`,
  notMp3: 'This file does not look like an MP3. This tool edits the tags of MP3 files only.',
  formatFlac: 'a FLAC file',
  formatWav: 'a WAV file',
  formatOgg: 'an Ogg file (Vorbis, Opus or FLAC)',
  formatMp4: 'an MPEG-4 file (M4A, AAC or MP4)',
  formatAiff: 'an AIFF file',
  formatMatroska: 'a WebM or Matroska file',
  formatWma: 'a WMA or ASF file',
  formatAac: 'raw AAC audio',
  formatMp2: 'MPEG audio Layer I or II (MP1 or MP2)',
  formatMidi: 'a MIDI file',
  formatAmr: 'an AMR recording',
  emptyFile: 'This file is empty.',
  tagTruncated: (claimed: number, size: number) =>
    `The tag at the start of this file says it is ${formatBytes(claimed)}, but the whole file is ${formatBytes(size)}. The file is damaged or cut short, so it was not changed.`,
  tagDamaged:
    'The tag at the start of this file is damaged: its size is not written the way ID3 requires.',
  tagVersion: (version: number) =>
    `This file has an ID3v2.${version} tag, a version this tool does not know. It was not changed.`,
  tagTooLarge: 'The new tag would be larger than the 256 MB an ID3 tag can hold.',

  coverNotImage: 'That file is not a JPEG or PNG image. Choose a JPEG or PNG for the cover.',
  coverTooLarge: (bytes: number) =>
    `That image is ${formatBytes(bytes)}. Covers can be up to 10 MB; a smaller image is kinder to players and phones too.`,
  coverEmpty: 'That image file is empty.',

  badYear: (value: string) =>
    `“${value}” is not a year. Use four digits, such as 1999, or leave it empty.`,
  badTrack: (value: string) =>
    `“${value}” is not a track number. Use a number such as 3, or 3/12, or leave it empty.`,
  badDisc: (value: string) =>
    `“${value}” is not a disc number. Use a number such as 1, or 1/2, or leave it empty.`,
});
