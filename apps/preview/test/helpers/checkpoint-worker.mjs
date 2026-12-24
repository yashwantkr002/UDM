// Real child process used by durable crash qualification. No external source.
import { readFileSync } from 'node:fs';
import { ok, err } from '@udm/contracts';
import { createMediaService } from '../../src/media.mjs';
import { createDurableService } from '../../src/durable-service.mjs';

const variant = JSON.parse(
  readFileSync(new URL('../../fixtures/demo.json', import.meta.url), 'utf8'),
)[0];
const padding = Buffer.alloc(138412032);
padding.writeUInt32BE(padding.length);
padding.write('free', 4);
const bytes = Buffer.concat([Buffer.from(variant.base64, 'base64'), padding]);
const source = 'https://media.example/owned-checkpoint.mp4';

process.once('message', async (config) => {
  try {
    const media = createMediaService(
      { urls: [source] },
      {
        createReader: () =>
          ok({
            async read() {
              return err({ code: 'RESPONSE_LIMIT' });
            },
            async readRange(_url, _operation, _signal, range) {
              if (range.start === 4194304) {
                // The first interval is synced and its fenced DB checkpoint committed:
                // the range engine cannot enter the next request until that completes.
                process.send('checkpoint-committed');
                await new Promise(() => {});
              }
              const end = Math.min(range.end, bytes.length - 1);
              return ok({
                status: 206,
                contentType: 'video/mp4',
                body: bytes.subarray(range.start, end + 1),
                range: { start: range.start, end, total: bytes.length, etag: '"owned-v1"' },
              });
            },
          }),
      },
    );
    await createDurableService({ ...config, media });
  } catch {
    process.send('child-start-failed');
    process.exitCode = 1;
    process.disconnect();
  }
});
