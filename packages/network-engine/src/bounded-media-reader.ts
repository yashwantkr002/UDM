import { ok, type Result } from '@udm/contracts';
import { analyzeUrl, isLocalHostname, type OperationContext, type RouteGuard } from '@udm/core';
import { createAddressPolicy } from './address-policy.js';
import { createAttemptAuthority } from './attempt-authority.js';
import { createDnsResolver } from './dns-resolver.js';
import { createHttpTransport } from './http-transport.js';
import { deny, type NetworkPolicyFailure } from './network-failure.js';

export const BOUNDED_MEDIA_BYTES = 8_388_608;

interface ReaderConfig {
  readonly approvedUrls: readonly string[];
  readonly dnsAddress: string;
  readonly dnsPort: number;
  readonly deploymentDenyCidrs: readonly string[];
}

interface BoundedMediaResponse {
  readonly status: number;
  readonly contentType?: string;
  readonly body: Uint8Array;
}
interface BoundedMediaReader {
  read(
    url: string,
    operation: OperationContext,
    cancellation: unknown,
    guard?: RouteGuard,
  ): Promise<Result<BoundedMediaResponse, NetworkPolicyFailure>>;
}

/** Trusted local-preview composition only. No socket, resolver, or attempt grants escape. */
export function createBoundedMediaReader(
  config: ReaderConfig,
): Result<BoundedMediaReader, NetworkPolicyFailure> {
  const resolver = createDnsResolver({
    address: config.dnsAddress,
    port: config.dnsPort,
    timeoutMs: 4_000,
  });
  if (!resolver.ok) return resolver;
  const resolverPort = resolver.value;
  const ranges = [...config.deploymentDenyCidrs];
  const addresses = createAddressPolicy(ranges);
  if (!addresses.ok) return addresses;
  const resources = new Set<string>();
  if (config.approvedUrls.length > 64) return deny('POLICY_DENIED');
  for (const input of config.approvedUrls) {
    const result = analyzeUrl(input);
    if (
      !result.ok ||
      result.value.scheme !== 'https' ||
      result.value.fragment !== undefined ||
      result.value.requestUrl !== input ||
      isLocalHostname(result.value.hostname)
    )
      return deny('POLICY_DENIED');
    resources.add(input);
  }

  async function read(
    url: string,
    operation: OperationContext,
    cancellation: unknown,
    guard?: RouteGuard,
  ): Promise<Result<BoundedMediaResponse, NetworkPolicyFailure>> {
    if (!(cancellation instanceof AbortSignal)) return deny('INVALID_SCOPE');
    if (!resources.has(url)) return deny('POLICY_DENIED');
    const purpose = guard ? 'direct-inspection' : 'download';
    const authority = createAttemptAuthority(
      {
        routeId: 'preview-direct',
        revision: 'preview-v1',
        purpose,
        resources: [{ requestUrl: url, method: 'GET' }],
        maxAttempts: 1,
      },
      operation,
      cancellation,
      { now: () => new Date() },
      { deploymentDenyCidrs: ranges, acquisitionTimeoutMs: 4_000 },
      resolverPort,
    );
    if (!authority.ok) return authority;
    try {
      const transport = createHttpTransport(
        authority.value,
        purpose,
        { maxHeaderBytes: 16_384, maxBodyBytes: BOUNDED_MEDIA_BYTES },
        guard,
      );
      if (!transport.ok) return transport;
      return await transport.value.request({ method: 'GET', requestUrl: url });
    } finally {
      authority.value.revoke();
    }
  }
  return ok(Object.freeze({ read }));
}
