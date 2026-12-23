import assert from 'node:assert/strict';
import { createAttemptAuthority } from '../dist/attempt-authority.js';
import { createHttpTransport, createShortLinkPort } from '../dist/http-transport.js';

function value(result) {
  assert.equal(result.ok, true, result.error?.code);
  return result.value;
}

// Test-only composition. No input URL can select this endpoint. Keep exact policy,
// DNS answer validation and one-use grants before substituting the loopback peer.
export function controlledTransport(port, operation, resolver, grants, signals) {
  function bind(purpose, resources) {
    const authority = value(
      createAttemptAuthority(
        { purpose, resources, routeId: 'fixture', revision: 'r1', maxAttempts: 4 },
        operation.operation,
        operation.signal,
        operation.clock,
        { deploymentDenyCidrs: [], acquisitionTimeoutMs: 2000 },
        resolver,
      ),
    );
    signals.push(authority.signal);
    return {
      ...authority,
      consume(...args) {
        const consumed = authority.consume(...args);
        if (!consumed.ok) return consumed;
        grants.push(purpose);
        const { request } = consumed.value;
        const url = { ...request.url, effectivePort: port };
        return {
          ok: true,
          value: { ...consumed.value, peer: '127.0.0.1', request: { ...request, url } },
        };
      },
    };
  }

  return {
    provider(resources) {
      return value(createShortLinkPort(bind('short-link', resources), 4096));
    },
    inspect(guard, resources) {
      const authority = bind(guard.purpose, resources);
      const limits = { maxHeaderBytes: 4096, maxBodyBytes: 2048 };
      const network = value(createHttpTransport(authority, guard.purpose, limits, guard));
      return { network, revoke: authority.revoke };
    },
  };
}
