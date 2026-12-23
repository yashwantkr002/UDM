import { createHash } from 'node:crypto';
import { ok } from '@udm/contracts';
import { extractionFailure } from '@udm/core';
import { probeMp4, formatLabel, MAX_MEDIA_BYTES } from '@udm/media-engine';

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
    selection.bytes > MAX_MEDIA_BYTES ||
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

// Sequential bounded range acquisition. The network adapter independently validates
// the exact response interval and strong validator before any bytes are accepted.
export async function readRangedMedia(read, signal) {
  const chunk = 4_194_304;
  let output, etag, total;
  for (let start = 0; start < (total ?? 1); ) {
    if (signal.aborted) return extractionFailure('CANCELLED');
    const end = Math.min(start + chunk - 1, (total ?? MAX_MEDIA_BYTES) - 1);
    const result = await read({ start, end, ...(etag ? { etag } : {}) });
    if (signal.aborted) return extractionFailure('CANCELLED');
    if (!result.ok) return result;
    const { status, body, contentType, range } = result.value;
    if (
      status !== 206 ||
      contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4' ||
      !range ||
      !Number.isSafeInteger(range.total) ||
      range.total < 1 ||
      range.total > MAX_MEDIA_BYTES ||
      range.start !== start ||
      range.total <= start ||
      range.end < start ||
      range.end !== Math.min(end, range.total - 1) ||
      !(body instanceof Uint8Array) ||
      body.length < 1 ||
      body.length !== range.end - start + 1 ||
      !/^"[\x21\x23-\x7e]{1,128}"$/.test(range.etag) ||
      (total !== undefined && (range.total !== total || range.etag !== etag))
    )
      return extractionFailure('POLICY_DENIED');
    if (!output) {
      total = range.total;
      etag = range.etag;
      output = Buffer.alloc(total);
    }
    output.set(body, start);
    start = range.end + 1;
  }
  return output && probeMp4(output) ? ok(output) : extractionFailure('UNSUPPORTED_SOURCE');
}
