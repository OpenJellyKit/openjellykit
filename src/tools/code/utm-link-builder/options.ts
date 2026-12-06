import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const custom = (values: Record<string, unknown>) => values.channel === 'custom';

export const fields = {
  url: field.text(s.url, 'https://example.com/spring-sale', {
    placeholder: s.urlPlaceholder,
    help: s.urlHelp,
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
  }),
  channel: field.select(
    s.channel,
    {
      custom: s.custom,
      'google-ads': s.googleAds,
      'microsoft-ads': s.microsoftAds,
      'facebook-ads': s.facebookAds,
      facebook: s.facebook,
      instagram: s.instagram,
      linkedin: s.linkedin,
      x: s.x,
      newsletter: s.newsletter,
      'qr-code': s.qrCode,
    },
    'custom',
    { help: s.channelHelp },
  ),
  source: field.text(s.source, 'newsletter', {
    placeholder: s.sourcePlaceholder,
    maxLength: 200,
    when: custom,
  }),
  medium: field.text(s.medium, 'email', {
    placeholder: s.mediumPlaceholder,
    maxLength: 200,
    when: custom,
  }),
  campaign: field.text(s.campaign, 'spring_sale', {
    placeholder: s.campaignPlaceholder,
    maxLength: 200,
  }),
  term: field.text(s.term, '', { placeholder: s.termPlaceholder, maxLength: 200 }),
  content: field.text(s.content, '', { placeholder: s.contentPlaceholder, maxLength: 200 }),
  lowercase: field.toggle(s.lowercase, true, { help: s.lowercaseHelp }),
  spaces: field.segmented(
    s.spaces,
    { keep: s.spacesKeep, underscore: s.spacesUnderscore, hyphen: s.spacesHyphen },
    'keep',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
