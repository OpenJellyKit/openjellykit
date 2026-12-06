import { lazyLib } from '@/lib/lazy';

/**
 * pkijs and asn1js, loaded once on first use. Both come from the same load so
 * that the asn1js classes pkijs builds with are the ones callers test against.
 */
export const loadPki = lazyLib(async () => {
  const [pkijs, asn1js] = await Promise.all([import('pkijs'), import('asn1js')]);
  return { pkijs, asn1js };
});

export type Pki = Awaited<ReturnType<typeof loadPki>>;
