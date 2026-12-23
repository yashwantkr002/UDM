import { Socket } from 'node:net';
import { ok, type Result } from '@udm/contracts';
import type { ResolverPort } from './attempt-authority.js';
import { query, readReply, type RecordType } from './dns-wire.js';
import { parseIp } from './ip-address.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';
import { exactRecord } from './records.js';

const MAX_PACKET = 16_384;

// The DNS infrastructure endpoint is supplied exclusively by trusted composition.
// No URL or extractor can pick a server, port, search suffix or fallback.
export function createDnsResolver(input: unknown): Result<ResolverPort, NetworkPolicyFailure> {
  try {
    const config = exactRecord(input, ['address', 'port', 'timeoutMs']);
    const ip = parseIp(config?.address);
    const port = config?.port;
    const timeout = config?.timeoutMs;
    if (
      ip?.family !== 4 ||
      typeof port !== 'number' ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      typeof timeout !== 'number' ||
      !Number.isInteger(timeout) ||
      timeout < 1 ||
      timeout > 30_000
    ) {
      return deny('INVALID_ATTEMPT_POLICY');
    }
    const host = ip.address;

    const resolve = async (hostname: string, signal: AbortSignal) => {
      const stop = new AbortController();
      const combined = AbortSignal.any([signal, stop.signal]);
      const timer = setTimeout(() => stop.abort(), timeout);
      const exchange = (type: RecordType) => {
        const sent = query(hostname, type);
        return new Promise<Buffer>((accept, reject) => {
          const socket = new Socket();
          const frame = Buffer.alloc(MAX_PACKET + 2);
          let used = 0;
          let finished = false;
          const finish = (data?: Buffer) => {
            if (finished) return;
            finished = true;
            combined.removeEventListener('abort', fail);
            socket.destroy();
            if (data) accept(data);
            else reject(new Error('DNS exchange failed.'));
          };
          const fail = () => finish();
          socket.once('error', fail);
          socket.once('close', fail);
          socket.once('connect', () => {
            if (socket.remoteAddress !== host || socket.remotePort !== port) return fail();
            socket.write(sent);
          });
          socket.on('data', (chunk: Buffer) => {
            if (chunk.length > frame.length - used) return fail();
            used += chunk.copy(frame, used);
            if (used < 2) return;
            const size = frame.readUInt16BE(0);
            if (size < 12 || size > MAX_PACKET || used > size + 2) return fail();
            if (used === size + 2) finish(frame.subarray(2, used));
          });
          combined.addEventListener('abort', fail, { once: true });
          if (combined.aborted) return fail();
          socket.connect({ host, port, family: 4, autoSelectFamily: false });
        }).then((data) => readReply(data, sent, type));
      };

      try {
        const [a, aaaa] = await Promise.all([exchange(1), exchange(28)]);
        if (combined.aborted || a.canonical !== aaaa.canonical) return undefined;
        return { a: a.data, aaaa: aaaa.data };
      } catch {
        throw new Error('DNS exchange failed.');
      } finally {
        clearTimeout(timer);
        stop.abort();
      }
    };
    return ok(Object.freeze({ resolve }));
  } catch {
    return deny('INVALID_ATTEMPT_POLICY');
  }
}
