import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  target: field.select(
    s.target,
    { apache: s.apache, nginx: s.nginx, netlify: s.netlify, vercel: s.vercel },
    'apache',
  ),
  status: field.segmented(
    s.status,
    { '301': s.status301, '302': s.status302, '307': s.status307, '308': s.status308 },
    '301',
    { help: s.statusHelp },
  ),
  trailingSlash: field.toggle(s.trailingSlash, true, {
    help: s.trailingSlashHelp,
    when: (values) => values.target === 'apache' || values.target === 'nginx',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
