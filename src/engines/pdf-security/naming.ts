import { code } from '@/lib/strings';

/** What was done to a file, as its new name says. */
export type SecurityAction = 'protected' | 'unlocked' | 'restricted' | 'password-changed';

const ACTIONS: readonly SecurityAction[] = [
  'protected',
  'unlocked',
  'restricted',
  'password-changed',
];

const FALLBACK = code`document`;

/**
 * The name for a file after an action: "report.pdf" becomes
 * "report-protected.pdf". A suffix an earlier action added is replaced, not
 * stacked, so unlocking "report-protected.pdf" gives "report-unlocked.pdf".
 * The result always ends in ".pdf".
 */
export function securedFileName(name: string, action: SecurityAction): string {
  let stem = name
    .trim()
    .replace(/\.pdf$/i, '')
    .trim();
  for (const earlier of ACTIONS) {
    const suffix = `-${earlier}`;
    if (stem.toLowerCase().endsWith(suffix) && stem.length > suffix.length) {
      stem = stem.slice(0, -suffix.length);
      break;
    }
  }
  if (stem === '' || stem === '.') stem = FALLBACK;
  return code`${stem}-${action}.pdf`;
}
