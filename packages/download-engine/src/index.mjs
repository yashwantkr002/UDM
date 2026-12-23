import { createHash } from 'node:crypto';
import { ok } from '@udm/contracts';
import { extractionFailure } from '@udm/core';
import { probeMp4, formatLabel } from '@udm/media-engine';

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function describeMedia(source, kind, bytes) {
  const probe = probeMp4(bytes);
  if (!probe) return null;
  return Object.freeze({
    source,
    kind,
    label: formatLabel(probe),
    ...probe,
    bytes: bytes.length,
    digest: hash(bytes),
  });
}

/** Reads only the already selected exact resource via the injected scoped reader.
 * A verified source is immutable for this bounded local slice. */
export async function downloadVerified(selection, operation, signal, read) {
  if (signal.aborted) return extractionFailure('CANCELLED');
  if (
    !['demo', 'direct', 'site'].includes(selection.kind) ||
    typeof selection.source !== 'string' ||
    !Number.isSafeInteger(selection.bytes) ||
    selection.bytes < 1 ||
    selection.bytes > 8388608 ||
    !/^[a-f0-9]{64}$/.test(selection.digest)
  )
    return extractionFailure('POLICY_DENIED');
  const result = await read(selection.source, selection.kind, operation, signal);
  if (signal.aborted) return extractionFailure('CANCELLED');
  if (!result.ok) return result;
  const bytes = result.value;
  if (!probeMp4(bytes) || bytes.length !== selection.bytes || hash(bytes) !== selection.digest)
    return {
      ok: false,
      error: { code: 'SOURCE_CHANGED', message: 'Source bytes changed.', retryable: false },
    };
  return ok(Buffer.from(bytes));
}
