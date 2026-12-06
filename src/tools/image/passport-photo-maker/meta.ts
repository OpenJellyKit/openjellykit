import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'passport-photo-maker',
  category: 'image',
  title: 'Passport Photo Maker with Print Sheet',
  description:
    'Crop a portrait to passport and visa photo sizes with head-size guides, then save it at 300 DPI or as a printable sheet of copies.',
  intro:
    'Take a photo against a plain, light wall, open it here and choose the document: United States (2 × 2 in), United Kingdom, Schengen and EU, Canada, Australia, China visa, Japan, or a custom size. Zoom, move and straighten the picture until the chin sits on the guide line and the top of the head falls inside the shaded band that marks the allowed head height.\n\nSave a single photo at 300 pixels per inch for an online application, or switch to a print sheet that repeats it as many times as fit on 4 × 6 in, 5 × 7 in, A4 or Letter paper, with cut lines. The sheet also downloads as a PDF at exact physical size, so it prints correctly at 100 %. Rules change, so check the current requirements before printing; this tool does not judge lighting, expression or background.',
  keywords: [
    'passport photo',
    'visa photo',
    'id photo',
    '2x2 photo',
    '35x45 mm',
    'photo for passport',
    'print passport photos',
    'passport size photo',
    'biometric photo',
    'photo crop guide',
  ],
  related: [
    'image/image-dpi-changer',
    'image/batch-crop-to-ratio',
    'image/image-resizer',
    'image/remove-solid-background',
    'image/contact-sheet',
  ],
  howItWorks: [
    'Your photo is decoded in the browser and drawn onto a canvas of the chosen document size at 300 pixels per inch: 600 × 600 pixels for 2 × 2 in, 413 × 531 for 35 × 45 mm.',
    'At 100 % zoom the photo just covers the frame. Zoom, the two position sliders and Straighten move it until the guides match: the chin on the solid line, the top of the head in the shaded band.',
    'The print sheet places as many copies as fit inside a 4 mm margin with 2 mm gaps, turning the paper if that fits more. The PDF uses exact sizes in points, with the photo embedded once.',
  ],
  faq: [
    {
      q: 'Are the sizes official?',
      a: 'They are the sizes and head heights commonly published for each document, but rules change and differ between passports, visas and ID cards. Check the current requirements of the office that will receive the photo. Choose Custom size to enter any width, height and head height in millimetres.',
    },
    {
      q: 'How do I print the sheet at the right size?',
      a: 'Download the PDF and print it at 100 % or "actual size", with any "fit to page" option turned off. Then measure one photo with a ruler before cutting. The JPEG and PNG sheets are 300 pixels per inch and also print correctly when the printing software is told that size.',
    },
    {
      q: 'Does it remove or change the background?',
      a: 'No. Take the photo against a plain white or light grey wall. The fill colour only appears where the photo does not reach the edge, for example after zooming out or straightening.',
    },
    {
      q: 'Why do the guides appear in my download?',
      a: 'The download saves exactly what the preview shows. Turn off "Show head guides" once the photo is lined up, then download. The print sheet and its PDF never include guides.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. The photo is read, cropped and saved entirely in your browser, and nothing is kept after you close the page. Files up to 50 MB are accepted.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make a passport photo',
    intent: 'create',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'application/pdf'] },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
