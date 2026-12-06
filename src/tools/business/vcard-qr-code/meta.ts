import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vcard-qr-code',
  category: 'business',
  title: 'vCard QR Code Generator',
  description:
    'Build a contact card from name, phone, email and address fields, as a QR code that saves the contact and a .vcf file.',
  intro:
    'Fill in the contact details you want to share and this tool writes them as a vCard, the format every phone contacts app imports, then draws it as a QR code. Scanning the code offers to save the contact in one tap, which makes it a good fit for the back of a business card, a name badge or a stand at a fair.\n\nYou can also download the same card as a .vcf file to attach to an email or import into a contacts app. Fields you leave empty are left out of the card, which keeps the code small and easy to scan.',
  keywords: [
    'contact qr code',
    'business card qr',
    'vcf',
    'save contact',
    'digital business card',
    'mecard',
    'contact file',
    'address book',
  ],
  related: [
    'business/wifi-qr-code',
    'social/qr-code-generator',
    'business/qr-code-scanner',
    'business/barcode-generator',
  ],
  howItWorks: [
    'The fields become a vCard 3.0 card. Commas, semicolons, backslashes and line breaks in your text are escaped, so a note or an address cannot spill into the next field.',
    'Names, notes and addresses can be in any script: the code stores them as UTF-8, which current phones read correctly.',
    'A website typed without a scheme, such as example.com, is saved as https://example.com so that phones can open it.',
    'The .vcf download folds long lines at 75 bytes, as the standard asks, without splitting accented letters or emoji.',
  ],
  faq: [
    {
      q: 'How much can I put in the code?',
      a: 'A QR code holds a few thousand characters at most, and the more it holds the denser and harder to scan it gets. Name, phone, email and website make a code any phone reads from a business card; a long note or full address makes it noticeably finer. The tool says when the content no longer fits.',
    },
    {
      q: 'Will an iPhone or Android phone save the contact?',
      a: 'Yes: the built-in camera on current iPhones and most Android phones recognises a vCard code and offers to add the contact. Scan your printed code once before handing out a batch.',
    },
    {
      q: 'Are my contact details uploaded?',
      a: 'No. The card and the code are made in this page, and the details are not put in the address bar or sent anywhere. Anyone who scans the printed code can read everything in it, so include only what you mean to share.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg', 'image/svg+xml', 'text/vcard'] },
});
