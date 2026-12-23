# F02.04 controlled transport qualification

The adapter modules are private to network-engine. No app exposes them. Real sockets use only loopback during the controlled tests. The feature remains unavailable to production until the deployment gates in ADR-007 have evidence.

## Scope and ownership

Trusted composition supplies one numeric DNS infrastructure endpoint, explicit budgets, a fixed purpose, exact resource permissions and the deployment deny CIDRs. The resolver receives just a canonical absolute DNS name and a cancellation signal from the attempt authority. No caller-selected resolver, custom CA, proxy, socket, headers, body or redirect mode is available. The scoped transport returns a bounded byte array with status and optional content type. No signed URL, redirect target, response headers, address or underlying error is included in failures. The implementation is for small inspections. Bulk download streaming remains in F04.

## DNS boundaries

- Two new DNS-over-TCP exchanges per acquisition, matched ID, question, QTYPE and class, exact framing, complete answer validation and cancellation of pending sibling sockets on failure. Explicit timeout up to 30 seconds under the shorter acquisition and operation budgets.
- Conservative wire subset with 16 KiB per reply, up to eight ordered in-message aliases, only completed prior label boundaries as compression targets, no extra sections, same chain for both families. Authority still enforces 256 raw and 64 distinct address caps across families.
- Only a negative reply with AA set, matching enclosing SOA, NOERROR and no alias is accepted as NODATA. Negative responses from normal recursive servers without AA fail closed. The authority bit is a protocol assertion. It cannot authenticate the server or validate DNSSEC. The configured endpoint and its protected network path, fresh-answer behavior, zone authority, caching and alias processing require separate deployment verification. No system or public resolver is selected by default.
- The current transport admits IPv4 only. Any positive AAAA answer prevents a grant. The resulting compatibility limitation is deliberate under ADR-007. Negative responses following an alias also fail closed.

## HTTP and TLS boundaries

- One fresh numeric IPv4 connection per consumed grant. Compare the actual address including mapped IPv4 and exact port before application data. HTTPS also requires certificate verification for the original hostname and matching peer after the handshake. Only a verified socket reaches the HTTP parser through createConnection. No pooling or retry.
- Fixed GET/HEAD, original Host, identity encoding, Connection close. Explicit maximum header bytes counted over the chain and maximum buffered response body, with hard ceilings of 65,536 and 8,388,608 bytes respectively. No decoded compression, upgrades, interim responses or trailers. Metadata is untrusted. Redirect bodies are immediately disposed.
- An inspection has one 10-second ceiling covering all phases and hops under any shorter operation deadline. Expiry revokes that scope. Composition should allocate a dedicated scope for each inspection. A redirect repeats exact authorization, fresh resolution and a new one-use grant. Reject HTTPS downgrade, loops, six followed hops, duplicate/malformed Location and non-approved status codes. Only already scoped resources can be fetched. No short-link handling or route selection in this adapter. Trusted registry policy must prevent site ownership changes before enabling real routes.
- Signed source data is backend-only. No public root export or deployment switch. Future F02.06/07 must verify route ownership and provider-to-site stopping. Actual deployment isolation, scoped DNS dependency access and deny controls remain unverified.

## Evidence and reproduction

Run npm run architecture:verify, npm run test:unit, npm run coverage:verify and npm run traceability:verify after a pinned clean installation. The TLS tests use the openssl CLI to generate a throwaway certificate under the operating system temporary directory, restore the test thread's CA list and remove generated files. No test trust material is included in production source.

The DNS tests operate a TCP fixture with crafted protocol replies and exercise real policy admission. HTTP tests keep the real authority checks and substitute only the final dial coordinates after successful consumption in the fixture. A separate peer mismatch test overrides the observed port on a real client socket and checks that the server sees zero bytes. These two fixture layers do not prove a real externally reachable service, deployment isolation, or a successful public end-to-end transfer.

References: [RFC 1035](https://www.rfc-editor.org/rfc/rfc1035), [RFC 2308](https://www.rfc-editor.org/rfc/rfc2308), [Node net](https://nodejs.org/api/net.html), [Node TLS](https://nodejs.org/api/tls.html), [Node HTTP](https://nodejs.org/api/http.html).

### Windows test setup

From the repository root, run `npm run test:unit` and `npm run coverage:verify`. The TLS fixture asks `git.exe --exec-path` for the installed Git location and checks the bundled `bin/openssl.exe` under the Git runtime prefix and then the sibling `usr` directory. It uses that absolute path only for generating disposable test certificates. If neither exists, or on other operating systems, the fixture uses `openssl` on PATH. An interactive `openssl version` can still fail even when the Windows tests pass.

If the fixture reports a missing executable, check that a full Git for Windows installation is on PATH or supply a standalone OpenSSL CLI with `req -addext` support. No system PATH change, TLS verification override, persistent certificate or new npm package is required when Git provides the executable.

## Pinned execution

2026-12-22 (F02.04 controlled evidence). [Foundation CI 51079757339](https://github.com/yashwantkr002/UDM/actions/runs/51079757339) for PR head `aecfb31585836933ecc81b263862fd38cf0188dd` passed Ubuntu 24.04 x64 job 157721551094 and Windows 2025 x64 job 157721552011. Each runner passed 143/143 tests in 12 files against compiled modules and repeated them for source coverage. All per-file floors passed. Promoted only UDM-R1-F02-WIRE-001–010 and UDM-R1-F02-HTTP-001–018. The catalog now holds 691 cases, 151 passed-scoped and 540 planned. All 286 baseline decisions and 530 planned AR/VER records are unchanged. The tests cover controlled DNS, numeric TCP and TLS, bounded HTTP inspections, redirects and cancellation. Registry-dependent short-link handoff, production DNS trust and independent egress isolation remain open. F02.05 Extractor SDK is next. PR #2 stays draft.

Both jobs tested the temporary PR merge commit `d9f419d5caa9f7463453ecf3bcb90750440da182` against base `bcc595e0bd818ef22b263f4e09363b770c291cd0`. Main remains unchanged. Coverage totals on each runner were 699/704 lines, 827/852 statements, 106/107 functions and 581/605 branches. Coverage summary artifact IDs were 17555409722 for Ubuntu and 17555043893 for Windows. The run also passed the workspace, build, type, architecture, export, lint, format, traceability, coverage-control, dependency audit and clean-tree checks.

Earlier candidate runs 51078427872 and 51078678730 caught a callback lint error and formatting differences. Run 51078891511 passed the tests but measured 125/139 statements in http-exchange.ts, below the 90% floor. HTTP-018 now checks synchronous invalid-port failure and revocation immediately after consumption. HTTP-012 checks cancellation during a pending TCP connect, after the TLS client starts the handshake, and during HTTP reads. The final measurement for http-exchange.ts was 127/139 statements (91.36%). No thresholds were lowered.

- WIRE-001–010 exercise the resolver subset over controlled TCP, including denial paths. Resolver identity and freshness on a deployed network remain unverified.
- HTTP-001–006 cover request limits, exact request identity, peer comparison, denial before HTTP bytes and TLS identity checks.
- HTTP-007–010 cover in-scope redirects and denial paths. F2-URL-006 still requires a real registry decision at the short-link boundary.
- HTTP-011–018 cover resource limits, framing, cancellation, timeouts and failed grants. F2-NET-011 evidence applies only to the current workspaces. SDK and extractor boundary checks must expand as those packages appear.
