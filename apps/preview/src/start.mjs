import { createMediaService } from './media.mjs';
import { createPreviewServer } from './server.mjs';

try {
  const urls = JSON.parse(process.env.UDM_PREVIEW_APPROVED_URLS ?? '[]');
  const denyCidrs = JSON.parse(process.env.UDM_PREVIEW_DENY_CIDRS ?? '[]');
  if (!Array.isArray(urls) || !Array.isArray(denyCidrs)) throw new Error('Invalid preview policy.');
  const media = createMediaService({
    urls,
    sites: JSON.parse(process.env.UDM_PREVIEW_SITES ?? '[]'),
    browserExecutable: process.env.UDM_BROWSER_EXECUTABLE,
    streams: JSON.parse(process.env.UDM_PREVIEW_STREAMS ?? '[]'),
    ffmpegExecutable: process.env.UDM_FFMPEG_EXECUTABLE,
    dnsAddress: process.env.UDM_PREVIEW_DNS,
    dnsPort: Number(process.env.UDM_PREVIEW_DNS_PORT ?? 53),
    denyCidrs,
  });
  const { server, pairingCode } = createPreviewServer(media, undefined, {
    native: process.env.UDM_NATIVE_PREVIEW === '1',
  });
  const port = Number(process.env.UDM_PREVIEW_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid preview port.');
  server.on('error', () => {
    console.error('UDM preview could not start. Check the port and local configuration.');
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`UDM preview: http://127.0.0.1:${port}/`);
    console.log('One-time local pairing code (enter in one client, do not share):');
    console.log(pairingCode);
    console.log(
      'Loopback-only preview; restart clears all jobs and outputs. Live direct addresses require exact operator policy.',
    );
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch {
  console.error('UDM preview configuration rejected. See docs/foundation/WORKING-PREVIEW.md.');
  process.exitCode = 1;
}
