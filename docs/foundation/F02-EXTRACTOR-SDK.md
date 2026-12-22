# F02.05 Extractor SDK

[ADR-006](../adr/ADR-006-URL-AND-SCOPED-PORT-CONTRACTS.md) and [ADR-007](../adr/ADR-007-NETWORK-DESTINATION-SECURITY.md) govern this scope. The controlled examples use injected test doubles. They establish the portable interface and its guards. Live site compatibility, browser isolation, production network access and media transfer require separate evidence.

## Integration order

1. Trusted registration code calls `defineExtractor(metadata, strategies)` from `@udm/extractor-sdk`. It checks compatibility, snapshots metadata and captures the declared handlers. A rejected definition must not be activated.
2. The future registry checks hostname ownership and selects a registered extractor under a single policy snapshot. The SDK matcher accepts one exact normalized hostname from the declared list, one literal path prefix ending in a slash, and a single identifier segment. It does no I/O and ignores query data for matching. Query-based resource selection and more complex site-specific matchers require further contracts. Unsupported paths cannot fall through to a generic route.
3. Trusted composition constructs a fresh `ExtractionScope` from `@udm/core` for the selected extractor ID, fragment-free request URL and strategy. The injected network adapter must already enforce the operation, exact destinations, byte limits and security policy. The SDK cannot mint a connection grant. The scope is single-use. The extractor gets a frozen context and a re-parsed URL with its signed query intact.
4. `extract(request, scope)` executes exactly the selected handler. The boundary validates and copies the result before use. Errors carry fixed codes and messages. No automatic retry or strategy fallback occurs. The output is sensitive backend data. Never log it, expose it in an API or treat its URLs as authorization to connect.

## Current implementation choices

- The internal contract revision is `1.0.0`, independently of the private workspace version `0.0.0`. The compatibility interval includes `min` and excludes `maxExclusive`. Accept stable three-part numeric versions with one to six digits per component and no leading zeros. Other range syntax, build tags and prereleases are unsupported.
- Each definition has 1–64 exact canonical DNS names, a stable ID and six explicit capability flags. Static and dynamic handlers can coexist. Registration rejects missing or undeclared handlers. The registry must enforce ID uniqueness across definitions in F02.06.
- A single observation has 1–256 unique format IDs. Direct sources carry a URL. HLS and DASH sources carry a manifest URL and require matching capability declarations. Optional dimensions, frame rate and other fields stay absent when unknown. Neither the presence of a field nor its numeric validity proves that a site offered the corresponding quality. Site certification must compare observed formats to controlled fixtures. F04 owns normalization, expiry checks at use, pairing, download options and transfer.
- Only GET and HEAD are admitted. The scoped projection forwards the canonical request and returns status and the adapter's bounded bytes. The adapter owns resource authorization and cleanup. Logging accepts two fixed lifecycle labels. Error causes, upstream text and raw browser handles do not cross the port.
- A dynamic strategy needs an injected browser port. Static strategies cannot acquire a session. The callback can navigate to a candidate URL and wait on a named readiness condition. The adapter must map that identifier to vetted code. A lease expires on callback exit, abort or deadline. Only one callback can own the port at a time. Closing the scope releases a waiting callback even if the strategy promise never settles.
- Composition must provide a clock, signal, absolute operation deadline and synchronous revocation hook. The hook must invalidate underlying permissions and initiate cleanup. The SDK rejects waits beyond the host timer range and suppresses late results. It cannot interrupt synchronous uncooperative JavaScript or prove browser process disposal. F05 requires separate job isolation, quotas, cancellation and egress tests.

## Verification

From the feature branch, use the pinned toolchain and run `npm ci` to create the new workspace link. Run `npm run types:verify`, `npm run architecture:verify`, `npm run test:unit`, `npm run coverage:verify` and `npm run traceability:verify`.

| Catalog suffix | Evidence scope |
|---|---|
| SDK-001–006 | Immutable metadata, version bounds, pure matching, scope and strategy |
| SDK-007–011 | Source validation, no default qualities, typed failures and redaction |
| SDK-012–018 | Required dependencies, cancellation, deadlines, replay, bounded adapter projection |
| SDK-019–024 | Fake browser leases, readiness, cleanup, revocation and late completions |

The architecture checks exercise undeclared platform, browser, transport, deep and reverse imports. These static checks do not enforce OS isolation. Both the SDK and network engine depend only on public core and contracts interfaces.

## Execution evidence

2026-12-22 (F02.05 controlled SDK evidence). [CI 51086216448](https://github.com/yashwantkr002/UDM/actions/runs/51086216448) for branch commit `1965b5dd888808aecd9afc47182e9433afa1d206` passed Ubuntu 24.04 job 157743990446 and Windows 2025 job 157743991146. Each ran 167 tests in 13 files and repeated them for source coverage. Promoted only UDM-R1-F02-SDK-001–024. The catalog now has 715 cases, 175 passed-scoped and 540 planned. All 286 original decisions and 530 planned AR/VER pairs remain unchanged. The new private SDK depends only on public core and contracts. Matching is declarative, the SDK range is half-open and output validation preserves only reported format data. Tests used fake ports. Live sites, browser isolation and production egress remain unverified. F02.06 owns registry selection and cross-definition ID uniqueness. PR #2 remains draft.

Both jobs exercised the temporary PR merge commit `51338b8e563fc5de415d6a8f5d7e639e7f55f225`. Aggregate source coverage on each runner was 922/927 lines, 1075/1101 statements, 153/154 functions and 783/808 branches. Both passed the per-file floors, coverage controls, workspace, build, public type and export, architecture, lint, traceability, dependency audit and clean-tree checks. Coverage artifact IDs were 17557243800 for Ubuntu and 17559082308 for Windows. The first two candidates needed test variable annotations and pinned formatting. A separate malformed-input check after run 51085690456 found a cleanup gap. SDK-016 now verifies that null, missing and incomplete request objects cause one revocation and cannot reuse the scope. SDK-011 also exercises the cancellation, deadline and browser failure codes. All coverage thresholds remain unchanged.
