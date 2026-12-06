/**
 * The Settings switch for error reports, kept under its own key so that the
 * settings every page reads stay as small as they are. The boot script reads
 * the same key (see error-reports-boot-script.ts) each time an error happens.
 */
import { createStore } from '@/lib/storage';
import { ERROR_REPORTS_SETTING, type ErrorReportsChoice } from './error-reports-setting';

export const errorReportsStore = createStore<ErrorReportsChoice>(
  ERROR_REPORTS_SETTING,
  'send',
  (value) => (value === 'off' ? 'off' : 'send'),
);
