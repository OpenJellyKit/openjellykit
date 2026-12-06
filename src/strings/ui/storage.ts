import { defineStrings } from '@/lib/strings';

/** Said once per visit when the browser refuses to save something (src/ui/toast.tsx). */
export const s = defineStrings('ui/storage', {
  notSaved:
    'This browser would not let the site save your favorites, recent tools and settings on this device. Changes last until you close or reload this page.',
});
