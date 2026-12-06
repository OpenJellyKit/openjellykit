import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/audio-filters', {
  badFrequency: (hz: string, min: string, max: string) =>
    `A filter frequency of ${hz} Hz cannot be used. Choose between ${min} and ${max} Hz.`,
  badGain: (db: string, max: string) =>
    `A filter gain of ${db} dB cannot be used. Choose between -${max} and +${max} dB.`,
  badQ: (q: string, min: string, max: string) =>
    `A filter Q of ${q} cannot be used. Choose between ${min} and ${max}.`,
  badRate: 'The audio has no usable sample rate.',
});
