import { createMediaService } from './media.mjs';
import { createPreviewServer } from './server.mjs';
import { createDurableService } from './durable-service.mjs';

let service;
try {
  const directory = process.env.UDM_LOCAL_SPOOL;
  const ownerId = process.env.UDM_LOCAL_OWNER_ID;
  const masterKey = process.env.UDM_LOCAL_MASTER_KEY;
  if (!directory || !ownerId || !masterKey) throw new Error('Local config required');
  const port = Number(process.env.UDM_PREVIEW_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port');
  const media = createMediaService({
    urls: JSON.parse(process.env.UDM_PREVIEW_APPROVED_URLS ?? '[]'),
    sites: JSON.parse(process.env.UDM_PREVIEW_SITES ?? '[]'),
    browserExecutable: process.env.UDM_BROWSER_EXECUTABLE,
    streams: JSON.parse(process.env.UDM_PREVIEW_STREAMS ?? '[]'),
    ffmpegExecutable: process.env.UDM_FFMPEG_EXECUTABLE,
    dnsAddress: process.env.UDM_PREVIEW_DNS,
    dnsPort: Number(process.env.UDM_PREVIEW_DNS_PORT ?? 53),
    denyCidrs: JSON.parse(process.env.UDM_PREVIEW_DENY_CIDRS ?? '[]'),
  });
  service = await createDurableService({
    connectionString: process.env.UDM_DATABASE_URL,
    redisUrl: process.env.UDM_REDIS_URL,
    ownerId,
    masterKey,
    directory,
    media,
  });
  const { server, pairingCode } = createPreviewServer(media, service, {
    native: process.env.UDM_NATIVE_PREVIEW === '1',
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
    void service.stop().catch(() => {
      process.exitCode = 1;
    });
  };
  server.on('error', () => {
    console.error('Could not bind local preview.');
    process.exitCode = 1;
    stop();
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`UDM durable local preview: http://127.0.0.1:${port}/`);
    console.log('One-time pairing code (do not share):');
    console.log(pairingCode);
    console.log('Jobs and verified files persist; restart re-pairs the local operator.');
  });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch {
  console.error(
    'Durable local preview unavailable. Verify migrations, key, PostgreSQL, Redis and private spool configuration.',
  );
  await service?.stop().catch(() => {});
  process.exitCode = 1;
}
