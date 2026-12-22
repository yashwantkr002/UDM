# F02.01 — Routing and security design acceptance

Status: APPROVED / LOCKED, 2026-12-22 IST. F01 accepted on protected main at `bcc595e0bd818ef22b263f4e09363b770c291cd0`, merged PR #1; [post-merge CI 51019056878](https://github.com/yashwantkr002/UDM/actions/runs/51019056878) passed both pinned runners. Owner approved CR-002/007 and all F02-AD-001–012. F02.02 pure synchronous URL Analyzer implemented and scoped technical verification passed; F02.03 pending.

## Approved design scope

- [ADR-006 CR-002](../adr/ADR-006-URL-AND-SCOPED-PORT-CONTRACTS.md): F02-AD-001–006.
- [ADR-007 CR-007](../adr/ADR-007-NETWORK-DESTINATION-SECURITY.md): F02-AD-007–012.
- Reviewed F02-applicable LLD-002/003/004/005 and LLD-013 rule groups against original wording, with future Browser Engine aspects intentionally phase-gated. Specific decisions below refer to existing rule IDs; this is proposed concrete fixture planning, not historical provenance and not a rule verification promotion.

## Concrete acceptance scenarios (F02.02 scoped cases executed; other scenarios planned)

These IDs are new planning identifiers for this proposal; before dependent implementation, adopt appropriate stable concrete catalog entries under ADR-003 with authoritative VER mappings, test source, evidence/status and verifier reviewed. No historical or original AR/VER IDs repurposed. "Unit" means deterministic controlled inputs/fakes, not a real network proof. For a rejected input/route assert no resolver/dialer/inspector call; for address denial assert no transport, and for peer mismatch assert no request bytes written. All failures sanitized/no raw URL or secrets.

| Case | Rules (selected) | Layer | Fixture / exact expected outcome |
|---|---|---|---|
| F2-URL-001 | AR-054/055/056/070 | Unit | One valid absolute HTTP(S), invalid/string type, max boundary 8192 vs 8193, unsupported scheme/relative URL; deterministic parsed result or typed rejection; no I/O. |
| F2-URL-002 | AR-057/067/072/387 | Unit | Credentials/empty userinfo, literal whitespace/control/backslash, malformed escapes, invalid authority; reject/no sensitive echo. |
| F2-URL-003 | AR-058/059/060/061/069 | Unit | Case/default port and host IDNA normalize; signed resource fixture with repeated query keys, encoded delimiters and empty query preserved byte-for-byte; no www rewrite or reorder. |
| F2-URL-004 | AR-058/059/069 | Unit | Absolute ambiguous dot-segment or serializer-rewritten resource rejected; no silent canonical mutation. Fragment excluded from wire URL and grants; analyzed immutable primitives. |
| F2-URL-005 | AR-055/059/067/384–387 | Unit | Non-default effective port, raw IP representations, terminal dot/single label rejected; analyzer performs no DNS/send. Unapproved otherwise syntactically valid host denial is a separate F2-NET-001/F2-ROUTE gate. |
| F2-URL-006 | AR-063/064/065/071 | Unit | Authorized provider chain reaches permitted registered site, ≤5 redirects and one 10s deadline, repeated URL and sixth hop fail, relative Location resolved safely, malformed/missing Location, downgrade, cancellation fail; no unauthorized next fetch. |
| F2-ROUTE-001 | AR-029/039–044/048/049 | Unit/contract | Exact hostname and deterministic path/priority registry; no cross-extractor or network work during matching; equal-priority ambiguity rejection. |
| F2-ROUTE-002 | AR-003/045/046/053/066 | Unit/contract | Site-host unsupported path, disabled/maintenance, SDK incompatibility or extractor failure never calls direct inspector; health separate from enablement. |
| F2-ROUTE-003 | AR-003/009/031/066 | Unit/contract | Configured direct origin+resource route admitted; media-looking unknown URL and ordinary webpage rejected without I/O; registered host overrides direct policy. |
| F2-ROUTE-004 | AR-062–066/390 | Unit/contract | Explicit short provider enabled/path authorized, target permitted site checked before target send; unknown, overlapping activation, disabled site or direct target denied. |
| F2-ROUTE-005 | AR-003/064/066/391 | Unit/contract | Redirect cannot switch selected site to unrelated/direct route; direct policy only valid matching resources; media CDN allowed only via separately scoped exact resource policy. |
| F2-SDK-001 | AR-025–029/031/034–038 | Contract/architecture | Pure match, immutable metadata/version and scope binding; reject missing ports/malformed outcome, no raw Node port or browser implementation import; independent SDK certification later. |
| F2-NET-001 | AR-022/354/356/383–387 | Unit | Deny before DNS for unapproved origin, route, method or invalid URL. Exact allowlisted role still requires network eligibility. |
| F2-NET-002 | AR-067/386/388 | Unit | Reviewed IPv4+IPv6 classifier categorizes permitted normal public sample and all prohibited classes (private, loopback, link-local, multicast, shared, reserved, transition, mapped, unknown, deployment internal); unsupported family fails closed. |
| F2-NET-003 | AR-067/068/388 | Unit | DNS all A/AAAA checked, one family authoritative NODATA and other permitted accepted; mixed public+denied answers, empty, invalid, NXDOMAIN/timeout/SERVFAIL or over-cap deny without dialing. |
| F2-NET-004 | AR-068/389 | Unit | Selected approved peer only, resolver called once per attempt; forged or used/expired/revoked grant fails; no uncontrolled lookup or fallback; policy change can tighten but never expand. |
| F2-NET-005 | AR-068/389 | Unit + controlled socket | Fake and real-socket fixture verify numeric destination/port and actual remote identity before HTTP request bytes. Peer mismatch closes transport and writes zero authenticated request bytes. |
| F2-NET-006 | AR-068/389/391 | Controlled TLS | Correct trusted fixture cert for approved original hostname accepted, numeric dial with original authority/SNI, wrong name/untrusted certificate denied, no bypass flags; fixture trust root never in production. |
| F2-NET-007 | AR-064/068/390/391 | Unit/integration | Each redirect or retry runs new policy/resolution/connection, no implicit redirect/retry/reuse; denied target not contacted, original deadline/hop budget not reset. |
| F2-NET-008 | AR-035/036/071/355/391 | Unit/integration | Deadline/abort at DNS, connect, TLS, header/body stages disposes resources; deterministic typed outcome, no dangling handles or hidden retries. |
| F2-NET-009 | AR-031/035/036/391 | Unit/integration | Missing limits/unsupported method/headers/Host/proxy/credentials denied. Oversized response headers/body and unexpected content coding fail closed; stream consumed/closed within scope and budget, no buffering unbounded body. |
| F2-NET-010 | AR-038/072/418 | Unit | Signed query, credentials, raw response/exception and resolved address diagnostics never echoed by failure/log/path; fixed codes and safe identifiers only. |
| F2-NET-011 | AR-022/031/397/403 | Architecture | New packages no forbidden raw Node network, DNS, global fetch, subprocess/browser or deep imports/cycles from core/contracts/SDK/extractors; only composition roots wire network adapter. Script/fixture checks distinct from sandbox guarantees. |
| F2-NET-012 | AR-383–391/420 | Controlled integration / deployment | All permitted consumer purposes traverse shared port; isolated test fixture cannot become runtime policy exception; actual production egress deny and environment qualification required before production capability. |
| F2-BR-001 | AR-075/078–084/085/090/094 | Port contract (F02), actual F05 | Restricted callback handles expire on exit/abort/deadline; fresh context and deterministic engine cleanup, no raw Playwright; actual OS adapter and resource limits later. |
| F2-BR-002 | AR-087–089/095/392–396 | F05 isolation | Nonprivileged sandbox, no direct egress or service-worker/protocol bypass, redirect and subresource controls, isolated job state; verify blocked connections cannot leave sandbox. Browser unavailable until verified. |

Additional inputs, fixtures, exact source test names and mapping review required before each affected code batch. Include positive and negative tests; per-file coverage policy remains ADR-004; expand report roots/aliases and archive scope as packages admitted rather than hiding untested sources. Never promote AR-level status based solely on example scenarios. Actual transfer/media correctness and device local save remain F04 onward; real browser/site certification F05 onward.

## Approved incremental delivery

| Work item | Deliverable | Gate |
|---|---|---|
| F02.01 | ADR-006/007 approved and locked; fixture and package admission plan | COMPLETE — owner approved both CRs and 12 decisions |
| F02.02 | Pure URL analyzer + typed immutable contract, cancellation/deadline handling at async boundaries; tested source | PASS (scoped) — F2-URL-001–005; no network access, no Node import in portable core; async cancellation/deadline deferred to actual async boundaries |
| F02.03 | Network policy/ports, IP classification, DNS answer/attempt grants and resource policy | F2-NET-001–004; tests deny missing or ambiguous capability |
| F02.04 | Safe HTTP transport behind ports; controlled actual-socket/TLS tests, manual redirects, cancellation and bounded body | F2-NET-005–011 and F2-URL-006; no claim of production egress until environment proven |
| F02.05 | Extractor SDK contracts + compatibility, typed source output and restricted browser port, no raw infra | F2-SDK-001/F2-BR-001 port scope; later real browser implementation gated |
| F02.06 | Dedicated code registry/operational snapshot and matching | F2-ROUTE-001/002; no generic extractor |
| F02.07 | Explicit authorized direct routing + registered short-link orchestration | F2-ROUTE-003–005; no actual direct media transfer or arbitrary site extraction |
| F02.08 | Integrate current scope, compile/architecture/security tests, traceability/coverage and protected merge readiness | Windows/Linux CI and actual scope evidence. Unqualified runtime and feature claims remain blocked. |

The new PR is a draft branch from F01 main. Nothing is merged into protected main until review, approved design and applicable gates. Do not create all monorepo packages upfront. Staged versions/qualification remain ADR-002. API/public error schema and credentials remain CR-012/015/F03; browser egress architecture CR-019/F05.

2026-12-22 (F02.01 owner approval): CR-002 and CR-007 explicitly approved and locked as ADR-006 and ADR-007; F02-AD-001–012 locked as additive decisions. F02.01 design gate is complete; F02.02 pure URL Analyzer implementation authorized. 5 of 28 CRs design-approved, 23 design-open (15 P0, 8 P1). The 286 original LLD decisions and all 530 AR/VER pairs remain unchanged and planned; design approval is not implementation or security verification. Dependent network, routing, browser and production isolation gates remain. PR #2 remains draft on `feat/f02-routing-foundation`.

## F02.02 concrete catalog admission

`UDM-R1-F02-URL-001`–`019` expand F2-URL-001–005 in the versioned catalog. The test source will be `packages/core/test/url-analyzer.test.mts`. Scope is pure synchronous syntax and immutable resource identity; host permission, DNS, cancellation/deadline at actual async boundaries and redirects are not verified by these cases. Configurable input length is bounded by the approved 8192-code-unit maximum; reject malformed policy rather than defaulting it. Internal `fragment` holds the original suffix including `#` when present. Explicit decimal scheme-default ports normalize away; colon without digits is invalid. Portable core uses a module-local narrow WHATWG URL declaration rather than enabling Node/DOM ambient types; no runtime dependency is added. Platform runtime support must be qualified before admitting another engine host. All 19 cases planned pending exact pinned CI execution.

2026-12-22 (F02.02 pinned technical verification): [Foundation CI 51023814371](https://github.com/yashwantkr002/UDM/actions/runs/51023814371) at `bb657f2bd29325cbd4a90072d6352ca3b5cc959f` passed both Ubuntu 24.04 x64 (job 157530229237) and Windows 2025 x64 (job 157530228518). Both jobs: six unit suites, 57/57 tests including all 19 new URL Analyzer fixtures; strict build/type/public export and architecture checks, lint/format, traceability and negative cases, 10 coverage controls, audit (0 vulnerabilities reported) and clean status. Both source coverage runs executed the same 57 unit tests; URL analyzer measured 56/56 lines, 72/72 statements, 6/6 functions, 79/79 branches; aggregate 103/103 lines, 126/126 statements, 15/15 functions, 119/119 branches across six executable files + two forwarding barrels. Coverage artifact IDs Linux 17532412208, Windows 17532610841; 14-day retention to 2027-01-05. Prior runs 51023408152 (test fixture global name lint) and 51023603621 (format) failed and were corrected without disabling any gate. Mark only UDM-R1-F02-URL-001–019 passed-scoped with exact source/commit/run evidence. Catalog 605 entries: 540 planned, 65 historical scoped passes. All 286 original LLD decisions and 530 planned AR/VER pairs preserved. F02.02 pure syntax scope technically verified, F02.03 destination policy next; no network, route, cancellation at async boundaries, production egress or download capability verified. Evidence-record commit requires its own CI. PR #2 remains draft.
