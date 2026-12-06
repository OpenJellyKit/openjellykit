'use client';

import { GeneratorShell } from '@/shells';
import { CopyButton, Notice } from '@/ui';
import { signJwt, type Signed } from './logic';
import { fields } from './options';
import { s } from './strings';

// The shell hands detail() only the token, so the rest of each signing is looked up here.
const signed = new Map<string, Signed>();
const KEEP = 20;

function remember(result: Signed) {
  signed.set(result.token, result);
  while (signed.size > KEEP) {
    const oldest = signed.keys().next().value;
    if (oldest === undefined) break;
    signed.delete(oldest);
  }
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">{title}</h3>
        <CopyButton text={text} what={title} size="sm" />
      </div>
      <pre className="max-h-48 overflow-auto rounded-md border border-line bg-sunken p-2 font-mono text-xs break-all whitespace-pre-wrap text-ink">
        {text}
      </pre>
    </div>
  );
}

function Detail({ token }: { token: string }) {
  const result = signed.get(token);
  if (!result) return null;
  const { generated } = result;
  return (
    <div className="flex flex-col gap-3">
      {result.warning ? <Notice tone="warn">{result.warning}</Notice> : null}
      <Block title={s.header} text={JSON.stringify(result.header, null, 2)} />
      <Block title={s.claims} text={JSON.stringify(result.payload, null, 2)} />
      {generated ? (
        <>
          <Notice tone="info">{s.throwawayNote}</Notice>
          {generated.kind === 'secret' ? (
            <Block title={s.generatedSecret} text={generated.secret} />
          ) : (
            <>
              <Block title={s.publicKey} text={generated.publicPem} />
              <Block title={s.generatedPrivateKey} text={generated.privatePem} />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

export default function JwtGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.token}
      nounPlural={s.tokens}
      bulk={false}
      filename="token.jwt"
      generate={async (options) => {
        const result = await signJwt(options);
        remember(result);
        return result.token;
      }}
      detail={(token) => <Detail token={token} />}
    />
  );
}
