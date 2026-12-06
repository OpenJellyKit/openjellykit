import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  platform: field.select(
    s.platform,
    {
      all: s.allPlatforms,
      instagram: s.instagram,
      facebook: s.facebook,
      x: s.x,
      linkedin: s.linkedin,
      youtube: s.youtube,
      tiktok: s.tiktok,
      pinterest: s.pinterest,
    },
    'all',
  ),
  use: field.select(
    s.use,
    { all: s.allUses, post: s.posts, vertical: s.vertical, profile: s.profile },
    'all',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
