# ADR-006 — URL identity, routing and scoped ports (CR-002)

Status: APPROVED / LOCKED — 2026-12-22 IST. Explicit project-owner approval of CR-002 and F02-AD-001–006. Additive design clarification; implementation and verification separately gated. Read with ADR-001, approved ADR-007, LLD-002/003/004/005/006/013. Browser adapter qualification remains F05/CR-019.

## Context

The existing LLD identifies modules, but does not define the difference between a syntactically analyzed URL, source authorization, and the destination actually connected to. A URL value alone must never confer network access. Direct media, registered short links and dedicated per-site extractors must have distinct authorization and routing decisions. No generic webpage extractor.

## Locked decisions

| ID | Decision |
|---|---|
| F02-AD-001 | One untrusted absolute HTTP(S) URL. Use WHATWG URL. Strict pre-parse input checks and exact resource preservation. |
| F02-AD-002 | Separate internal immutable analyzed URL data, operation-scoped policy context, and network-engine-owned one-attempt connection authorization. No client minting or serialization of grants. |
| F02-AD-003 | Routing admits registered site, registered short-link resolution, explicitly authorized direct media, or typed rejection. A registered-site outcome is authoritative, not a direct/alternate fallback. |
| F02-AD-004 | Redirect resolution is explicit, bounded, revalidated and role-scoped. Registered short links may lead only to explicitly designated site routes in the initial implementation. |
| F02-AD-005 | Application-owned SDK ports use constructor DI, explicit operation deadline/cancellation, internal redacted errors and bounded HTTP response ownership. No Node/Playwright types in portable contracts. |
| F02-AD-006 | BrowserPort has engine-owned, restricted session leases and fresh job context; actual adapter/egress isolation remains a separate F05 qualification. |

## URL identity (F02-AD-001)

- Accept exactly one non-empty string, max 8192 UTF-16 code units (locked precise interpretation of the 8192-char default); no base URL on pasted input. Rejection rather than hidden trimming for ASCII whitespace/control characters (including DEL), literal backslash or malformed percent escapes. UI may explicitly assist the user to correct a URL, never silently mutate the backend input.
- Reject non-http(s), missing authority, embedded userinfo (including empty username followed by @), percent-encoded authority, invalid DNS labels, single-label names, terminal DNS dot, IP literals including WHATWG-recognized alternative IPv4 spellings, and non-scheme-default effective ports. Require explicit `http://` or `https://` authority syntax. Host is WHATWG lowercase ASCII/IDNA result; exact equality against normalized configured hosts. Do not infer aliases, wildcard subdomains, www changes or registrable-domain identity. Reject a host if normalization cannot be made unambiguous.
- Preserve encoded resource path and query exactly as supplied, including encoded delimiters, case of percent escapes, order, repeated keys and empty query delimiter. Do not use URLSearchParams to reserialize, sort or strip parameters. The only allowed syntax-level changes to the network URL are scheme/host normalization, default-port removal and inserting / for absent path. For an absolute source, if WHATWG serialization changes path/query semantics or bytes (e.g. dot-segment collapsing, implicit escaping), reject rather than silently rewrite signed links. Existing extractor-specific canonicalization is allowed only as a new untrusted candidate through the same validation and scope checks. Fragment remains an internal optional navigation component; never sent in HTTP, used as network authorization, or logged. Browser hash-dependent extraction not implemented in F02.
- Result uses strings/primitives, deeply immutable where nested; never exposes a mutable WHATWG URL instance. Internal analyzed URL contains `requestUrl` (fragment-free), `scheme`, `hostname`, `effectivePort`, `origin`, `pathname`, exact query suffix (including ? if present) and optional internal fragment. Original URL/source query is sensitive; do not put it in telemetry or client/error DTOs. No DNS or connection proof is implied.

## Internal contract sketch (semantic shape, not code)

```text
AnalyzeUrl(input: string, inputPolicy)
    -> Result<AnalyzedUrl, UrlFailure>  // pure; no network
OperationScope
    = trusted operation context + route/purpose + immutable policy revision
      + cancellation + absolute budget + scoped authorized origin/resource rules
RouteResolver.resolve(analyzed, snapshot)
    -> SiteSelection | ShortLinkSelection | DirectSelection | Rejected
ShortLinkResolver.resolve(selection, scope)
    -> Result<AnalyzedUrl, UrlFailure>  // bounded, site selection checked again
NetworkPort.request(analyzed, method, requestOptions, scope)
    -> Result<ScopedResponse, NetworkFailure>
BrowserPort.withSession(scope, callback)
    -> Result<T, BrowserFailure>  // F05 adapter deferred
```

The portable analyzed-url value is not a token. A forged structural object cannot authorize I/O: network engine repeats authoritative syntax and route/resource validation before each send. Only engine-private runtime capability authorizes one validated numeric peer connection (ADR-007); never export it through SDK/public package roots, accept it through JSON, persist it, or use TS branding alone as the security boundary. Trusted composition root issues scope to a specific operation/purpose, not arbitrary mutable user config. Extractors cannot expand scope, create policy, obtain raw DNS/transport, or import implementation packages. Immutable registry and policy snapshots for the operation; current emergency revocation/effectively current policy may further deny and cancel but never expand authority in flight.

## Explicit route and redirect state machine (F02-AD-003/004)

1. Reject invalid input. With a single immutable registry/config snapshot, check exact registered site hostname/index before direct classification. Registered-site matching is pure, deterministic, priority-selected; unsupported path, disabled/maintenance, ambiguity, incompatible SDK, denied or extraction failure is final. No alternate route, even media-looking URL.
2. Registered short-link providers must explicitly own their hostname and approved path patterns. For initial design, provider host is disjoint from site host declarations (any overlap fail activation); provider configuration identifies allowed short-hop origins and eventual site IDs/hosts. Block arbitrary unregistered URLs before DNS or HTTP. Provider must be enabled; no indirect use of disabled sites.
3. Short-link resolution requests only authorized provider hops, manually examines redirect metadata and stops before requesting the first permitted registered site target. Resolve that target through the same site registry snapshot; if rejected, stop. A final unknown, direct-media or disabled/ambiguous target fails; provider terminal response that never reaches authorized site also fails. No generic short-link crawl or unbounded probing. GET with bounded headers and body disposed immediately for approved provider; no independent inspection side effects. Only supported redirect status 301/302/303/307/308 and one valid Location value. A redirect to another permitted provider must be explicitly authorized.
4. Separate DirectSelection only for unregistered site hostname qualifying for explicit configured direct origin AND approved resource policy (not suffix/MIME authorization). Site route always authoritative on overlap. Direct inspection later checks actual content/type and permission; Gated F04 transfer. Unknown unregistered page returns unsupported before any broad network request.
5. Any network consumer's redirect is a new candidate; approve the next destination for the original scope/purpose, validate every hop, block HTTPS-to-HTTP downgrade. Site navigation cannot transition to another site or direct route after selection; permitted same-extractor aliases need declaration. Media/CDN destinations are separately scoped resource roles, not a change of site ownership. Direct-media redirects must still satisfy explicit direct resource policy and not move into a registered-site route; fail closed otherwise.
6. Maximum five followed redirects, one overall 10-second redirect resolution deadline (locked defaults, inherited shorter operation deadline); repeated normalized fragment-free URL detects loop; relative references resolved using WHATWG against current validated URL, no lenient whitespace/backslash/userinfo. Standard relative path resolution is deliberate; do not reorder queries or accept a normalized absolute candidate that silently changes resource bytes. Apply same address/connection checks per hop; retries cannot reset security or operation budget. HTTP adapter does not auto-follow.

## Request/response and browser ownership (F02-AD-005/006)

- Initial NetworkPort permits GET and HEAD only, no caller body or generic fetch, arbitrary proxy/socket/headers/Host override. Purpose-specific credential-free request header allowlist; authorized credential refs and future write methods need later explicitly reviewed policy; custom user cookies/auth and access-control circumvention excluded. No ambient cookies or forwarding credentials on redirect. Headers, response byte limits, content coding handling, timeouts and stream lifecycle bound by trusted purpose/operation policy before send; reject missing configuration. Response returns only approved status/headers and bounded internal stream or explicit body consumption API with deterministic close; no raw response/socket. Header/body limits apply before buffering and across redirects. No response logged. Abort and deadline cover DNS, connection, TLS, header, body and cleanup. Exact retry budgets follow existing operation rules, no hidden retries. Source refs are backend-only.
- Pure core/domain services and ports depend on shared contracts only. Phase-gated package admissions: `@udm/core` owns use case/ports and immutable analysis; `@udm/network-engine` implements security/Node I/O; `@udm/extractor-sdk` exposes only scoped public interfaces; dedicated `@udm/extractors` cannot import engine internals; registry owns configuration snapshot (application ownership, no parsing/transport); later `@udm/browser-engine` implements BrowserPort, only composition root may assemble engines. Extend architecture positive and negative tests before adding packages; separate test layers, no backwards dependency from core/contracts.
- BrowserPort.withSession owns acquisition/session/page quotas (locked pool/session defaults) and cleanup even on thrown callback, abort, deadline, navigation failure or shutdown. Only a vetted extractor receives a narrow scoped page/navigation/readiness interface; no raw browser/page/context, unrestricted evaluate, transport, filesystem, browser credentials, arbitrary callback from user, or user-provided executable scripts. Navigation uses policy-scoped URL, readiness is extractor-specific with bounded waits; browser context fresh per job, no cross-job cookie/state, revoke handles on exit. Dynamic browser remains unavailable until F05 isolated egress proof in ADR-007/CR-019, exact Playwright tooling qualification and concrete browser fixtures. No network-idle default.

## Stable internal failure categories

`INVALID_INPUT`, `INVALID_URL`, `UNSUPPORTED_SCHEME`, `CREDENTIALS_FORBIDDEN`, `HOST_FORBIDDEN`, `PORT_FORBIDDEN`, `UNSUPPORTED_SOURCE`, `EXTRACTOR_DISABLED`, `EXTRACTOR_AMBIGUOUS`, `POLICY_DENIED`, `DNS_FAILED`, `DESTINATION_DENIED`, `PEER_MISMATCH`, `REDIRECT_FORBIDDEN`, `REDIRECT_LIMIT`, `REDIRECT_LOOP`, `DEADLINE_EXCEEDED`, `CANCELLED`, `NETWORK_FAILED`, `RESPONSE_LIMIT`, `BROWSER_UNAVAILABLE`. Specific codes mapped from module-owned typed errors; fixed sanitized messages, safe retryability only for explicitly classified transient errors within original scope/budget. Never retry policy, input, peer or authorization denial. No new public API contract/status codes until CR-012. Errors reflect no source URL, query, raw header values, resolved IP, credentials or exception causes.

## Verification

AR-003/009/022/029/031/034–038/039–053/054–073/075/078–090/094–095/383–399 apply within their actual scope. Concrete acceptance cases in [F02 design acceptance](../foundation/F02-DESIGN-ACCEPTANCE.md), expand into versioned catalog before dependent coding; execution evidence separately recorded. No original ID changes. No broad feature authorization.
