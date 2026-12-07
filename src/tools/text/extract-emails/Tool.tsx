'use client';

import { useState } from 'react';
import { startingValues } from '@/lib/fields';
import { TextTransformShell } from '@/shells';
import { useToolRuntime } from '@/ui';
import { extract } from './logic';
import { fields, type Find } from './options';
import { s } from './strings';

/** What changes around the panes with the Find field: the example, the hint and the result's name. */
const FINDS: Record<
  Find,
  { sample: string; placeholder: string; label: string; filename: string }
> = {
  emails: {
    sample: s.sample,
    placeholder: s.inputPlaceholder,
    label: s.outputLabel,
    filename: 'emails.txt',
  },
  urls: {
    sample: s.sample,
    placeholder: s.inputPlaceholder,
    label: s.outputLabel,
    filename: 'links.txt',
  },
  hashtags: {
    sample: s.hashtagsSample,
    placeholder: s.postsPlaceholder,
    label: s.hashtagsLabel,
    filename: 'hashtags.txt',
  },
  mentions: {
    sample: s.mentionsSample,
    placeholder: s.postsPlaceholder,
    label: s.mentionsLabel,
    filename: 'mentions.txt',
  },
  numbers: {
    sample: s.numbersSample,
    placeholder: s.numbersPlaceholder,
    label: s.numbersLabel,
    filename: 'numbers.txt',
  },
  phones: {
    sample: s.phonesSample,
    placeholder: s.phonesPlaceholder,
    label: s.phonesLabel,
    filename: 'phone-numbers.txt',
  },
};

export default function ExtractEmails() {
  const runtime = useToolRuntime();
  // The shell keeps the options and hands them over only when it runs the tool. So that the Sample
  // button always loads text with something in it for the chosen find, the tool is run on empty
  // input too and notes the find each time; it starts on the one the route opens with.
  const [find, setFind] = useState<Find>(() => startingValues(fields, runtime?.initialValues).find);
  const shown = FINDS[find];
  return (
    <TextTransformShell
      fields={fields}
      sample={shown.sample}
      input={{ label: s.inputLabel, placeholder: shown.placeholder }}
      output={{
        label: shown.label,
        filename: (options) => FINDS[options.find].filename,
        mime: 'text/plain',
      }}
      runOnEmpty
      transform={(input, options) => {
        setFind(options.find);
        return input ? extract(input, options) : '';
      }}
      delayMs={100}
    />
  );
}
