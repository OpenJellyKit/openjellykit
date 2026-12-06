import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'email-signature-generator',
  category: 'business',
  title: 'Email Signature Generator',
  description:
    'Build an HTML email signature with your name, role, contact links, photo and social links, then copy it into Gmail, Outlook or Apple Mail.',
  intro:
    'Fill in the details you want under every message and watch the signature take shape. It is written as a simple table with inline styles, the form mail clients display most reliably, with tap-to-call phone numbers, a mailto link, your website and social profiles as small badges or plain text links.\n\nPress Copy signature and paste it into your mail app’s signature settings, or take the HTML code for a client that asks for it. A photo or logo is linked from the public https address where you host it: mail clients fetch images from there, and nothing is uploaded from here.',
  keywords: [
    'html signature',
    'gmail signature',
    'outlook signature',
    'apple mail signature',
    'signature template',
    'professional signature',
    'email footer',
    'contact card',
  ],
  related: [
    'business/business-card-maker',
    'business/vcard-qr-code',
    'social/qr-code-generator',
    'business/invoice-generator',
  ],
  howItWorks: [
    'Your details become a table with inline styles and web-safe fonts, with no style sheet and no classes, because Gmail and Outlook strip both.',
    'Phone numbers become tel: links and the email address a mailto: link. Website and profile addresses must be web addresses; anything else, such as a script link, is left out with a warning.',
    'Everything you type is escaped, so a name with < or & in it shows as written and cannot turn into code.',
    'Copy signature puts formatted HTML and a plain-text version on the clipboard together, so the mail app pastes whichever it understands.',
  ],
  faq: [
    {
      q: 'Why does my photo show as a grey box in the preview?',
      a: 'This page loads nothing from other sites, so it shows where the image will sit instead. The copied signature points to your https address, and your mail app loads the picture from there. Use a small square image, around twice the size you set, so it stays sharp on high-resolution screens.',
    },
    {
      q: 'Can I upload a photo instead of linking one?',
      a: 'No. Images embedded in a signature are often stripped or shown as attachments, so mail clients expect a link to an image hosted on the web: your website, a company asset store or a profile picture address.',
    },
    {
      q: 'How do I add it to Gmail or Outlook?',
      a: 'Press Copy signature, open the signature settings in Gmail, Outlook or Apple Mail, click into the signature box and paste. If your mail app only accepts code, copy the HTML instead.',
    },
    {
      q: 'Is anything I type stored or sent?',
      a: 'No. The signature is built in this page and nothing is saved, not even in the address bar, so a reload starts again from the example.',
    },
  ],
  produces: { kinds: ['text/html', 'text/plain'] },
});
