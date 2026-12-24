import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createJobService, PreviewError } from './jobs.mjs';
import { DEMO_URL } from './media.mjs';

const digest = (text) => createHash('sha256').update(text).digest();
const matches = (value, expected) =>
  typeof value === 'string' && value.length <= 256 && timingSafeEqual(digest(value), expected);
const html = new Map(
  [
    ['/', ['text/html; charset=utf-8', 'index.html']],
    ['/app.js', ['text/javascript; charset=utf-8', 'app.js']],
    ['/platform.js', ['text/javascript; charset=utf-8', 'platform.js']],
    ['/styles.css', ['text/css; charset=utf-8', 'styles.css']],
  ].map(([url, [mime, file]]) => [
    url,
    { mime, bytes: readFileSync(new URL(`../public/${file}`, import.meta.url)) },
  ]),
);

async function json(req, keys) {
  if (req.headers['content-type'] !== 'application/json')
    throw new PreviewError('JSON_REQUIRED', 415);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16_384) throw new PreviewError('BODY_LIMIT', 413);
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new PreviewError('INVALID_JSON');
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(data, key))
  ) {
    throw new PreviewError('INVALID_BODY');
  }
  return data;
}

const sharedHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self'; connect-src 'self'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export function createPreviewServer(
  media,
  service = createJobService(media),
  { native = false } = {},
) {
  const pairingCode = randomBytes(18).toString('base64url');
  const pairingDigest = digest(pairingCode);
  let sessionDigest;
  let nativeDigest;
  let nativeExpiresAt = 0;
  let attempts = 0;
  let paired = false;
  const expiry = () => Date.now() + 12 * 60 * 60_000;
  let sessionExpiresAt = 0;
  const server = createServer(
    { maxHeaderSize: 16384, requestTimeout: 15_000, headersTimeout: 10_000 },
    async (req, res) => {
      const send = (status, data, headers = {}) => {
        if (res.destroyed) return;
        res.writeHead(status, {
          ...sharedHeaders,
          'Content-Type': 'application/json; charset=utf-8',
          ...headers,
        });
        res.end(JSON.stringify(data));
      };
      try {
        const origin = `http://127.0.0.1:${server.address().port}`;
        if (
          req.socket.remoteAddress !== '127.0.0.1' ||
          req.headers.host !== origin.slice(7) ||
          (req.headers.origin && req.headers.origin !== origin) ||
          (req.headers['sec-fetch-site'] &&
            !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))
        ) {
          throw new PreviewError('LOCAL_ONLY', 403);
        }
        const method = req.method;
        let path = req.url;
        const nativePath = path?.startsWith('/native-preview/v1/');
        if (nativePath) {
          if (!native) throw new PreviewError('NOT_FOUND', 404);
          if (
            req.headers.origin !== undefined ||
            req.headers['sec-fetch-site'] !== undefined ||
            req.headers.cookie !== undefined
          )
            throw new PreviewError('NATIVE_ONLY', 403);
          path = `/preview-api/${path.slice('/native-preview/v1/'.length)}`;
        }
        if (!path?.startsWith('/') || path.includes('?') || path.includes('#'))
          throw new PreviewError('NOT_FOUND', 404);
        if (method === 'GET' && html.has(path)) {
          const file = html.get(path);
          res.writeHead(200, {
            ...sharedHeaders,
            'Content-Type': file.mime,
            'Content-Length': file.bytes.length,
          });
          return res.end(file.bytes);
        }
        if (!nativePath && method !== 'GET' && req.headers.origin !== origin)
          throw new PreviewError('ORIGIN_REQUIRED', 403);
        if (method === 'POST' && path === '/preview-api/pair') {
          const { code } = await json(req, ['code']);
          if (paired || attempts >= 10) throw new PreviewError('PAIRING_UNAVAILABLE', 403);
          attempts += 1;
          if (!matches(code, pairingDigest)) throw new PreviewError('INVALID_PAIRING_CODE', 401);
          const session = randomBytes(32).toString('base64url');
          if (nativePath) {
            nativeDigest = digest(session);
            nativeExpiresAt = Date.now() + 60 * 60_000;
            paired = true;
            return send(200, {
              sessionToken: session,
              expiresAt: nativeExpiresAt,
              storageMode: service.storageMode ?? 'memory',
            });
          }
          sessionDigest = digest(session);
          sessionExpiresAt = expiry();
          paired = true;
          return send(
            200,
            { demoUrl: DEMO_URL, storageMode: service.storageMode ?? 'memory' },
            {
              'Set-Cookie': `udm_local=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`,
            },
          );
        }
        const cookie = req.headers.cookie
          ?.split(';')
          .map((s) => s.trim())
          .filter((s) => s.startsWith('udm_local='));
        if (nativePath) {
          const auth = req.headers.authorization;
          if (
            !nativeDigest ||
            Date.now() >= nativeExpiresAt ||
            typeof auth !== 'string' ||
            !/^Bearer [A-Za-z0-9_-]{43}$/.test(auth) ||
            !matches(auth.slice(7), nativeDigest)
          )
            throw new PreviewError('PAIR_REQUIRED', 401);
          if (method === 'POST' && path === '/preview-api/logout') {
            await json(req, []);
            nativeDigest = undefined;
            return send(200, { loggedOut: true });
          }
        } else if (
          !sessionDigest ||
          Date.now() >= sessionExpiresAt ||
          cookie?.length !== 1 ||
          !matches(cookie[0].slice(10), sessionDigest)
        ) {
          throw new PreviewError('PAIR_REQUIRED', 401);
        }
        if (method === 'GET' && path === '/preview-api/session')
          return send(200, { demoUrl: DEMO_URL, storageMode: service.storageMode ?? 'memory' });
        if (method === 'GET' && path === '/preview-api/jobs')
          return send(200, { jobs: await service.list() });
        if (method === 'POST' && path === '/preview-api/inspections') {
          const { url } = await json(req, ['url']);
          return send(202, await service.inspect(url, req.headers['idempotency-key']));
        }
        if (method === 'POST' && path === '/preview-api/downloads') {
          const { inspectionId, optionId } = await json(req, ['inspectionId', 'optionId']);
          return send(
            202,
            await service.download(inspectionId, optionId, req.headers['idempotency-key']),
          );
        }
        const cancel = /^\/preview-api\/jobs\/([0-9a-f-]{36})\/cancel$/.exec(path);
        if (method === 'POST' && cancel) {
          await json(req, []);
          return send(200, await service.cancel(cancel[1]));
        }
        const control = /^\/preview-api\/jobs\/([0-9a-f-]{36})\/(pause|resume)$/.exec(path);
        if (method === 'POST' && control) {
          const { version } = await json(req, ['version']);
          if (!service.transferControl) throw new PreviewError('DURABLE_REQUIRED', 409);
          return send(200, await service.transferControl(control[1], control[2], version));
        }
        const asset = /^\/preview-api\/assets\/([0-9a-f-]{36})$/.exec(path);
        if (asset && (method === 'GET' || method === 'HEAD')) {
          const payload = await service.asset(asset[1]);
          try {
            const { buffer, digest: sha } = payload;
            const etag = `"sha256-${sha}"`;
            const total = buffer?.length ?? payload.bytes;
            let start = 0,
              end = total - 1,
              status = 200;
            const range = req.headers.range;
            if (
              method === 'GET' &&
              range !== undefined &&
              (!req.headers['if-range'] || req.headers['if-range'] === etag)
            ) {
              const match = /^bytes=([0-9]{0,10})-([0-9]{0,10})$/.exec(range);
              if (match && (match[1] || match[2])) {
                if (!match[1]) start = Math.max(0, total - Number(match[2]));
                else {
                  start = Number(match[1]);
                  if (match[2]) end = Math.min(end, Number(match[2]));
                }
              }
              if (!match || (!match[1] && !match[2]) || start >= total || end < start) {
                res.writeHead(416, {
                  ...sharedHeaders,
                  'Accept-Ranges': 'bytes',
                  'Content-Range': `bytes */${total}`,
                  ETag: etag,
                  'Content-Length': 0,
                });
                return res.end();
              }
              status = 206;
            }
            res.writeHead(status, {
              ...sharedHeaders,
              'Content-Type': 'application/octet-stream',
              'Content-Length': end - start + 1,
              'Content-Disposition': `attachment; filename="udm-${asset[1]}.mp4"`,
              'X-UDM-SHA256': sha,
              'Accept-Ranges': 'bytes',
              ETag: etag,
              ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
            });
            if (method === 'HEAD') return res.end();
            if (buffer) return res.end(buffer.subarray(start, end + 1));
            await pipeline(payload.stream(start, end), res);
            return;
          } finally {
            await payload.close?.();
          }
        }
        if (asset && method === 'DELETE') {
          await json(req, []);
          await service.remove(asset[1]);
          return send(200, { deleted: true });
        }
        throw new PreviewError('NOT_FOUND', 404);
      } catch (error) {
        if (res.headersSent) return res.destroy();
        return send(error instanceof PreviewError ? error.status : 500, {
          error: error instanceof PreviewError ? error.code : 'INTERNAL_ERROR',
        });
      }
    },
  );
  server.maxConnections = 32;
  server.on('close', () => {
    Promise.resolve(service.stop()).catch(() => {});
  });
  return { server, pairingCode, service };
}
