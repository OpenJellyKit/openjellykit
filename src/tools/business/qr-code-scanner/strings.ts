import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/qr-code-scanner', {
  dropTitle: 'Drop, paste or choose a picture of a QR code',
  dropHint: 'A screenshot or a photo. On a phone, the picker can also take a new photo.',
  resultTitle: 'Contents',
  emptyHint: 'The decoded contents appear here. Links are shown, never opened.',
  reading: 'Looking for a QR code',
  noCode: 'No QR code could be read in this picture.',
  noCodeDetail:
    'Crop closer to the code, make sure all four corners and a little white border are in the picture, and avoid glare and blur.',
  // Kinds of content.
  kindText: 'Text',
  kindLink: 'Web link',
  kindOtherLink: 'Link to an app or a non-web address',
  kindWifi: 'Wi-Fi network',
  kindContact: 'Contact card',
  kindEmail: 'Email',
  kindPhone: 'Phone number',
  kindSms: 'Text message',
  kindLocation: 'Location',
  kindOtp: 'Two-factor authentication key',
  found: (kind: string) => `Found a QR code: ${kind}`,
  foundMany: (count: number) => `Found ${count} QR codes`,
  codeOf: (index: number, count: number, kind: string) => `Code ${index} of ${count}: ${kind}`,
  rawContents: 'Raw contents',
  // Field labels.
  link: 'Link',
  site: 'Site',
  scheme: 'Kind of address',
  network: 'Network name',
  security: 'Security',
  password: 'Password',
  hidden: 'Hidden network',
  yes: 'Yes',
  no: 'No',
  openNetwork: 'None (open network)',
  name: 'Name',
  organization: 'Organization',
  jobTitle: 'Job title',
  phone: 'Phone',
  email: 'Email',
  website: 'Website',
  address: 'Address',
  note: 'Note',
  to: 'To',
  subject: 'Subject',
  body: 'Message',
  number: 'Number',
  latitude: 'Latitude',
  longitude: 'Longitude',
  issuer: 'Issuer',
  account: 'Account',
  characters: 'Characters',
  // Warnings.
  notOpened:
    'Links are not opened here. Check where it goes before you copy it into a browser: QR codes on posters and parking meters are a common way to send people to fake sites.',
  plainHttp:
    'This link is not encrypted (http, not https). Do not enter passwords on the page it opens.',
  lookalike: (host: string) =>
    `The site name contains non-Latin or encoded characters (${host}). It may imitate a familiar site with lookalike letters.`,
  userInfo: (host: string) =>
    `The link hides its real destination: everything before the @ is ignored, and it goes to ${host}.`,
  otherScheme: (scheme: string) =>
    `This is a “${scheme}” address, not a web link. It would ask an app on your device to do something. Use it only if you trust where the code came from.`,
  otpSecret:
    'This code holds the secret behind a two-factor login. Anyone who sees it can generate your codes: add it to your authenticator app, then delete the picture.',
});
