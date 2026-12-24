import { request, type ClientRequest } from 'node:http';
import { Socket } from 'node:net';
import { connect, type TLSSocket } from 'node:tls';
import { ok, type Result } from '@udm/contracts';
import type { AttemptAuthority, ConnectionAttempt } from './attempt-authority.js';
import { parseIp } from './ip-address.js';
import { deny, type NetworkPolicyErrorCode, type NetworkPolicyFailure } from './network-failure.js';

export interface Exchange {
  readonly status: number;
  readonly contentType?: string;
  readonly location?: string;
  readonly body: Uint8Array;
  readonly range?: {
    readonly start: number;
    readonly end: number;
    readonly total: number;
    readonly etag: string;
  };
}

export interface ByteRange {
  readonly start: number;
  readonly end: number;
  readonly etag?: string;
}
export interface Budget {
  headers: number;
  readonly body: number;
}

export function matchesPeer(socket: Socket, attempt: ConnectionAttempt): boolean {
  const actual = parseIp(socket.remoteAddress);
  const selected = parseIp(attempt.peer);
  if (
    !actual ||
    selected?.family !== 4 ||
    socket.remotePort !== attempt.request.url.effectivePort
  ) {
    return false;
  }
  const numeric = actual.family === 4 ? actual.value : actual.value - (65535n << 32n);
  return numeric === selected.value;
}

// Called synchronously after consuming a private grant. Only the engine owns
// sockets. HTTP framing is delegated to Node on the already verified stream.
export function exchange(
  authority: AttemptAuthority,
  attempt: ConnectionAttempt,
  budget: Budget,
  range?: ByteRange,
): Promise<Result<Exchange, NetworkPolicyFailure>> {
  const { url, method } = attempt.request;
  const { hostname, effectivePort } = url;
  return new Promise((resolve) => {
    const tcp = new Socket();
    let tls: TLSSocket | undefined;
    let outgoing: ClientRequest | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let finished = false;
    const finish = (result: Result<Exchange, NetworkPolicyFailure>) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      authority.signal.removeEventListener('abort', cancel);
      outgoing?.destroy();
      tls?.destroy();
      tcp.destroy();
      resolve(result);
    };
    const fail = (code: NetworkPolicyErrorCode) => finish(deny(code));
    const cancel = () => {
      const live = authority.remainingMs();
      finish(live.ok ? deny('CANCELLED') : live);
    };
    const arm = (connecting: boolean) => {
      if (finished) return false;
      const live = authority.remainingMs();
      if (!live.ok) {
        finish(live);
        return false;
      }
      const ms = connecting
        ? Math.min(live.value, Math.ceil(attempt.acquisitionDeadline - performance.now()))
        : live.value;
      if (!(ms > 0)) {
        fail('DEADLINE_EXCEEDED');
        return false;
      }
      clearTimeout(timer);
      timer = setTimeout(() => fail('DEADLINE_EXCEEDED'), ms);
      return true;
    };

    const send = (socket: Socket) => {
      if (!arm(true)) return;
      if (!matchesPeer(socket, attempt)) return fail('PEER_MISMATCH');
      if (!arm(false)) return;
      try {
        let matched = 0;
        const delimiter = [13, 10, 13, 10];
        const countHeaders = (chunk: Buffer) => {
          for (const byte of chunk) {
            if (--budget.headers < 0) return fail('RESPONSE_LIMIT');
            matched = byte === delimiter[matched] ? matched + 1 : byte === 13 ? 1 : 0;
            if (matched === 4) {
              socket.removeListener('data', countHeaders);
              return;
            }
          }
        };
        socket.prependListener('data', countHeaders);
        outgoing = request({
          host: hostname,
          port: effectivePort,
          method,
          path: url.pathname + url.querySuffix,
          headers: {
            Host: hostname,
            Connection: 'close',
            'Accept-Encoding': 'identity',
            ...(range
              ? {
                  Range: `bytes=${range.start}-${range.end}`,
                  ...(range.etag ? { 'If-Range': range.etag } : {}),
                }
              : {}),
          },
          createConnection: () => socket,
          maxHeaderSize: budget.headers,
          insecureHTTPParser: false,
        });
        outgoing.maxHeadersCount = 0;
        outgoing.on('error', (error: NodeJS.ErrnoException) => {
          fail(error.code === 'HPE_HEADER_OVERFLOW' ? 'RESPONSE_LIMIT' : 'NETWORK_FAILED');
        });
        outgoing.once('information', () => fail('NETWORK_FAILED'));
        outgoing.once('upgrade', (_, upgraded) => {
          upgraded.destroy();
          fail('NETWORK_FAILED');
        });
        outgoing.once('response', (response) => {
          response.on('error', () => fail('NETWORK_FAILED'));
          response.once('aborted', () => fail('NETWORK_FAILED'));
          if (!arm(false)) return;
          const status = response.statusCode;
          if (!status || status < 200 || status > 599) return fail('NETWORK_FAILED');
          const headers = response.headersDistinct;
          const encoding = headers['content-encoding'];
          const transfer = headers['transfer-encoding'];
          if (
            (encoding && (encoding.length !== 1 || encoding[0]?.toLowerCase() !== 'identity')) ||
            (transfer && (transfer.length !== 1 || transfer[0]?.toLowerCase() !== 'chunked')) ||
            headers.trailer
          ) {
            return fail('UNSUPPORTED_CODING');
          }
          if (matched !== 4) return fail('RESPONSE_LIMIT');
          let receivedRange: Exchange['range'];
          if (range) {
            if (
              status !== 206 ||
              headers['content-range']?.length !== 1 ||
              headers.etag?.length !== 1
            )
              return fail('POLICY_DENIED');
            const tag = headers.etag[0];
            const match =
              /^bytes (0|[1-9][0-9]{0,9})-(0|[1-9][0-9]{0,9})\/(0|[1-9][0-9]{0,9})$/.exec(
                headers['content-range'][0] ?? '',
              );
            if (
              !tag ||
              !/^"[\x21\x23-\x7e]{1,128}"$/.test(tag) ||
              (range.etag && range.etag !== tag) ||
              !match
            )
              return fail('POLICY_DENIED');
            const start = Number(match[1]),
              end = Number(match[2]),
              total = Number(match[3]);
            if (
              start !== range.start ||
              total < 1 ||
              total > 2_147_483_648 ||
              end !== Math.min(range.end, total - 1) ||
              end < start ||
              end - start + 1 > budget.body
            )
              return fail('POLICY_DENIED');
            if (
              headers['content-length']?.length !== 1 ||
              Number(headers['content-length'][0]) !== end - start + 1 ||
              transfer
            )
              return fail('POLICY_DENIED');
            receivedRange = { start, end, total, etag: tag };
          }
          if (status >= 300 && status < 400) {
            const locations = headers.location;
            if (
              ![301, 302, 303, 307, 308].includes(status) ||
              locations?.length !== 1 ||
              !locations[0]
            ) {
              return fail('REDIRECT_FORBIDDEN');
            }
            return finish(ok({ status, location: locations[0], body: new Uint8Array() }));
          }
          if (attempt.request.purpose === 'short-link') return fail('REDIRECT_FORBIDDEN');
          if (method !== 'HEAD' && Number(response.headers['content-length']) > budget.body) {
            return fail('RESPONSE_LIMIT');
          }
          const bytes = new Uint8Array(budget.body);
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            if (finished) return;
            size += chunk.length;
            if (size > budget.body) return fail('RESPONSE_LIMIT');
            bytes.set(chunk, size - chunk.length);
          });
          response.once('end', () => {
            if (!arm(false)) return;
            if (!response.complete || response.rawTrailers.length) return fail('NETWORK_FAILED');
            if (receivedRange && size !== receivedRange.end - receivedRange.start + 1)
              return fail('NETWORK_FAILED');
            const contentType = headers['content-type']?.[0];
            finish(
              ok({
                status,
                ...(contentType ? { contentType } : {}),
                ...(receivedRange ? { range: receivedRange } : {}),
                body: bytes.slice(0, size),
              }),
            );
          });
        });
        outgoing.end();
      } catch {
        fail('NETWORK_FAILED');
      }
    };

    authority.signal.addEventListener('abort', cancel, { once: true });
    if (!arm(true)) return;
    tcp.on('error', () => fail('NETWORK_FAILED'));
    tcp.once('close', () => fail('NETWORK_FAILED'));
    tcp.once('connect', () => {
      if (!arm(true)) return;
      if (!matchesPeer(tcp, attempt)) return fail('PEER_MISMATCH');
      if (url.scheme === 'http') return send(tcp);
      try {
        const secure = connect({
          socket: tcp,
          servername: hostname,
          host: hostname,
          rejectUnauthorized: true,
          minVersion: 'TLSv1.2',
          ALPNProtocols: ['http/1.1'],
        });
        tls = secure;
        secure.on('error', () => fail('TLS_FAILED'));
        secure.once('secureConnect', () => {
          if (!secure.authorized) return fail('TLS_FAILED');
          send(secure);
        });
      } catch {
        fail('TLS_FAILED');
      }
    });
    try {
      tcp.connect({ host: attempt.peer, port: effectivePort, family: 4, autoSelectFamily: false });
    } catch {
      fail('NETWORK_FAILED');
    }
  });
}
