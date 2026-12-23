# F02.07 media routing

This implements the routing portion of [ADR-006](../adr/ADR-006-URL-AND-SCOPED-PORT-CONTRACTS.md) and keeps [ADR-007](../adr/ADR-007-NETWORK-DESTINATION-SECURITY.md) in force on every network attempt. The public core factory accepts an immutable registry snapshot and trusted routing configuration. Application code supplies operation-specific inspection callbacks. User input supplies only a URL.

## Dispatch order

| Input after URL analysis | Result | Permitted work |
| --- | --- | --- |
| Invalid URL or local namespace | Typed rejection | No resolver or inspector |
| Registered hostname | Registry winner or terminal registry error | Only the selected site's callback |
| Registered short-link origin and exact enabled resource | Bounded redirect resolution | GET approved provider URLs only, then hand off to a permitted registered site |
| Unregistered hostname with exact direct rule | Direct inspection callback | Only explicitly allowed resources under a direct-inspection scope |
| Any other input | Unsupported source | No network work |

The router checks site ownership before direct inspection, even when both tables contain the same URL. Disabled, maintenance, ambiguous, unsupported and failed site selections cannot trigger a generic or direct retry. A filename suffix confers no permission.

## Policy and lifetime

- Supply a positive safe integer revision. Each list accepts up to 256 entries. The implementation copies own data fields and rejects extra keys, accessors, sparse arrays, noncanonical origins, fragments in configured resources and conflicting provider ownership. Exact absolute resources preserve query ordering and encoding. This conservative first implementation uses finite lists.
- Keep one registry snapshot and policy revision throughout dispatch. A provider has a distinct hostname, enabled flag, approved resources, next provider origins and final origin/extractor-ID pairs. The chain may only narrow what previous providers allowed.
- The resolver supports 301, 302, 303, 307 and 308 with a single valid Location. Resolve relative references against the current URL, reject HTTPS downgrades and check normalized fragment-free identities for repeats. Allow at most five redirects including the site handoff, sharing ten seconds or the shorter operation deadline. Discard the provider body. Revoke provider authority before invoking the site callback.
- Trusted composition binds a fresh attempt authority to each role and operation. The engine-private short-link adapter shares one header budget across reads. The general HTTP adapter rejects short-link use. Site-page and direct-inspection requests need a matching route guard before DNS on the initial request and each redirect. Every request still requires an independent method/resource grant, address validation and peer checks.
- A site guard permits only a current registry selection with the same extractor ID. A direct guard requires an unregistered site hostname and an exact direct resource. Guards expire after the callback, abort or deadline. The [F02.08 router](F02-INTEGRATION-REVIEW.md) bounds final callback waits and revokes attached HTTP authorities on exit. Adapters must clean up their other in-flight work. No production composition or browser adapter is installed here.

## Verification boundary

Cases UDM-R1-F02-ROUTE-001 through 026 use the real in-memory registry and controlled ports in `packages/extractors/test/routing.test.mts`. Cases 027 through 032 use a controlled directory, real routing guards and local sockets in `packages/network-engine/test/http-transport.test.mts`. The socket fixture substitutes loopback coordinates only after a scoped attempt is consumed. It counts lookups and requests to detect unauthorized follow-up I/O.

The tests cover the integrated fallback exclusions in F2-ROUTE-002, F2-ROUTE-003–005 and provider handling in F2-URL-006. The implementation supplies dispatch and redirect checks. Actual media validation, transfer and local save remain F04 work. Live site certification and browser isolation remain F05 work. Production resolver provenance, IPv6 qualification and deployment egress isolation remain open under F2-NET-012. See [transport limitations](F02-TRANSPORT.md).

## Evidence on 2026-12-23 IST

[Implementation commit](https://github.com/yashwantkr002/UDM/commit/67f333c0520fb70733f90396d63458ac71bd9df2) and [Foundation CI 51235587755](https://github.com/yashwantkr002/UDM/actions/runs/51235587755) cover 15 test files. The workflow verified workspace links, lint and formatting, traceability, build, type and export contracts, architecture checks, coverage controls, per-file floors, dependency audit and clean working tree.

| Job | ID | Compiled tests | Source tests | Per-file coverage |
| --- | --- | --- | --- | --- |
| [Foundation (ubuntu-24.04)](https://github.com/yashwantkr002/UDM/actions/runs/51235587755/job/158259287956) | 158259287956 | 223/223 | 223/223 | Passed |
| [Foundation (windows-2025)](https://github.com/yashwantkr002/UDM/actions/runs/51235587755/job/158259288599) | 158259288599 | 223/223 | 223/223 | Passed |

The retained summaries follow ADR-004. Artifact IDs are 17622915327 and 17622591184. The regression catalog links to this implementation run. The subsequent evidence commit receives its own CI run on PR #2.
