'use client';

import { InspectorShell } from '@/shells';
import { inspectJwt } from './logic';
import { s } from './strings';

// A sample token made for this page: HS256, signed with the throwaway key "throwaway-demo-key".
const SAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImRlbW8ta2V5LTEifQ.eyJpc3MiOiJodHRwczovL2F1dGguZXhhbXBsZS5jb20iLCJzdWIiOiJ1c2VyXzg0MjEiLCJhdWQiOiJhcGkuZXhhbXBsZS5jb20iLCJpYXQiOjE3ODA2NTY0MDAsIm5iZiI6MTc4MDY1NjQwMCwiZXhwIjoxOTM4NDIyODAwLCJzY29wZSI6InJlYWQ6b3JkZXJzIHdyaXRlOm9yZGVycyIsImVtYWlsIjoiYXZlcnlAZXhhbXBsZS5jb20ifQ.W5btL5pmhxpk6QgFK5A4lShwogABjmuCnr4hJx5DMsI';

export default function JwtDecoder() {
  return (
    <InspectorShell
      input={{
        label: s.token,
        placeholder: s.pasteAJwtEyjhbgcioi,
        sample: SAMPLE,
        rows: 8,
      }}
      resultTitle={s.decoded}
      emptyHint={s.pasteATokenTo}
      inspect={({ text }) => inspectJwt(text)}
    />
  );
}
