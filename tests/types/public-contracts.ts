import { err, foundationFailure, ok, type FoundationFailure, type Result } from '@udm/contracts';
import {
  analyzeUrl,
  createMediaRouter,
  type InspectionPorts,
  type ShortLinkPort,
  type RouteGuard,
  type RoutingPolicy,
  DEFAULT_URL_INPUT_POLICY,
  OperationContextFactory,
  parseOperationConfig,
  readUtcTimestamp,
  type AnalyzedUrl,
  type Clock,
  type ClockError,
  type IdGenerator,
  type OperationConfig,
  type OperationContext,
  type UrlFailure,
  type UrlInputPolicy,
} from '@udm/core';
import {
  createAddressPolicy,
  type AddressCandidate,
  type AddressPolicy,
  type NetworkPolicyFailure,
} from '@udm/network-engine';

export const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
export const timestamp: Result<string, ClockError> = readUtcTimestamp(clock);

export function unwrap(result: Result<number, string>): number | string {
  return result.ok ? result.value : result.error;
}
export const valid: Result<number, string> = ok(42);
export const invalid: Result<number, string> = err('example');

// @ts-expect-error Wrong success value type must be rejected.
export const wrongResult: Result<number, string> = ok('42');

// @ts-expect-error A clock adapter must return a Date.
export const wrongClock: Clock = { now: () => '2026-01-01' };

// @ts-expect-error Optional properties cannot be explicitly undefined.
export const wrongOptional: { value?: string } = { value: undefined };

export const numbers: number[] = [];
// @ts-expect-error Indexed access can be undefined.
export const unchecked: number = numbers[0];

// @ts-expect-error Node globals must not leak into shared package compilation.
export const nodeGlobal = process;
// @ts-expect-error DOM globals must not leak into shared package compilation.
export const browserGlobal = window;

// @ts-expect-error Only the public package root is exported.
import type { Result as HiddenResult } from '@udm/contracts/src/result.js';
export type ForbiddenContractImport = HiddenResult;

// @ts-expect-error Core internal files are not public entrypoints.
import type { Clock as HiddenClock } from '@udm/core/dist/clock.js';
export type ForbiddenCoreImport = HiddenClock;

export const config: Result<
  OperationConfig,
  FoundationFailure<'INVALID_OPERATION_CONFIG'>
> = parseOperationConfig({ timeoutMs: 100 });
export const ids: IdGenerator = { next: () => '12345678-1234-4abc-8abc-123456789abc' };
export const factory: Result<
  OperationContextFactory,
  FoundationFailure<'INVALID_OPERATION_CONFIG'>
> = OperationContextFactory.create({ timeoutMs: 100 }, clock, ids);
export const failure: FoundationFailure<'INVALID_OPERATION_CONFIG'> = foundationFailure(
  'INVALID_OPERATION_CONFIG',
);

// @ts-expect-error Arbitrary error codes are not foundation error codes.
export const badFailure = foundationFailure('RAW_UPSTREAM_ERROR');
// @ts-expect-error Identifier adapters must return a string.
export const badIds: IdGenerator = { next: () => 42 };
// @ts-expect-error Creation must go through configuration validation.
export const bypass = new OperationContextFactory(clock, ids, { timeoutMs: 0 });

export function readonlyContracts(
  config: OperationConfig,
  context: OperationContext,
  failure: FoundationFailure,
) {
  // @ts-expect-error The validated configuration is readonly.
  config.timeoutMs = 0;
  // @ts-expect-error Internal operation context is readonly.
  context.deadlineAt = '';
  // @ts-expect-error Failure codes are readonly.
  failure.code = 'INVALID_CLOCK_READING';
  // @ts-expect-error Raw causes are intentionally excluded.
  return failure.cause;
}

export const analyzed: Result<AnalyzedUrl, UrlFailure> = analyzeUrl(
  'https://media.example/video?token=value',
  DEFAULT_URL_INPUT_POLICY,
);
export function readonlyUrlContracts(
  url: AnalyzedUrl,
  policy: UrlInputPolicy,
  failure: UrlFailure,
) {
  // @ts-expect-error The normalized hostname is readonly.
  url.hostname = 'other.example';
  // @ts-expect-error No mutable URL or network grant is part of analyzed data.
  url.grant;
  // @ts-expect-error The policy is readonly.
  policy.maxInputLength = 10;
  // @ts-expect-error Errors must not contain raw input.
  return failure.input;
}
// @ts-expect-error Core URL analyzer is not available through a deep import.
import type { AnalyzedUrl as HiddenUrl } from '@udm/core/dist/url-analyzer.js';
export type ForbiddenUrlImport = HiddenUrl;

export const addressPolicy: Result<AddressPolicy, NetworkPolicyFailure> = createAddressPolicy([]);
export function readonlyAddressCandidate(candidate: AddressCandidate) {
  // @ts-expect-error Numeric classification data is readonly.
  candidate.address = '127.0.0.1';
  // @ts-expect-error Classification data does not expose connection authorization.
  return candidate.grant;
}
// @ts-expect-error Internal engine validators are not exported as a deep import.
import type { NumericAddress as HiddenAddress } from '@udm/network-engine/dist/ip-address.js';
export type ForbiddenAddressImport = HiddenAddress;

import type { BrowserSession, ExtractionContext } from '@udm/core';
import type { ExtractionStrategy, MediaSource, SiteExtractor } from '@udm/extractor-sdk';

export const exampleStrategy: ExtractionStrategy = async (request, context) => {
  const response = await context.network.request({
    method: 'GET',
    requestUrl: request.url.requestUrl,
  });
  if (!response.ok) return response;
  return err({ code: 'UNSUPPORTED_SOURCE', message: 'Unsupported.', retryable: false });
};

export function sdkBoundaries(
  sdk: SiteExtractor,
  context: ExtractionContext,
  page: BrowserSession,
) {
  // @ts-expect-error Immutable metadata.
  sdk.metadata.id = 'renamed';
  // @ts-expect-error No ambient credentials or arbitrary headers.
  context.network.request({ method: 'GET', requestUrl: '', headers: {} });
  // @ts-expect-error No write methods.
  context.network.request({ method: 'POST', requestUrl: '' });
  // @ts-expect-error No raw browser evaluation.
  page.evaluate('alert(1)');
  // @ts-expect-error Context exposes no engine grants.
  return context.grant;
}
// @ts-expect-error HLS requires a manifest.
export const invalidManifest: MediaSource = { type: 'hls', url: 'x' };

import type {
  RegistryConfig,
  RegistryManager,
  RegistryReader,
  RegistrySnapshot,
  SiteSelection,
} from '@udm/extractors';

export function registryBoundaries(
  reader: RegistryReader,
  manager: RegistryManager,
  snapshot: RegistrySnapshot,
  selection: SiteSelection,
  config: RegistryConfig,
) {
  // @ts-expect-error Readers cannot replace configuration.
  reader.replace(config);
  // @ts-expect-error Management cannot use the read interface.
  manager.snapshot();
  // @ts-expect-error The captured view cannot be revised.
  snapshot.revision = 2;
  // @ts-expect-error Registry expects an analyzed URL.
  snapshot.resolve('https://site.example/watch/id');
  // @ts-expect-error A matched resource ID is immutable.
  selection.match.resourceId = 'other';
  // @ts-expect-error Runtime health is independent of administrative status.
  manager.replace({ revision: 2, entries: [{ extractorId: 'x', priority: 1, status: 'healthy' }] });
  return reader.snapshot().revision;
}

export function dispatchContract(
  snapshot: RegistrySnapshot,
  policy: RoutingPolicy,
  ports: InspectionPorts<SiteSelection, string>,
) {
  const router = createMediaRouter(snapshot, policy);
  if (!router.ok) return router;
  return router.value.dispatch('https://media.example/watch/video', ports);
}

export function restrictedRouting(guard: RouteGuard, port: ShortLinkPort) {
  // @ts-expect-error The selected role is immutable.
  guard.purpose = 'site-page';
  // @ts-expect-error The short-link reader accepts no header or method overrides.
  return port.read('https://go.example/id', { method: 'POST' });
}
