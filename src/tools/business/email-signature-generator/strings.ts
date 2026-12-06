import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/email-signature-generator', {
  groupDetails: 'Details',
  name: 'Full name',
  jobTitle: 'Job title',
  company: 'Company',
  phone: 'Phone',
  mobile: 'Mobile',
  email: 'Email',
  website: 'Website',
  address: 'Address',
  photoUrl: 'Photo or logo address (https)',
  photoUrlHelp:
    'Mail clients load the image from where you host it, so it must be a public https link. Leave empty for no image.',
  photoShape: 'Image shape',
  circle: 'Round',
  square: 'Square',
  photoSize: 'Image size',
  px: 'px',
  linkedin: 'LinkedIn profile',
  x: 'X profile',
  github: 'GitHub profile',
  instagram: 'Instagram profile',
  facebook: 'Facebook page',
  youtube: 'YouTube channel',
  socialStyle: 'Social links',
  badges: 'Badges',
  textLinks: 'Text',
  layout: 'Layout',
  side: 'Image beside',
  stacked: 'Image above',
  accent: 'Accent color',
  font: 'Font',
  sans: 'Sans-serif',
  serif: 'Serif',
  disclaimer: 'Closing note',
  disclaimerHelp: 'Optional: a confidentiality notice or a line about your hours.',

  sampleName: 'Jordan Okafor',
  sampleTitle: 'Head of Partnerships',
  sampleCompany: 'Harbourline Logistics',
  samplePhone: '+44 20 7946 0958',
  sampleEmail: 'jordan.okafor@example.com',
  sampleWebsite: 'example.com',
  sampleLinkedin: 'https://www.linkedin.com/in/example',

  networkLinkedin: 'LinkedIn',
  networkX: 'X',
  networkGithub: 'GitHub',
  networkInstagram: 'Instagram',
  networkFacebook: 'Facebook',
  networkYoutube: 'YouTube',
  phoneLabel: 'T',
  mobileLabel: 'M',
  emailLabel: 'E',
  websiteLabel: 'W',

  photoPlaceholder: 'Image',
  previewAlt: (name: string) => `Preview of the email signature for ${name}`,
  previewAltEmpty: 'Preview of an empty email signature',
  photoNotShown:
    'The preview shows a placeholder where your image goes: this page does not load images from other sites. The copied signature links to your image.',
  badPhotoUrl: (value: string) =>
    `“${value}” is not an https address, so the image was left out. Mail clients only show images from a public https link.`,
  badLink: (label: string, value: string) =>
    `${label}: “${value}” is not a web address, so it was left out.`,
  badEmail: (value: string) =>
    `“${value}” does not look like an email address, so it is shown without a link.`,
  emptyWarning: 'Fill in at least your name to build a signature.',

  copyRich: 'Copy signature',
  copyRichHelp:
    'Copies the formatted signature. Paste it into the signature box in Gmail, Outlook or Apple Mail settings.',
  copied: 'Signature copied. Paste it into your mail app’s signature settings.',
  copyFailed:
    'This browser would not copy formatted text. Select the preview and copy it, or paste the HTML code instead.',
  htmlCode: 'HTML',
  plainText: 'Plain text',
});
