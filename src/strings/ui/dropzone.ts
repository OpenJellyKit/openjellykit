import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of the file entry point in src/ui/Dropzone.tsx. */
export const s = defineStrings('ui/dropzone', {
  addMoreFiles: 'Add more files',
  addDifferentFile: 'Add a different file',
  dropFilesHere: 'Drop files here',
  dropFileHere: 'Drop a file here',
  chooseFilesHint: 'or choose them. Paste works too.',
  chooseFileHint: 'or choose one. Paste works too.',
  // On a phone or tablet there is nothing to drag from: the picker is the way in.
  choosePdfs: 'Choose PDFs',
  choosePdf: 'Choose a PDF',
  chooseImages: 'Choose images',
  chooseImage: 'Choose an image',
  chooseAudioFiles: 'Choose audio files',
  chooseAudioFile: 'Choose an audio file',
  chooseVideos: 'Choose videos',
  chooseVideo: 'Choose a video',
  chooseFiles: 'Choose files',
  chooseFile: 'Choose a file',
  fromPhotosCameraOrFiles: 'From your photos, your camera or your files',
  fromFiles: 'From your files',
  upToFiles: (count: number) => `Up to ${formatNumber(count, 0)} files`,
  // A refused file: what it is, why it was left out, and where it can go instead.
  notAddedOne: (name: string) => `${name} was not added`,
  notAddedMany: (count: number) => `${pluralize(count, 'file')} were not added`,
  cannotTakeKind: (tool: string, name: string, kind: string) =>
    `${tool} cannot take ${name} (${kind}).`,
  cannotTake: (tool: string, name: string) => `${tool} cannot take ${name}.`,
  andMore: (count: number) => `And ${pluralize(count, 'more file')}.`,
  thisTool: 'This tool',
  useTool: (action: string, title: string) => `${action} with ${title}`,
  findAnotherTool: 'Find a tool for it',
  dismiss: 'Dismiss',
});
