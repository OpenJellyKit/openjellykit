import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'exif-editor',
  category: 'image',
  title: 'EXIF Editor for JPEG Photos',
  description:
    'Change the date taken, camera, artist, copyright, caption and GPS location in a JPEG photo’s EXIF, without re-saving the picture.',
  intro:
    'Fix a camera clock that was set wrong, add your name and copyright before sharing, write a caption, or correct where a photo was taken. Open a JPEG, change or remove the fields you want, and save a copy.\n\nOnly the EXIF block is rewritten. Every byte of the picture itself is copied unchanged, so there is no second round of JPEG compression and no loss of quality. You can also take the whole EXIF block out, keeping only the orientation so the photo still shows the right way up.',
  keywords: [
    'change photo date',
    'edit exif data',
    'exif date changer',
    'add copyright to photo',
    'change gps location photo',
    'geotag photo',
    'remove gps from photo',
    'jpeg metadata editor',
    'photo caption',
  ],
  related: [
    'image/image-metadata-viewer',
    'image/strip-image-metadata',
    'security/exif-viewer',
    'security/exif-remover',
  ],
  howItWorks: [
    'Finds the EXIF block in the JPEG and reads the date taken, camera make and model, artist, copyright, description and GPS position.',
    'Writes the fields you change back into the block: text as UTF-8, the date as EXIF writes it, and the location as degrees, minutes and seconds with N, S, E or W.',
    'Swaps the old EXIF block for the new one and copies every other byte of the file as it was, so the picture is not re-encoded.',
    'Leaves the orientation field as it is, so the photo turns the same way in every viewer. Nothing leaves your device.',
  ],
  faq: [
    {
      q: 'Does saving lower the quality of my photo?',
      a: 'No. The picture data is copied byte for byte. Only the EXIF block, which holds the photo’s details, is replaced.',
    },
    {
      q: 'How do I write the date and the location?',
      a: 'The date as 2024-06-01 14:30:00, in the camera’s local time. The location as decimal degrees: latitude from −90 to 90 with south negative, longitude from −180 to 180 with west negative.',
    },
    {
      q: 'What happens to the other fields in the EXIF block?',
      a: 'Exposure, lens and the other standard fields are kept as they are. The camera’s maker note is copied byte for byte, but it moves within the block, and some cameras’ maker notes point to fixed places in it, so software that decodes them may not read every detail afterwards. A field outside the EXIF standard is not carried over, and the tool says how many there are before you save.',
    },
    {
      q: 'Does Remove all EXIF remove everything about the photo?',
      a: 'It removes the EXIF block, which is where the camera, dates and location are kept. XMP, IPTC and colour profile blocks, which some editing programs add, are left untouched. XMP can repeat the location: when it does, the tool says so as soon as you open the photo.',
    },
    {
      q: 'Can it edit PNG, HEIC or RAW files?',
      a: 'No, JPEG only. Other formats store their details differently, and this tool does not convert the photo to change them.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. The file is read and rewritten by this page in your browser, and the new copy is made there too.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg'],
    maxFiles: 1,
    action: 'Edit photo details',
    intent: 'edit',
    relevance: 30,
    boostWhen: ['hasExif'],
  },
  produces: { kinds: ['image/jpeg'] },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
