# ADR-001 — Explicit direct-media route
Status: APPROVED / LOCKED (design only). 2026-12-22 IST.
Related issue: CR-001. Approval: "Approve and lock CR-001: separate explicit policy-validated direct-media route, no generic extraction fallback."

## Decision
Retain dedicated per-site extractors and introduce a separate explicit, policy-validated direct-media inspection route. The URL analyzer performs validation; a routing use case makes an explicit selection, then dispatches to the registry/extractor or the direct-media inspector. Both produce standardized internal inspection/media-format contracts. Neither grants permission to download arbitrary resources. Policy and authorization remain server-side.

Routing semantics:
1. Invalid/policy-prohibited input: reject. No resource inspection.
2. Registered site hostname: site registry is authoritative. Resolve its URL pattern and operational state. Unsupported pattern, ambiguity, disabled registrations, incompatible SDK, extraction failure, or authorization denial must not trigger direct-media inspection or other fallback. Maintain the registered site's rules even if it serves a media-looking URL.
3. Separate direct-media route: only a URL qualifying for an explicitly configured direct-media origin/resource policy can enter the direct-media inspector. A file extension or content type by itself is not authorization. No generic page parsing, script execution, media discovery on unknown pages, or retry via an alternate route after rejection.
4. Any other URL: explicit unsupported-source failure. An unregistered webpage does not qualify merely because it is reachable.
5. A permitted direct source yields only actually observed, compatible media formats; no fictitious quality options or automatic transcode. No DRM/access-control bypass. The initial F04 vertical slice uses an original or authorized deterministic direct MP4 fixture in an isolated approved test environment.

This is a semantic route contract, not an approved new public endpoint, DTO field, error literal, or deployment topology. Exact discriminated schemas and error mapping are gated by CR-002/007/012. A policy-controlled redirect must not change a rejected or disabled source into a permitted direct-media route; revalidation and final route semantics are part of CR-002/007. Controlled test fixtures do not authorize unrestricted private-network production requests.

## Existing rule implications
Preserve all original decision and AR IDs:
- AR-003, AR-009: no generic extraction fallback; no DRM/access-control bypass.
- AR-022, AR-031, AR-032, AR-033: policy-controlled ports, validated output, actual quality options.
- AR-039–AR-045, AR-049, AR-053: registry owns site-specific matching, ambiguity and disabled failures; no extraction within registry.
- AR-054–AR-073: canonical URL validation and network policy remain mandatory. AR-066 final destination registry resolution applies to site-extractor route; explicitly permitted direct route uses its dedicated final-destination policy, never a generic registry miss fallback.
No AR identifier is renumbered or silently edited. Read this ADR together with the affected LLDs (003, 004, 005, 007, 013). The ADR clarifies scope, not a blanket exception to network or site policies.

## Alternatives rejected
- Arbitrary generic extractor after registry miss or extraction failure: contradicts per-site ownership and fail-closed behavior.
- Treat every URL with a media-looking suffix as direct media: not an authorization or content guarantee.
- Force direct media through a catch-all registry entry: obscures explicit policy boundary and failure semantics.

## Planned implementation/verification
F02: implement classification/policy contracts once CR-002 and CR-007 are approved and tested; include registry tests and explicit negative tests. F04 acceptance: authorized known fixture yields actual source metadata, transfer/verification and local delivery. Add contract assertions for supported enabled site, unsupported path, disabled site, ambiguous site, extraction error, direct allowed and denied URLs, webpage masquerading as media, redirect-policy failure, protected media and no fabricated renditions. Tests are planned; none were executed. Record actual source, commit and test evidence in TRACEABILITY-MATRIX.csv.
