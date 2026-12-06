import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  title: field.text(s.title, '', { maxLength: 120, placeholder: s.titlePlaceholder }),
  caption: field.text(s.caption, '', {
    multiline: true,
    maxLength: 300,
    placeholder: s.captionPlaceholder,
  }),
  timedCaptions: field.text(s.timedCaptions, '', {
    multiline: true,
    mono: true,
    maxLength: 200_000,
    help: s.timedCaptionsHelp,
  }),
  style: field.segmented(s.style, { whole: s.styleWhole, moving: s.styleMoving }, 'whole'),
  showTime: field.toggle(s.showTime, true),
  background: field.color(s.backgroundColor, '#16213e'),
  wave: field.color(s.waveColor, '#f4a259'),
  text: field.color(s.textColor, '#ffffff'),
  size: field.select(
    s.size,
    {
      'square-1080': s.square1080,
      'portrait-1080': s.portrait1080,
      'landscape-1080': s.landscape1080,
      'landscape-720': s.landscape720,
    },
    'square-1080',
  ),
  frameRate: field.segmented(s.frameRate, { '24': '24', '25': '25', '30': '30' }, '30'),
  format: field.segmented(s.format, { mp4: s.mp4, webm: s.webm }, 'mp4'),
  quality: field.segmented(
    s.quality,
    { small: s.small, standard: s.standard, high: s.high },
    'standard',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
