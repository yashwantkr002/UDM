import { createHash } from 'node:crypto';
import { ok } from '@udm/contracts';
import { extractionFailure } from '@udm/core';
import {
  probeMp4,
  formatLabel,
  MAX_MEDIA_BYTES,
  MAX_TRANSFER_BYTES,
  createMp4StreamProbe,
} from '@udm/media-engine';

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
function validSelection(selection) {
  return !(
    !['demo', 'direct', 'site'].includes(selection.kind) ||
    typeof selection.source !== 'string' ||
    !Number.isSafeInteger(selection.bytes) ||
    selection.bytes < 1 ||
    selection.bytes > MAX_TRANSFER_BYTES ||
    !/^[a-f0-9]{64}$/.test(selection.digest)
  );
}

export async function downloadVerified(selection, operation, signal, read) {
  if (signal.aborted) return extractionFailure('CANCELLED');
  if (!validSelection(selection)) return extractionFailure('POLICY_DENIED');
  if (selection.bytes > MAX_MEDIA_BYTES)
    return {
      ok: false,
      error: {
        code: 'RESPONSE_LIMIT',
        message: 'Buffered media exceeds allowed size.',
        retryable: false,
      },
    };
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

// Inspect the complete representation without retaining media payloads. Strong
// ETag and exact total on every range are necessary for a coherent SHA-256.
export async function describeRangedMedia(source, kind, read, signal) {
  let total, etag, scanner;
  const checksum = createHash('sha256');
  const chunk = 4_194_304;
  for (let start = 0; start < (total ?? 1); ) {
    if (signal.aborted) return extractionFailure('CANCELLED');
    const end = Math.min(start + chunk - 1, (total ?? MAX_TRANSFER_BYTES) - 1);
    const result = await read({ start, end, ...(etag ? { etag } : {}) });
    if (signal.aborted) return extractionFailure('CANCELLED');
    if (!result.ok) return result;
    const { status, contentType, body, range } = result.value;
    if (
      status !== 206 ||
      contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4' ||
      !range ||
      !Number.isSafeInteger(range.total) ||
      range.total <= start ||
      range.total > MAX_TRANSFER_BYTES ||
      range.start !== start ||
      range.end !== Math.min(end, range.total - 1) ||
      !(body instanceof Uint8Array) ||
      body.length !== range.end - start + 1 ||
      !/^"[\x21\x23-\x7e]{1,128}"$/.test(range.etag) ||
      (total !== undefined && (range.total !== total || range.etag !== etag))
    )
      return extractionFailure('POLICY_DENIED');
    if (!scanner) {
      total = range.total;
      etag = range.etag;
      scanner = createMp4StreamProbe(total);
      if (!scanner) return extractionFailure('UNSUPPORTED_SOURCE');
    }
    if (!scanner.push(body)) return extractionFailure('UNSUPPORTED_SOURCE');
    checksum.update(body);
    start = range.end + 1;
  }
  const probe = scanner?.finish();
  return probe
    ? ok(
        Object.freeze({
          source,
          kind,
          label: formatLabel(probe),
          ...probe,
          bytes: total,
          digest: checksum.digest('hex'),
        }),
      )
    : extractionFailure('UNSUPPORTED_SOURCE');
}

/** Bounded range transfer into an exclusive attempt-owned sink. Only the failed
 * interval is retried, using fresh network grants and the established validator.
 * A resumed prefix is accepted only through a trusted, verified storage port. */
export async function downloadRangedTo(selection, operation, signal, read, append, resume) {
  if (!validSelection(selection) || selection.kind === 'demo')
    return extractionFailure('POLICY_DENIED');
  const chunk = 4_194_304;
  const checksum = createHash('sha256');
  const deadline = Date.parse(operation.deadlineAt);
  if (!Number.isFinite(deadline)) return extractionFailure('POLICY_DENIED');
  const stopped = () => signal.aborted || Date.now() >= deadline;
  const stop = () => extractionFailure(signal.aborted ? 'CANCELLED' : 'DEADLINE_EXCEEDED');
  let etag,
    initial = 0;
  if (resume) {
    if (
      !Number.isSafeInteger(resume.offset) ||
      resume.offset < chunk ||
      resume.offset % chunk !== 0 ||
      resume.offset >= selection.bytes ||
      typeof resume.etag !== 'string' ||
      !/^"[\x21\x23-\x7e]{1,128}"$/.test(resume.etag) ||
      typeof resume.prefixDigest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(resume.prefixDigest) ||
      typeof resume.readPrefix !== 'function'
    )
      return extractionFailure('POLICY_DENIED');
    let size = 0;
    for await (const bytes of resume.readPrefix()) {
      if (stopped()) return stop();
      if (!(bytes instanceof Uint8Array) || !bytes.length || size + bytes.length > resume.offset)
        return extractionFailure('POLICY_DENIED');
      checksum.update(bytes);
      size += bytes.length;
    }
    if (size !== resume.offset || checksum.copy().digest('hex') !== resume.prefixDigest)
      return extractionFailure('POLICY_DENIED');
    initial = size;
    etag = resume.etag;
  }
  for (let start = initial; start < selection.bytes; ) {
    if (stopped()) return stop();
    const end = Math.min(start + chunk - 1, selection.bytes - 1);
    const request = { start, end, ...(etag ? { etag } : {}) };
    let result = await read(request);
    // Only a transport interruption, never a policy/validator/size failure.
    // At most one retry per interval; no retry after cancellation/deadline.
    if (!result.ok && result.error.code === 'NETWORK_FAILED' && !stopped())
      result = await read(request);
    if (stopped()) return stop();
    if (!result.ok) return result;
    const { status, body, contentType, range } = result.value;
    if (
      status !== 206 ||
      contentType?.split(';')[0]?.trim().toLowerCase() !== 'video/mp4' ||
      !range ||
      range.total !== selection.bytes ||
      range.start !== start ||
      range.end !== end ||
      !(body instanceof Uint8Array) ||
      body.length !== end - start + 1 ||
      !/^"[\x21\x23-\x7e]{1,128}"$/.test(range.etag) ||
      (etag !== undefined && etag !== range.etag)
    )
      return extractionFailure('POLICY_DENIED');
    etag = range.etag;
    checksum.update(body);
    await append(body, start, { etag, prefixDigest: checksum.copy().digest('hex') });
    start = end + 1;
  }
  if (stopped()) return stop();
  if (checksum.digest('hex') !== selection.digest)
    return {
      ok: false,
      error: { code: 'SOURCE_CHANGED', message: 'Source bytes changed.', retryable: false },
    };
  return ok(undefined);
}
