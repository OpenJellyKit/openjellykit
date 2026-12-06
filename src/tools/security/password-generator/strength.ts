import { lazyLib } from '@/lib/lazy';

/*
 * The dictionary-aware strength checker is about 1 MB of word lists, so it is
 * loaded only when a password is actually shown, and only once. This is the
 * pattern for any heavy library: wrap the import in `lazyLib` and await it
 * where the result is needed.
 */
const loadChecker = lazyLib(async () => {
  const [{ ZxcvbnFactory }, common, english] = await Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
  ]);
  return new ZxcvbnFactory({
    dictionary: { ...common.dictionary, ...english.dictionary },
    graphs: common.adjacencyGraphs,
    translations: english.translations,
  });
});

/** How long an offline attack on a well-hashed copy would take, in words. */
export async function estimateCrackTime(password: string): Promise<string> {
  const checker = await loadChecker();
  return checker.check(password).crackTimes.offlineSlowHashingXPerSecond.display;
}
