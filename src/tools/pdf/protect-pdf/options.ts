import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Whether the permission controls apply in the current mode. */
export function choosesPermissions(values: Record<string, FieldValue>): boolean {
  if (values.mode === 'restrict') return true;
  if (values.mode === 'protect') return values.limit === true;
  if (values.mode === 'change') return values.keepPermissions === false;
  return false;
}

/**
 * The tool's options. Passwords are not among them: they live only in the
 * component's memory, never in a field value a link or a preset could carry.
 */
export const fields = {
  mode: field.select(
    s.mode,
    {
      protect: s.modeProtect,
      unlock: s.modeUnlock,
      change: s.modeChange,
      restrict: s.modeRestrict,
    },
    'protect',
  ),
  limit: field.toggle(s.limit, false, {
    help: s.limitHelp,
    when: (values) => values.mode === 'protect',
  }),
  keepPermissions: field.toggle(s.keepPermissions, true, {
    help: s.keepPermissionsHelp,
    when: (values) => values.mode === 'change',
  }),
  printing: field.select(
    s.printing,
    { full: s.printFull, low: s.printLow, none: s.printNone },
    'full',
    { when: choosesPermissions },
  ),
  changing: field.select(
    s.changing,
    {
      all: s.changeAll,
      comments: s.changeComments,
      forms: s.changeForms,
      assembly: s.changeAssembly,
      none: s.changeNone,
    },
    'all',
    { when: choosesPermissions },
  ),
  copying: field.toggle(s.copying, true, { when: choosesPermissions }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Mode = Options['mode'];
