// Fast hashes and password hashing in WebAssembly. SHA-256 and BLAKE3 are the
// published "abc" vectors; xxHash64 is the reference implementation's answer;
// Argon2id matches @noble/hashes, an independent implementation, given the
// same parameters.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  blake3: '6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85',
  xxhash64: '44bc2cf5ad770999',
  argon2id: '99ce05eb5ab28e72cb205e81dbb8394a219627b9c2e33a5eaa54ad4084e1e98d',
  encodedVerifies: true,
  wrongRejected: true,
};

export default async function check() {
  const { argon2id, argon2Verify, blake3, sha256, xxhash64 } = await import('hash-wasm');
  const params = {
    password: 'password',
    salt: 'somesalt-16bytes',
    iterations: 2,
    parallelism: 1,
    memorySize: 64,
    hashLength: 32,
  };
  const encoded = await argon2id({ ...params, outputType: 'encoded' });
  return {
    sha256: await sha256('abc'),
    blake3: await blake3('abc'),
    xxhash64: await xxhash64('abc'),
    argon2id: await argon2id({ ...params, outputType: 'hex' }),
    encodedVerifies: await argon2Verify({ password: 'password', hash: encoded }),
    wrongRejected: !(await argon2Verify({ password: 'passw0rd', hash: encoded })),
  };
}
