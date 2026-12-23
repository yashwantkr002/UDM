# ADR-013 — Versioned media, selection and immutable plans

**Proposed on 2026-12-23 IST. Owner approval pending.** Resolves CR-004 if approved. Refines LLD-007–009/011/012. The existing Extractor SDK remains the observation boundary. This ADR specifies persisted logical contracts, not a parser, FFmpeg integration or a public OpenAPI schema.

| ID | Proposed contract | Primary rules |
| --- | --- | --- |
| F03-AD-032 | Normalize observations into strict versioned item and format contracts with stable same-owner identity, explicit track roles and nullable unknown metadata. | AR-098–106, AR-115–122, AR-246–250 |
| F03-AD-033 | Represent exact, estimated and unknown size separately; distinguish transfer and output bytes. Never fabricate source metadata or silently transcode to unavailable quality. | AR-102–109, AR-119–122, AR-256–257 |
| F03-AD-034 | Persist discriminated single-source and paired options with verified same-item track compatibility and explicit output intent. | AR-104–114, AR-249–250, AR-256–257 |
| F03-AD-035 | Pin immutable download plan revisions to authorized selection, source identities, policy, capability revision, expiry and exact output spec. Publish only sanitized selection metadata. | AR-118–125, AR-130–136, AR-254–257, AR-377 |
| F03-AD-036 | Direct and segmented transfer descriptors are discriminated; segment order, ranges, timeline and locator references are explicit and bounded. Only qualified unencrypted completed/static VOD subsets are candidates. | AR-123–155, AR-383–391, AR-398–399 |
| F03-AD-037 | Processing plans use bounded typed operations and logical artifact references, with verified inputs/outputs and no arbitrary arguments or hidden conversion. | AR-156–191, AR-398–408 |
| F03-AD-038 | Version validators and canonical secret-free descriptor hashes; large segment descriptors use bounded protected artifacts, not inline secrets or arbitrary paths. | AR-124–129, AR-146–155, AR-254–257, AR-409–411 |
| F03-AD-039 | Reauthorize compatible plan refresh as an append-only revision, with durable generation change and no live-attempt hot swap or older-plan fallback. | AR-199–200, AR-214, AR-223–228, AR-258–261 |

## V1 logical types

All internal IDs are opaque server-assigned UUIDs, not URL strings or external provider IDs. Every record carries the applicable owner and schema version; external IDs are bounded observations separate from identity. Unknown fields, schema versions, incompatible discriminants or unsafe data fail validation. These are semantic field names to guide F03.04 and Group D, not approved physical column names or public DTOs.

| Contract / owner | Required logical data |
| --- | --- |
| MediaItemV1 (DB-005) | id, ownerId, inspectionId, resourceKind, externalMediaId (nullable), sanitized title/description/thumbnail ref, durationMs (nullable), schemaVersion |
| NormalizedMediaFormatV1 (DB-006) | id, ownerId, mediaId, externalFormatId (nullable), role video/audio/muxed, track descriptors, observed container, transport, sizeConfidence, expiry, protected source ref |
| SourceV1 (DB-007) | sourceId, owner/media/format, direct/hls/dash discriminator, protected locator/context, scoped identity evidence, upstream expiry (nullable), grant expiry, policy revision |
| SelectionOptionV1 (DB-008) | id, owner/inspection/media, selection kind, selected format identities, complete explicit output intent, processing requirement, transfer/output size confidence, expiry |
| DownloadPlanV1 (DB-009) | id, owner/job/inspection/option, schemaVersion=1, positive revision, intentHash, current authorization and capability revision, ordered distinct transfer inputs, outputSpec, immutable protected refs and descriptorHash |
| ProcessingPlanV1 (DB-018) | id, matching owner/job/download-plan id and revision, schemaVersion=1, ordered operations, outputSpec, descriptorHash |

At most one admitted video track and one admitted audio track per normalized format in the MVP. A muxed format represents both and transfers its physical source once. Each track includes stable internal identity, role, optional normalized codec, bitrate, language/default role as applicable, and verified compatibility/timeline group identity if known. Video width/height are positive observed dimensions or null. Observed frame rate is a positive rational (numerator/denominator) or null where an exact representation is unavailable; do not infer a broadcast fraction from a rounded decimal. Duration, bitrate and byte sizes requiring large integers use canonical decimal strings. Codec and container unknowns remain explicit null. Do not infer audio presence, resolution or codec from a filename. SDK observations are not proof of container bytes, range support or compatibility.

Size confidence is a discriminated union: exact(bytes, observed representation/verified bytes evidence), estimated(bytes, estimation method/version), unknown (no bytes). A transfer estimate includes the distinct selected inputs, never counts a muxed source twice. Output size is independent and unknown unless a justified estimate or verified equivalent exists. CR-006 must qualify actual measurement/estimation and pairing algorithms before release. Public format options expose observed qualities, confidence and necessary conversion indication, not signed URLs, headers, manifest locators, raw provider bodies or secret fingerprints.

## Options and selected output

| Kind | DB-008 relationship | Admission |
| --- | --- | --- |
| single_muxed | muxed video_format_id, audio_format_id null | One source, both selected tracks unless an explicit supported extraction intent selects one |
| single_video | video-only video_format_id, audio_format_id null | Explicit video-only output |
| single_audio | audio-only audio_format_id, video_format_id null | Explicit audio-only output |
| paired_av | video-only video_format_id and audio-only audio_format_id | Distinct source inputs, same owner/item and verified compatible timeline/adaptation and rendition group |

An explicit output spec fixes selected track roles/identities, intended container, known codec/dimension/frame rate constraints and approved profile/version, with unknown facts represented as null. Reject incompatible or unknown pairing, including mismatched items, timelines, adaptation groups or unsupported container/profile. Do not combine arbitrary provider streams even if resolutions match. Deduplicate only proved equivalent representations, keep deterministic ordering with stable tiebreakers, and expose actual available quality. Unsupported source features or profile capabilities deny selection, not substitute a different quality. Additional transcoded quality is not a source format. Keep protected refs internal and require active owner and policy on use.

## Transfer and processing descriptors

Transfer inputs carry normalized source/track IDs, protected locator references, source identity evidence, upstream/authorization expiry, transport discriminator and applicable policy revision.

- Direct: identity content encoding, expected content length decimal or null, strong validator evidence in protected context, independently proved range capability. Strong ETag is scoped to the same HTTP resource/representation, not sufficient to equate different origins or URLs. Across refreshed locators require an authorized stable extractor identity binding with representation proof or trusted content digest. Weak validators alone do not authorize resume. CR-008 defines final resume/verification strategy.
- Segmented: candidate HLS completed unencrypted VOD (ENDLIST) or static unencrypted DASH, only a supported manifest subset. No live, DRM, encrypted payload or access-restriction bypass. Each ordered descriptor has sequence/position, track reference, init/media role, optional explicit range offset and length, duration/timeline integer units and timescale, and protected locator ID; no arbitrary URL. Preserve verified discontinuity/init and timeline semantics or reject unsupported forms. The exact parser, feature subset and live evidence are CR-016.
- Processing: ordered typed operations, at most 16 steps initially, with explicit logical inputs/output and profile constraints. Allowed discriminants are passthrough, assemble, merge, remux, extract_audio and transcode_profile. The last requires an explicitly authorized, qualified profile (CR-017). No shell text, arbitrary argv, filters, URL or filesystem paths from extractor/client inputs. The adapter resolves artifact bindings using same owner/job/plan/track and verified generation/fence lineage. Probe inputs and verified output and enforce selected roles, container and known constraints. Offline processing only; no implicit network or quality fallback.

Use approved manifest limits (2 MiB, depth 3, at most 50,000 segment refs, 500 format candidates; the SDK's stricter 256 output bound still applies). Propose a separate 16 MiB maximum canonical logical descriptor metadata per plan, including locator reference overhead, and fail closed before exceeding any cap. Large manifests/segment descriptors belong in private bounded staged artifacts (DB-019) referenced by owner/job/plan, type, schema, integrity hash and verified lineage. Secrets live only in ADR-010 authenticated envelopes or chunked protected artifact payloads within reviewed bounds (256 KiB ciphertext per source envelope). No inline unbounded JSON or signed locators in queues. Pin referenced artifacts during authorized use and reconcile orphaned candidates; physical storage publication/encryption and amplification proof remain CR-009/016/026.

## Integrity and plan lifecycle

Strict v1 validation precedes canonicalization. Use RFC 8785 JSON canonicalization, ordered arrays preserved, UTC timestamp representation, canonical nonnegative decimal strings for quantities bounded to signed BIGINT where applicable, and SHA-256 lowercase hexadecimal for a canonical secret-free descriptor including immutable IDs/refs, schema/revision and semantic input/output fields. No NaN/Infinity, ambiguous duplicate keys or unsafe integers. The intentHash covers stable authorized selection identity and explicit output intent independent of rotating locator/grant/wrapper revisions. Never hash raw secrets into a public/unkeyed fingerprint. Protect secret payload integrity with ADR-010 AEAD and owner-scoped keyed evidence where required; wrapper rewrap does not change descriptor intent. A digest is not authorization.

DB-009 unique job/revision and DB-018 matching plan revision are append-only facts, with expiry/access status and protected-payload purge distinct. Latest revision under the job lock is the execution candidate; if unusable, do not seek an older revision. Preparation occurs outside locks, then validate actual current revision, owner entitlement, route policy, deadline, exact intended output and compatible source identity under ADR-008 transaction guards. Source-grant freshness <=15 minutes under ADR-010, independent of UI selection TTL and never beyond original operation deadline.

A queued job may append a revision only with no live lease, expected version, new generation and a fresh durable dispatch marker. Paused/retry_wait use their existing approved resume/requeue transitions with fresh generation. No hot-swapping an executing attempt; it must have relinquished/fenced its authority through the approved transition/recovery path first. Do not replay successful stages during handoff; any reused artifact/checkpoint must match the revised plan's authorized identity, compatibility and verified lineage. An incompatible/expired source with no authorized refresh cannot be used; take the approved failure/expiry path or require a new user selection. A stale attempt cannot publish under a new revision. Keep minimized prior plan history until retention permits deletion.

## Acceptance and rollout

Reject the alternative of one evolving JSON extractor response as the execution contract: it leaks locators, couples modules and changes approved output in place. Test strict v1 round trips, malformed/unknown discriminants, canonical hash agreement, size unknown vs exact, muxed deduplication, cross-owner and mismatched timeline pairing, secret scanning, descriptor limits, changed source/validator, refresh vs claim, stale attempt rejection and incompatible checkpoint. Actual transfer/parser/processor proofs remain dependent on CR-006/008/009/016/017/026. Additive readers-before-writers migration with explicit v1 validation; unsupported old formats stay nonexecutable. No DDL, new SDK dependency or capability activation here.

References: [RFC 8785 JSON canonicalization](https://www.rfc-editor.org/rfc/rfc8785), [RFC 9110 HTTP semantics and validators](https://www.rfc-editor.org/rfc/rfc9110).
