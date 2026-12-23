// biome-ignore-all lint/suspicious/noUndeclaredEnvVars: explicitly invoked, uncached operator qualification; not a Turbo task.
// Operator-initiated qualification only. Never logs destination URLs or raw errors.
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createMediaService } from '../apps/preview/src/media.mjs';
import { createSpool } from '../apps/preview/src/spool.mjs';

let directory;
const controller = new AbortController();
let timer;
try {
  const timeoutText = process.env.UDM_QUALIFY_TIMEOUT_MS ?? '45000';
  if (!/^[1-9][0-9]{0,6}$/.test(timeoutText)) throw new Error('QUALIFICATION_TIMEOUT');
  const timeout = Number(timeoutText);
  if (timeout < 1000 || timeout > 900000) throw new Error('QUALIFICATION_TIMEOUT');
  timer = setTimeout(() => controller.abort(), timeout);
  const url = process.env.UDM_QUALIFY_URL;
  const requestedHeight = process.env.UDM_QUALIFY_HEIGHT;
  if (requestedHeight !== undefined && !/^[1-9][0-9]{0,4}$/.test(requestedHeight))
    throw new Error('QUALIFICATION_HEIGHT');
  const config = {
    urls: JSON.parse(process.env.UDM_PREVIEW_APPROVED_URLS ?? '[]'),
    sites: JSON.parse(process.env.UDM_PREVIEW_SITES ?? '[]'),
    streams: JSON.parse(process.env.UDM_PREVIEW_STREAMS ?? '[]'),
    dnsAddress: process.env.UDM_PREVIEW_DNS,
    dnsPort: Number(process.env.UDM_PREVIEW_DNS_PORT ?? 53),
    denyCidrs: JSON.parse(process.env.UDM_PREVIEW_DENY_CIDRS ?? '[]'),
    ffmpegExecutable: process.env.UDM_FFMPEG_EXECUTABLE,
  };
  // Explicit exact policy is required; do not qualify the bundled demo as a live site.
  if (
    !url ||
    ![
      ...config.urls,
      ...config.sites.map((s) => s.url),
      ...config.streams.map((s) => s.url),
    ].includes(url)
  )
    throw new Error('QUALIFICATION_CONFIGURATION');
  const service = createMediaService(config);
  const operation = {
    operationId: randomUUID(),
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + timeout).toISOString(),
  };
  const inspected = await service.inspect(url, operation, controller.signal);
  if (!inspected.ok) {
    console.error('Source inspection failed:', inspected.error.code);
    process.exitCode = 1;
  } else {
    const matching =
      requestedHeight === undefined
        ? inspected.value.formats.slice(0, 1)
        : inspected.value.formats.filter((format) => format.height === Number(requestedHeight));
    const selected = matching.length === 1 ? matching[0] : null;
    if (!selected || !['site', 'direct'].includes(selected.kind))
      throw new Error('QUALIFICATION_SELECTION');
    directory = await mkdtemp(join(tmpdir(), 'udm-qualification-'));
    const spool = await createSpool(directory);
    const artifact = { id: randomUUID(), bytes: selected.bytes, digest: selected.digest };
    const result = await spool.writeChunks(artifact, (append) =>
      service.downloadTo(selected, operation, controller.signal, append),
    );
    if (!result.ok || controller.signal.aborted) {
      console.error('Source transfer failed:', result.ok ? 'CANCELLED' : result.error.code);
      process.exitCode = 1;
    } else {
      console.log(
        JSON.stringify(
          {
            status: 'verified',
            route: inspected.value.route,
            availableFormats: inspected.value.formats.map(({ label, bytes, width, height }) => ({
              label,
              bytes,
              width,
              height,
            })),
            downloaded: {
              label: selected.label,
              height: selected.height,
              bytes: selected.bytes,
              sha256: selected.digest,
            },
          },
          null,
          2,
        ),
      );
    }
  }
} catch {
  console.error('Qualification failed. Check exact media/site policy, DNS and installed tools.');
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  if (directory)
    await rm(directory, { recursive: true, force: true }).catch(() => {
      console.error('Qualification temporary directory cleanup failed.');
      process.exitCode = 1;
    });
}
