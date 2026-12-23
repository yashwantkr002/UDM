import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

const MAX_PAYLOAD = 256 * 1024;
const asBytes = (text, length) => {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text))
    throw new Error('Invalid envelope');
  const result = Buffer.from(text, 'base64url');
  if (result.toString('base64url') !== text || (length !== undefined && result.length !== length))
    throw new Error('Invalid envelope');
  return result;
};
const context = (owner, row, purpose, type) =>
  Buffer.from(JSON.stringify(['udm-local-envelope', 1, owner, row, purpose, type]));
const encrypt = (key, bytes, aad) => {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return {
    nonce: nonce.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    data: ciphertext.toString('base64url'),
  };
};
const decrypt = (key, record, aad, maximum) => {
  const bytes = asBytes(record.data);
  if (bytes.length > maximum) throw new Error('Invalid envelope');
  const cipher = createDecipheriv('aes-256-gcm', key, asBytes(record.nonce, 12));
  cipher.setAAD(aad);
  cipher.setAuthTag(asBytes(record.tag, 16));
  return Buffer.concat([cipher.update(bytes), cipher.final()]);
};

/** Operator-provisioned local key only. Hosted KEK provider/rotation remain gated. */
export function createEnvelopeCodec(master, owner) {
  const root = asBytes(master, 32);
  const derive = (purpose) =>
    Buffer.from(hkdfSync('sha256', root, Buffer.from(owner), Buffer.from(purpose), 32));
  const wrapKey = derive('udm-local-wrap-v1');
  const fingerprintKey = derive('udm-local-fingerprint-v1');
  root.fill(0);
  const fingerprint = (input) =>
    createHmac('sha256', fingerprintKey).update(JSON.stringify(input)).digest('hex');
  return Object.freeze({
    keyCheck: fingerprint(['local-owner-key-check', owner]),
    fingerprint,
    seal(row, purpose, payload) {
      const plaintext = Buffer.from(JSON.stringify(payload));
      if (plaintext.length > MAX_PAYLOAD) throw new Error('Envelope limit');
      const dek = randomBytes(32);
      try {
        return {
          version: 1,
          keyVersion: 1,
          wrapped: encrypt(wrapKey, dek, context(owner, row, purpose, 'wrap')),
          payload: encrypt(dek, plaintext, context(owner, row, purpose, 'payload')),
        };
      } finally {
        dek.fill(0);
        plaintext.fill(0);
      }
    },
    open(row, purpose, envelope) {
      if (envelope?.version !== 1 || envelope?.keyVersion !== 1)
        throw new Error('Unsupported envelope');
      const dek = decrypt(wrapKey, envelope.wrapped, context(owner, row, purpose, 'wrap'), 32);
      try {
        if (dek.length !== 32) throw new Error('Invalid envelope');
        const plaintext = decrypt(
          dek,
          envelope.payload,
          context(owner, row, purpose, 'payload'),
          MAX_PAYLOAD,
        );
        try {
          return JSON.parse(plaintext.toString('utf8'));
        } finally {
          plaintext.fill(0);
        }
      } finally {
        dek.fill(0);
      }
    },
  });
}
