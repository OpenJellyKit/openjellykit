# byte-recipe

A recipe is an ordered list of byte operations (encode, decode, hash, authenticate, derive,
encrypt, decrypt, compress, decompress). This engine owns the operations, the recipe's JSON form
and the runner. It has no React and no DOM, so it runs in a unit test, in a worker and on the
server alike. Tools build their interface on it; `security/crypto-recipe-workbench` is the first.

## The value between steps

Always bytes (`Uint8Array`). Text enters as UTF-8 bytes (`new TextEncoder().encode(text)`), or
through a decoding step (`hex-decode`, `base64-decode`, `url-decode`) when it is an encoding of
bytes. It leaves through `viewBytes(bytes, view, { maxBytes })`: `auto` shows UTF-8 text when the
bytes are valid UTF-8 and hex otherwise; `text`, `hex` and `base64` force a form. A view may be
truncated (`maxBytes`); the data never is. A digest is raw bytes too, so the step after it chooses
hex or Base64.

## Operations

`OPERATIONS` (in picker order), `getOperation(id)`, `CATEGORIES`, `operationsIn(category)`.
Each `Operation` has an `id`, a `category`, a `label` and `summary`, typed `params`
(`choice`, `integer`, `text`; a `text` param may be `secret` and may offer `randomBytes`), a
`maxOutput(inputLength, params)` bound and `run(bytes, params, signal)`. `runOperation` runs one
and rethrows its `ToolError` with the operation's name in front.

| Category   | Ids                                                                                           | Backed by                                         |
| ---------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| encode     | `base64-encode`, `hex-encode`, `url-encode`                                                   | `@/engines/base64`, `@/engines/secure-random`     |
| decode     | `base64-decode`, `hex-decode`, `url-decode`                                                   | `@/engines/base64`, `@/engines/byte-codec`        |
| hash       | `md5`, `sha-1`, `sha-256`, `sha-384`, `sha-512`, `sha3-256`, `blake2b`, `blake3`, `crc32`     | Web Crypto (SHA-1/2), `hash-wasm` (the others)    |
| mac        | `hmac` (SHA-256 or SHA-512; key as text or hex)                                               | `@noble/hashes`                                   |
| derive     | `pbkdf2-sha256` (password from the input or a field; salt as text or hex)                     | Web Crypto                                        |
| encrypt    | `aes-gcm-encrypt`, `aes-cbc-encrypt`, `aes-ctr-encrypt`, `envelope-encrypt`                   | `@noble/ciphers`, `@/engines/password-encryption` |
| decrypt    | `aes-gcm-decrypt`, `aes-cbc-decrypt`, `aes-ctr-decrypt`, `envelope-decrypt`                   | `@noble/ciphers`, `@/engines/password-encryption` |
| compress   | `gzip-compress`, `zlib-compress`, `deflate-compress` (level 0 to 9; gzip writes no timestamp) | `fflate`                                          |
| decompress | `gzip-decompress`, `zlib-decompress`, `deflate-decompress`                                    | `fflate`, `hash-wasm` (CRC32, Adler-32)           |

- AES keys, IVs, nonces and additional data are hex. Keys are 16, 24 or 32 bytes; CBC and CTR take
  a 16-byte IV or initial counter block (counted up as one 128-bit big-endian number); GCM takes a
  12 or 16-byte nonce and writes the ciphertext followed by the 16-byte tag, and decryption expects
  that layout. Only GCM authenticates; CBC and CTR do not. AES runs on `@noble/ciphers` because
  some browsers' Web Crypto refuses 192-bit keys.
- `envelope-*` is the site's own password format, from `@/engines/password-encryption`.
- Decompression streams its input in 16 KiB pieces and stops at `MAX_STEP_OUTPUT_BYTES` (64 MiB),
  so a small bomb cannot exhaust memory. It checks every gzip member's CRC32 and length and the
  zlib Adler-32 sum, which `fflate` does not.
- Libraries load with `import()` inside `run`; hash-wasm's functions are imported by name in
  `wasm-hashes.ts`, which is itself loaded on first use. Showing the registry costs a page almost
  nothing. Run recipes in a worker: some steps (PBKDF2, large inputs) take seconds.

## Recipes

`RecipeStep` is `{ op, params, enabled }`. `createStep(op)`, `defaultParams(operation)`,
`paramApplies(param, values)`, `randomParamHex(operation, name, values)` (from
`crypto.getRandomValues`), `hasSecrets(steps)` and `withoutSecrets(steps)` (for warning before a
recipe holding a key or password is copied).

The JSON form, version 1:

```json
{
  "format": "byte-recipe",
  "version": 1,
  "steps": [
    { "op": "gzip-compress", "params": { "level": 9 } },
    { "op": "base64-encode", "params": { "alphabet": "url" }, "enabled": false }
  ]
}
```

`recipeToJson(steps)` writes it; `parseRecipe(text)` reads it strictly and throws a `ToolError`
with a plain message for anything else: not JSON, another format or version, unknown fields,
unknown operations or parameters, wrong types, values out of range, more than `MAX_STEPS` (32)
steps, text longer than `MAX_RECIPE_JSON_CHARS`. Missing parameters take their defaults.

## Running

`runRecipe(input, steps, { signal, onProgress })` runs the enabled steps in order (a disabled step
passes its input through), calls `onProgress({ step, total, fraction })` before each enabled step
and once at the end, and honours the signal between and inside steps. It resolves with
`{ steps: StepResult[], output, utf8, failure }`: each `StepResult` has a `status` (`done`,
`skipped`, `failed`, `not-run`), its `output` and whether that is UTF-8. The first failing step
stops the run; `failure` names it (`step`, `op`, `reason`, and the whole `message`) and the outputs
of the steps before it are kept. It rejects only when the signal aborts.
Parameters typed into a form are checked before each step runs (`paramProblem(param, value)` gives
the reason one cannot be used), so a value out of range fails that step with a plain message.

Limits: one step produces at most `MAX_STEP_OUTPUT_BYTES` (checked before running from
`maxOutput`, and after); a run holds at most `MAX_RETAINED_BYTES` (256 MiB, the input plus every
output). `resultExtension(steps, utf8)` suggests a file extension for the result.
