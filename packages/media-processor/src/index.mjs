import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { ok } from '@udm/contracts';
import { extractionFailure } from '@udm/core';
import { isMpegTs, MAX_MEDIA_BYTES, probeMp4 } from '@udm/media-engine';

// The operator chooses an installed executable. No manifest URL, arguments,
// secrets, shell or arbitrary file path are passed to the processor.
export async function remuxTs(bytes, { executable, operation, signal }) {
  if (signal.aborted) return extractionFailure('CANCELLED');
  if (
    typeof executable !== 'string' ||
    !isAbsolute(executable) ||
    !isMpegTs(bytes) ||
    bytes.length > MAX_MEDIA_BYTES
  )
    return extractionFailure('UNSUPPORTED_SOURCE');
  const ms = Math.min(15000, Date.parse(operation.deadlineAt) - Date.now());
  if (!Number.isFinite(ms) || ms <= 0) return extractionFailure('DEADLINE_EXCEEDED');
  return new Promise((resolve) => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        ['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL'].includes(
          key.toUpperCase(),
        ),
      ),
    );
    let child;
    let done = false,
      size = 0;
    const output = [];
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      child?.stdin?.destroy();
      child?.stdout?.destroy();
      if (!child?.exitCode) child?.kill();
      resolve(result);
    };
    const cancel = () => finish(extractionFailure('CANCELLED'));
    const timer = setTimeout(() => finish(extractionFailure('DEADLINE_EXCEEDED')), ms);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      child = spawn(
        executable,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-nostdin',
          '-protocol_whitelist',
          'pipe',
          '-f',
          'mpegts',
          '-i',
          'pipe:0',
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-c',
          'copy',
          '-map_metadata',
          '-1',
          '-map_chapters',
          '-1',
          '-fflags',
          '+bitexact',
          '-movflags',
          '+frag_keyframe+empty_moov+default_base_moof',
          '-f',
          'mp4',
          'pipe:1',
        ],
        { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env },
      );
      child.once('error', () => finish(extractionFailure('UNSUPPORTED_SOURCE')));
      child.stdin.on('error', () => finish(extractionFailure('UNSUPPORTED_SOURCE')));
      child.stdout.on('error', () => finish(extractionFailure('UNSUPPORTED_SOURCE')));
      child.stdout.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_MEDIA_BYTES)
          return finish({
            ok: false,
            error: {
              code: 'RESPONSE_LIMIT',
              message: 'Processed media exceeds allowed size.',
              retryable: false,
            },
          });
        output.push(chunk);
      });
      child.once('close', (code) => {
        if (done) return;
        const buffer = Buffer.concat(output, size);
        finish(
          !signal.aborted && code === 0 && probeMp4(buffer)
            ? ok(buffer)
            : extractionFailure('UNSUPPORTED_SOURCE'),
        );
      });
      child.stdin.end(bytes);
      if (signal.aborted) cancel();
    } catch {
      finish(extractionFailure('UNSUPPORTED_SOURCE'));
    }
  });
}
