# UDM Master Tracker — approved baseline v1.0

Snapshot: 2026-12-23 (IST). Source: explicit approvals in the UDM design conversation. Reconstructed register; decision labels normalized where needed, IDs retained. This is design approval, not evidence of code or security verification.

## Status

15/15 LLDs approved; 286 decisions; 530 architecture rules; 32 logical tables (25 + 7 authentication); 53 endpoints (40 + 13 authentication). F01 accepted; F02 controlled scope merged. F03.01 approved. F03.02 controlled toolchain checks passed. F03.03 pure job state and owner commands verified in both hosted CI runners. Group B locked; Group C design review proposed. Runnable local preview candidate added; production scope remains open. Owner requested batched implementation and compact progress reports. No changes to locked rules without a reviewed ADR. Consolidation: ADR-001/002/003/006/007/008/009/010/011 approved and locked for CR-001/018/023/002/007/003/027/028/011/015/025. 17 design-open (9 P0, 8 P1). Design resolution is not implementation verification. Repository destination approved: local Git at `D:\Projects\UDM`, initial branch `main`. F00 repository baseline and F01.01 verified by GitHub main commit `b00cdfed` (20 committed baseline file paths). F01.02 exact toolchain installed, verified and now locked under ADR-002; baseline lockfile independently reviewed at commit `d3d95af`. F01.03 accepted: remote workspace lockfile verified at `c57c054` and Windows clean-install/link checks passed (user-supplied output). F01.04 graph/cold execution and repeat 2/2 cache hits independently verified on both CI runners. F01.05 strict TS, standalone typecheck, build and public/deep-import contract gates verified on both CI runners. F01.06 real source graph and seven negative boundary checks verified on both CI runners. F01.07 two package-owned suites with 16/16 tests verified on each CI runner. F01.08 Windows lint/format passed and remote lock verified at `7812c3d`; user reported push (detailed post-format regression logs pending). F01.09 verified: both hosted jobs and all gates passed at `9ac6db5` ([run 50998467352](https://github.com/yashwantkr002/UDM/actions/runs/50998467352)). CR-018 foundation toolchain verified and approved with staged later qualification; CR-023 versioned catalog structure and F01-scope semantic mapping review accepted under ADR-003/004; remaining phase-specific mapping reviews mandatory. F01 scoped technical implementation accepted and integrated into protected main; final PR and post-merge CI passed. F02.01 approved / locked; F02.02 pure syntax verified on pinned Windows/Linux; F02.03a offline destination policy verified; F02.03b scope and grants verified in controlled tests. F02.04 transport, F02.05 SDK, F02.06 registry and F02.07 routing passed controlled tests on both runners. F02.08 integration passed and PR #2 merged. F03.01 group A is locked. F03.02 passed for the isolated fixture. F03.03 local and hosted gates passed. Group B locked; Group C owner review pending. Deployment qualification remains open. F01-AD-001/002/003 locked under ADR-004 (additive foundation decisions, separate from the 286 LLD decisions).

| Component | Decision count | Rule range | Design | Implementation |
|---|---:|---|---|---|
| LLD-001 Monorepo Architecture | 6 | AR-001–AR-013 | Locked | Foundation scope implemented; feature rules planned |
| LLD-002 Module Boundaries | 7 | AR-014–AR-024 | Locked | Foundation scope implemented; feature rules planned |
| LLD-003 Extractor SDK | 10 | AR-025–AR-038 | Locked | F02.05 SDK contracts tested with fake ports. Site certification remains pending. |
| LLD-004 Extractor Registry | 11 | AR-039–AR-053 | Locked | F02.06 in-memory selection and configuration tested. Persistence and distribution pending. |
| LLD-005 URL Analyzer | 12 | AR-054–AR-073 | Locked | Syntax, site selection, explicit direct routing and registered short-link handoff tested in controlled scope. |
| LLD-006 Browser Engine | 14 | AR-074–AR-097 | Locked | Not started |
| LLD-007 Media Format Engine | 15 | AR-098–AR-122 | Locked | Not started |
| LLD-008 Download Engine | 17 | AR-123–AR-155 | Locked | Not started |
| LLD-009 Media Processor | 19 | AR-156–AR-191 | Locked | Not started |
| LLD-010 Job Management | 23 | AR-192–AR-237 | Locked | F03.01 transition graph checked. ADR-008 locked. F03.03 pure state and owner command tests passed locally and on both hosted runners; durable worker integration pending. |
| LLD-011 Database Schema | 27 | AR-238–AR-293 | Locked | F03.01 logical table identities checked. Physical schema pending. |
| LLD-012 API Contracts | 30 | AR-294–AR-352 | Locked | F03.01 route identities checked. DTOs and implementation pending. |
| LLD-013 Security Architecture | 30 | AR-353–AR-420 | Locked | Controlled network subset tested. Production isolation and other security controls remain open. |
| LLD-014 Platform Adapters | 30 | AR-421–AR-470 | Locked | Not started |
| LLD-015 Testing Architecture | 35 | AR-471–AR-530 | Locked | Foundation gates and controlled F02 integration verified. Later layers planned |

## Change log

2026-12-22: LLD-001 through LLD-014 approved; DB-ADD-001 and API-ADD-001 recorded under LLD-013. LLD-015 approved, adding 35 decisions and AR-471–530. Baseline snapshot created. Consolidation issue register remains OPEN; no proposed fixes are silently approved.

2026-12-22 (consolidation revision 1): CR-001 approved by user; ADR-001 establishes an explicit, policy-validated direct-media route independent of site extractors, with no generic fallback and no disabled-extractor bypass. AR-066 scope clarified in ADR, original IDs/wording retained. All 530 verification entries remain planned. F00 repo-ready worktree prepared; permanent repository destination and commit pending. Remaining 27 CRs reviewed by earliest dependency gate; none implicitly approved.

2026-12-22 (consolidation revision 2): User approved permanent repository destination local Windows `D:\Projects\UDM` and requested F00 completion / F01.01 start. Repo-ready baseline and Windows initializer prepared. F00 planning complete; execution gate awaits actual first commit and status from Windows. F01.01 bootstrap in progress; no application code/dependencies or new ADR approvals. CR-018/023 remain open.

2026-12-22 (repository foundation evidence): verified [initial GitHub commit b00cdfed](https://github.com/yashwantkr002/UDM/commit/b00cdfed655b40adb573441ee8f8f060f3212ecc) and all 20 committed baseline file paths on `main`. F00 repository baseline / F01.01 verified. F01.02 CR-018 preflight started; Windows runtime/registry metadata and compatibility tests remain pending. CR-023 remains open; no original decisions/rules changed, no application tests run.

2026-12-22 (F01.03): Windows user-provided CLI results matched candidate versions, and pushed baseline lockfile at `d3d95af3603943e535cb85ac15ed35ff3d022f72` was reviewed (format 3; 136 entries; six exact direct pins; public registry HTTP resolutions with hashes). Started `@udm/contracts` + `@udm/core` workspace manifests and verification script, core -> contracts only. Synthetic link test and negative fixture passed in scratch Linux; real npm-generated updated lockfile and Windows workspace checks pending. No feature behavior implemented, no original decision or AR IDs changed; CR-018/023 remain open.

## Approved consolidation ADRs

| ADR | CR | Decision | Design status | Verification |
|---|---|---|---|---|
| ADR-001 | CR-001 | Separate explicit policy-validated direct-media route; no generic fallback or disabled-extractor bypass | Locked | F02.07 routing verified in controlled tests. F04 content validation and transfer pending. |
| ADR-002 | CR-018 | Exact verified foundation toolchain; staged later tool qualifications | Locked | F01 verified; later phase gates mandatory |
| ADR-003 | CR-023 | Versioned regression catalog preserving AR/VER IDs and semantic mapping | Locked | F01 structural/phase-scope review accepted; later feature mapping reviews mandatory |
| ADR-004 | F01-AD-001/002/003 | Per-file coverage floors, artifact retention, phased semantic review | Locked | Scoped technical qualification passed; merge gate separate |
| [ADR-006](adr/ADR-006-URL-AND-SCOPED-PORT-CONTRACTS.md) | CR-002 | URL identity, routing and scoped ports | Locked | Controlled URL, SDK, registry and [routing tests](foundation/F02-MEDIA-ROUTING.md) passed. Live site and browser checks pending. |
| [ADR-007](adr/ADR-007-NETWORK-DESTINATION-SECURITY.md) | CR-007 | Destination policy and connection-time enforcement | Locked | Controlled DNS, socket, TLS and redirect tests passed. Production resolver provenance and egress isolation pending. |
| [ADR-008](adr/ADR-008-JOB-TRANSACTIONS-AND-FENCING.md) | CR-003, CR-027, CR-028 | Job transactions, worker fencing and controls | Locked | Design approved. Real concurrency, recovery and cleanup tests pending. |

Details: [ADR-001](adr/ADR-001-DIRECT-MEDIA-ROUTING.md); [ADR-002](adr/ADR-002-STAGED-TOOLCHAIN-QUALIFICATION.md); [ADR-003](adr/ADR-003-VERSIONED-REGRESSION-CATALOG.md); [remaining blockers](adr/CONSOLIDATION-REVIEW.md); [foundation readiness](foundation/FOUNDATION-PREFLIGHT.md).

## Decision and rule register

### LLD-001 — Monorepo Architecture

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-001-D01 | Monorepo architecture | Locked |
| LLD-001-D02 | npm Workspaces + Turborepo | Locked |
| LLD-001-D03 | Independent site-specific extractors | Locked |
| LLD-001-D04 | Shared application core | Locked |
| LLD-001-D05 | Architecture rules AR-001 to AR-013 | Locked |
| LLD-001-D06 | Progressive implementation, not all platforms simultaneously | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-001 | No circular dependencies | Planned |
| AR-002 | No cross-extractor dependencies | Planned |
| AR-003 | No generic extraction fallback | Planned |
| AR-004 | No hardcoded media quality options | Planned |
| AR-005 | No direct database access from extractors | Planned |
| AR-006 | No UI dependencies inside extraction engine | Planned |
| AR-007 | Common standardized extractor output | Planned |
| AR-008 | Platform-specific storage adapters | Planned |
| AR-009 | No DRM or access-control bypass | Planned |
| AR-010 | Independent extractor testing | Planned |
| AR-011 | Constructor-based dependency injection | Planned |
| AR-012 | No third-party downloader APIs or yt-dlp | Planned |
| AR-013 | FFmpeg only for media processing | Planned |

### LLD-002 — Module Boundaries

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-002-D01 | Explicit module responsibilities and public interfaces | Locked |
| LLD-002-D02 | Dependency Inversion Principle and application-owned ports | Locked |
| LLD-002-D03 | Independent extractor failure containment | Locked |
| LLD-002-D04 | Single-owner data and repository boundaries | Locked |
| LLD-002-D05 | Constructor DI with separate composition roots | Locked |
| LLD-002-D06 | Architecture rules AR-014 to AR-024 | Locked |
| LLD-002-D07 | Automated dependency boundary enforcement | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-014 | Modules communicate through public interfaces | Planned |
| AR-015 | Infrastructure implements application-defined ports | Planned |
| AR-016 | Every business data entity has one owning module | Planned |
| AR-017 | No cross-module repository access | Planned |
| AR-018 | Composition Root owns dependency assembly | Planned |
| AR-019 | No global service locator | Planned |
| AR-020 | Extractors cannot directly launch download jobs | Planned |
| AR-021 | Extractor failures must be contained | Planned |
| AR-022 | Network requests must enforce security policies | Planned |
| AR-023 | Client applications cannot import server-only packages | Planned |
| AR-024 | Dependency boundaries must be enforced by automated checks | Planned |

### LLD-003 — Extractor SDK

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-003-D01 | Common SiteExtractor interface and metadata contract | Locked |
| LLD-003-D02 | Explicit extractor capabilities | Locked |
| LLD-003-D03 | Deterministic URL matching | Locked |
| LLD-003-D04 | Extraction request and execution context | Locked |
| LLD-003-D05 | Independent static and dynamic extraction strategies | Locked |
| LLD-003-D06 | Standard media source and format contracts | Locked |
| LLD-003-D07 | Standard extraction results and typed errors | Locked |
| LLD-003-D08 | Lifecycle, cancellation and resource cleanup | Locked |
| LLD-003-D09 | Independent versioning and SDK compatibility | Locked |
| LLD-003-D10 | Architecture rules AR-025 to AR-038 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-025 | Every extractor implements the common SDK contract | Planned |
| AR-026 | SDK has no infrastructure implementation dependencies | Planned |
| AR-027 | Every extractor has a unique immutable ID | Planned |
| AR-028 | SDK and extractors have independent versioning | Planned |
| AR-029 | URL matching is deterministic and side-effect-free | Planned |
| AR-030 | Each extractor owns its extraction strategy | Planned |
| AR-031 | Extractors use policy-controlled infrastructure ports | Planned |
| AR-032 | Extraction output must pass runtime validation | Planned |
| AR-033 | Extractors cannot hardcode available media qualities | Planned |
| AR-034 | Standardized typed extraction errors | Planned |
| AR-035 | Mandatory cancellation and deadline support | Planned |
| AR-036 | Mandatory resource cleanup | Planned |
| AR-037 | SDK compatibility validation | Planned |
| AR-038 | Sensitive source details remain internal | Planned |

### LLD-004 — Extractor Registry

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-004-D01 | Hostname-indexed extractor registry | Locked |
| LLD-004-D02 | Explicit hostname and URL pattern matching | Locked |
| LLD-004-D03 | Extractor registration and operational states | Locked |
| LLD-004-D04 | Deterministic priority and conflict resolution | Locked |
| LLD-004-D05 | Explicit code registration for MVP | Locked |
| LLD-004-D06 | Metadata and SDK compatibility validation | Locked |
| LLD-004-D07 | Separate code catalog and persistent configuration | Locked |
| LLD-004-D08 | Standard registry error contracts | Locked |
| LLD-004-D09 | Atomic registry snapshots and configuration synchronization | Locked |
| LLD-004-D10 | Registry testing requirements | Locked |
| LLD-004-D11 | Architecture rules AR-039 to AR-053 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-039 | Hostname-indexed extractor resolution | Planned |
| AR-040 | Explicit registered hostname matching | Planned |
| AR-041 | Domain matching followed by URL pattern matching | Planned |
| AR-042 | Unique extractor registration | Planned |
| AR-043 | Deterministic priority-based resolution | Planned |
| AR-044 | Ambiguous matches fail closed | Planned |
| AR-045 | Disabled extractors cannot be bypassed through fallback | Planned |
| AR-046 | Administrative status separate from runtime health | Planned |
| AR-047 | Explicit code registration for MVP | Planned |
| AR-048 | Registration validation before activation | Planned |
| AR-049 | Registry must not perform extraction | Planned |
| AR-050 | Separate registry read and management interfaces | Planned |
| AR-051 | Atomic runtime registry snapshots | Planned |
| AR-052 | Versioned operational configuration | Planned |
| AR-053 | Mandatory registry contract and security tests | Planned |

### LLD-005 — URL Analyzer

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-005-D01 | URL Analyzer module responsibilities and boundaries | Locked |
| LLD-005-D02 | Native WHATWG URL parser | Locked |
| LLD-005-D03 | Configurable input validation policy | Locked |
| LLD-005-D04 | Resource-preserving URL normalization | Locked |
| LLD-005-D05 | Exact hostname identification | Locked |
| LLD-005-D06 | Controlled short URL and redirect resolution | Locked |
| LLD-005-D07 | SSRF and network destination security policy | Locked |
| LLD-005-D08 | Immutable URL analysis contracts | Locked |
| LLD-005-D09 | Constructor DI and infrastructure ports | Locked |
| LLD-005-D10 | Standardized error contracts | Locked |
| LLD-005-D11 | URL Analyzer testing requirements | Locked |
| LLD-005-D12 | Architecture rules AR-054 to AR-073 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-054 | Standard WHATWG URL parsing | Planned |
| AR-055 | HTTP/HTTPS protocol allowlist | Planned |
| AR-056 | Configurable input length limits | Planned |
| AR-057 | Embedded URL credentials prohibited | Planned |
| AR-058 | Resource-preserving URL normalization | Planned |
| AR-059 | Exact normalized hostname identification | Planned |
| AR-060 | No automatic subdomain rewriting | Planned |
| AR-061 | Site-specific canonicalization owned by extractor | Planned |
| AR-062 | Explicit short-link provider registration | Planned |
| AR-063 | Bounded redirect resolution | Planned |
| AR-064 | Security validation at every redirect | Planned |
| AR-065 | Redirect loop detection | Planned |
| AR-066 | Final destination registry resolution | Planned |
| AR-067 | Private and prohibited network destinations blocked | Planned |
| AR-068 | DNS and connection-level security enforcement | Planned |
| AR-069 | Immutable analyzed URL contracts | Planned |
| AR-070 | Standard typed URL analysis errors | Planned |
| AR-071 | URL analysis cancellation and deadline support | Planned |
| AR-072 | Sensitive URL information excluded from logs | Planned |
| AR-073 | Mandatory URL analyzer security tests | Planned |

### LLD-006 — Browser Engine

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-006-D01 | Browser Engine responsibilities and module boundaries | Locked |
| LLD-006-D02 | Playwright + Chromium initial adapter | Locked |
| LLD-006-D03 | Shared browser pooling with fresh contexts | Locked |
| LLD-006-D04 | Configurable browser resource limits | Locked |
| LLD-006-D05 | Restricted BrowserPort and session contracts | Locked |
| LLD-006-D06 | Site-specific navigation readiness | Locked |
| LLD-006-D07 | Browser sandbox and network security | Locked |
| LLD-006-D08 | Engine-owned lifecycle and automatic cleanup | Locked |
| LLD-006-D09 | Failure recovery and browser recycling | Locked |
| LLD-006-D10 | Concurrency, backpressure and per-extractor limits | Locked |
| LLD-006-D11 | Standard error contracts and observability | Locked |
| LLD-006-D12 | Browser testing requirements | Locked |
| LLD-006-D13 | Platform-specific browser execution | Locked |
| LLD-006-D14 | Architecture rules AR-074 to AR-097 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-074 | Shared Browser Engine infrastructure | Planned |
| AR-075 | Browser implementation hidden behind SDK ports | Planned |
| AR-076 | Playwright and Chromium as initial browser adapter | Planned |
| AR-077 | Browser instance pooling | Planned |
| AR-078 | Fresh browser context per extraction job | Planned |
| AR-079 | No cross-job browser state sharing | Planned |
| AR-080 | Engine-owned session lifecycle | Planned |
| AR-081 | Mandatory bounded resource cleanup | Planned |
| AR-082 | Configurable browser resource limits | Planned |
| AR-083 | Bounded concurrency and backpressure | Planned |
| AR-084 | Mandatory cancellation and deadlines | Planned |
| AR-085 | Site-specific readiness owned by extractors | Planned |
| AR-086 | No universal network-idle requirement | Planned |
| AR-087 | Browser sandbox and network isolation | Planned |
| AR-088 | Security validation for browser network traffic | Planned |
| AR-089 | Browser permissions restricted by default | Planned |
| AR-090 | No raw Playwright objects exposed to extractors | Planned |
| AR-091 | Unhealthy browsers quarantined and recycled | Planned |
| AR-092 | Standard typed browser errors | Planned |
| AR-093 | Structured browser observability | Planned |
| AR-094 | Sensitive browser data excluded from logs | Planned |
| AR-095 | Mandatory browser isolation and security tests | Planned |
| AR-096 | Browser execution separated from client UI | Planned |
| AR-097 | Per-extractor browser concurrency limits | Planned |

### LLD-007 — Media Format Engine

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-007-D01 | Media Format Engine responsibilities and boundaries | Locked |
| LLD-007-D02 | Direct, HLS and DASH source architecture | Locked |
| LLD-007-D03 | Standardized media format normalization | Locked |
| LLD-007-D04 | Actual resolution classification | Locked |
| LLD-007-D05 | Audio/video stream classification | Locked |
| LLD-007-D06 | Codec and container compatibility policy | Locked |
| LLD-007-D07 | Audio-video pairing rules | Locked |
| LLD-007-D08 | Exact, estimated and unknown file sizes | Locked |
| LLD-007-D09 | Identity-aware deduplication and deterministic sorting | Locked |
| LLD-007-D10 | Public download options and internal download plans | Locked |
| LLD-007-D11 | Expiring source and re-inspection handling | Locked |
| LLD-007-D12 | Manifest resource limits and security | Locked |
| LLD-007-D13 | Public interfaces and standardized error contracts | Locked |
| LLD-007-D14 | Media Engine testing requirements | Locked |
| LLD-007-D15 | Architecture rules AR-098 to AR-122 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-098 | Centralized media format normalization | Planned |
| AR-099 | Standardized direct, HLS and DASH source contracts | Planned |
| AR-100 | Actual source-derived quality labels | Planned |
| AR-101 | Unknown metadata must not be fabricated | Planned |
| AR-102 | Explicit audio/video stream classification | Planned |
| AR-103 | Codec and container compatibility validation | Planned |
| AR-104 | Compatible audio-video pairing only | Planned |
| AR-105 | Preserve original quality by default | Planned |
| AR-106 | Avoid unnecessary transcoding | Planned |
| AR-107 | Exact, estimated and unknown sizes distinguished | Planned |
| AR-108 | Identity-aware format deduplication | Planned |
| AR-109 | Deterministic format sorting | Planned |
| AR-110 | Opaque user-facing format identifiers | Planned |
| AR-111 | Sensitive source references remain internal | Planned |
| AR-112 | Separate media formats and download options | Planned |
| AR-113 | Validated download plan generation | Planned |
| AR-114 | Mandatory source expiry validation | Planned |
| AR-115 | Source refresh coordinated by application core | Planned |
| AR-116 | No silent quality downgrade | Planned |
| AR-117 | Bounded manifest parsing | Planned |
| AR-118 | Policy-controlled manifest and media requests | Planned |
| AR-119 | Unsupported protected media rejected | Planned |
| AR-120 | Standard typed media errors | Planned |
| AR-121 | Cancellation and deadline enforcement | Planned |
| AR-122 | Mandatory media engine contract and security tests | Planned |

### LLD-008 — Download Engine

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-008-D01 | Download Engine responsibilities and boundaries | Locked |
| LLD-008-D02 | Source-type-specific download strategies | Locked |
| LLD-008-D03 | Direct media and validated range transfers | Locked |
| LLD-008-D04 | Supported HLS VOD transfer architecture | Locked |
| LLD-008-D05 | Supported DASH VOD transfer architecture | Locked |
| LLD-008-D06 | Bounded-memory streaming and backpressure | Locked |
| LLD-008-D07 | Download execution contracts and lifecycle | Locked |
| LLD-008-D08 | Capability-based pause, resume and checkpoints | Locked |
| LLD-008-D09 | Accurate progress, speed and ETA tracking | Locked |
| LLD-008-D10 | Concurrency and bandwidth management | Locked |
| LLD-008-D11 | Bounded retry and recovery policies | Locked |
| LLD-008-D12 | Isolated temporary storage and quotas | Locked |
| LLD-008-D13 | Artifact integrity verification | Locked |
| LLD-008-D14 | Download result and platform delivery boundaries | Locked |
| LLD-008-D15 | Security, typed errors and observability | Locked |
| LLD-008-D16 | Download Engine testing requirements | Locked |
| LLD-008-D17 | Architecture rules AR-123 to AR-155 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-123 | Website-independent Download Engine | Planned |
| AR-124 | Source-type-specific download strategies | Planned |
| AR-125 | Validated download plans only | Planned |
| AR-126 | Bounded-memory streaming | Planned |
| AR-127 | Mandatory stream backpressure | Planned |
| AR-128 | Verified HTTP range support | Planned |
| AR-129 | Range response and resource identity validation | Planned |
| AR-130 | Ordered segmented media transfer | Planned |
| AR-131 | Supported unencrypted VOD only for segmented MVP | Planned |
| AR-132 | Capability-based pause and resume | Planned |
| AR-133 | Persistent versioned checkpoints | Planned |
| AR-134 | Source identity validation before resume | Planned |
| AR-135 | No mixing of changed media resources | Planned |
| AR-136 | Bounded transfer concurrency | Planned |
| AR-137 | Configurable bandwidth limits | Planned |
| AR-138 | Source server rate limits respected | Planned |
| AR-139 | Bounded retry with exponential backoff and jitter | Planned |
| AR-140 | Transfer retry separate from job retry | Planned |
| AR-141 | Accurate progress reporting | Planned |
| AR-142 | No fabricated progress or ETA | Planned |
| AR-143 | Isolated temporary workspaces | Planned |
| AR-144 | Mandatory storage quotas | Planned |
| AR-145 | Safe internal filesystem references | Planned |
| AR-146 | Mandatory artifact integrity verification | Planned |
| AR-147 | Transfer completion separate from job completion | Planned |
| AR-148 | Mandatory cancellation and deadlines | Planned |
| AR-149 | Policy-controlled network requests | Planned |
| AR-150 | Source expiry and authorization enforcement | Planned |
| AR-151 | Sensitive transfer data excluded from logs | Planned |
| AR-152 | Platform-independent transfer contracts | Planned |
| AR-153 | Standard typed download errors | Planned |
| AR-154 | Structured download observability | Planned |
| AR-155 | Mandatory download contract and security tests | Planned |

### LLD-009 — Media Processor

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-009-D01 | Media Processor responsibilities and boundaries | Locked |
| LLD-009-D02 | FFmpeg and FFprobe infrastructure adapters | Locked |
| LLD-009-D03 | Passthrough, remux, merge and transcoding strategies | Locked |
| LLD-009-D04 | Mandatory input media probing | Locked |
| LLD-009-D05 | Safe child process execution | Locked |
| LLD-009-D06 | HLS and DASH local segment assembly | Locked |
| LLD-009-D07 | Versioned processing plans | Locked |
| LLD-009-D08 | Output codec and container compatibility | Locked |
| LLD-009-D09 | Explicit transcoding and conversion profiles | Locked |
| LLD-009-D10 | Media Processor contracts and lifecycle | Locked |
| LLD-009-D11 | CPU, memory and concurrency limits | Locked |
| LLD-009-D12 | Independent logical processing worker roles | Locked |
| LLD-009-D13 | Accurate processing progress and ETA | Locked |
| LLD-009-D14 | Cancellation and recovery from verified artifacts | Locked |
| LLD-009-D15 | Isolated processing workspaces and storage quotas | Locked |
| LLD-009-D16 | Output validation and atomic publication | Locked |
| LLD-009-D17 | Security, dependency management and licensing | Locked |
| LLD-009-D18 | Typed errors, observability and testing requirements | Locked |
| LLD-009-D19 | Architecture rules AR-156 to AR-191 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-156 | Website-independent Media Processor | Planned |
| AR-157 | FFmpeg restricted to local media processing | Planned |
| AR-158 | FFprobe restricted to media inspection | Planned |
| AR-159 | FFmpeg and FFprobe hidden behind adapters | Planned |
| AR-160 | Verified local artifacts only | Planned |
| AR-161 | Mandatory input media probing | Planned |
| AR-162 | Passthrough preferred when processing unnecessary | Planned |
| AR-163 | Stream-copy processing preferred | Planned |
| AR-164 | Explicit authorization for transcoding | Planned |
| AR-165 | Approved conversion profiles only | Planned |
| AR-166 | Runtime codec and container capability checks | Planned |
| AR-167 | Versioned executable processing plans | Planned |
| AR-168 | Container-aware segment assembly | Planned |
| AR-169 | No incomplete media output publication | Planned |
| AR-170 | Structured process argument construction | Planned |
| AR-171 | Shell command execution prohibited | Planned |
| AR-172 | Arbitrary user-supplied process arguments prohibited | Planned |
| AR-173 | Trusted executable paths and binary verification | Planned |
| AR-174 | Mandatory process and network isolation | Planned |
| AR-175 | Bounded CPU and memory consumption | Planned |
| AR-176 | Independent processing concurrency limits | Planned |
| AR-177 | Processing deadlines and cancellation | Planned |
| AR-178 | Mandatory process tree termination | Planned |
| AR-179 | Machine-readable processing progress | Planned |
| AR-180 | No fabricated processing percentage or ETA | Planned |
| AR-181 | Immutable verified input artifacts | Planned |
| AR-182 | Isolated processing workspaces | Planned |
| AR-183 | Mandatory intermediate and output storage quotas | Planned |
| AR-184 | Mandatory output media verification | Planned |
| AR-185 | Atomic verified output publication | Planned |
| AR-186 | Processing recovery from verified artifacts | Planned |
| AR-187 | Standard typed processing errors | Planned |
| AR-188 | Structured processing observability | Planned |
| AR-189 | Sensitive diagnostic data excluded from logs | Planned |
| AR-190 | FFmpeg distribution licensing review | Planned |
| AR-191 | Mandatory processing contract and security tests | Planned |

### LLD-010 — Job Management

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-010-D01 | Job Manager responsibilities and module boundaries | Locked |
| LLD-010-D02 | Separate inspection and download job architecture | Locked |
| LLD-010-D03 | Complete workflow orchestration | Locked |
| LLD-010-D04 | Job state machine and allowed transitions | Locked |
| LLD-010-D05 | Separate job status and execution stage | Locked |
| LLD-010-D06 | Job entity and independent attempt history | Locked |
| LLD-010-D07 | Redis/BullMQ queue architecture behind ports | Locked |
| LLD-010-D08 | At-least-once delivery and idempotent handlers | Locked |
| LLD-010-D09 | Transactional outbox and versioned domain events | Locked |
| LLD-010-D10 | Owner-scoped request idempotency | Locked |
| LLD-010-D11 | Worker leases, heartbeats and fencing tokens | Locked |
| LLD-010-D12 | Priority scheduling and starvation prevention | Locked |
| LLD-010-D13 | Distributed resource scheduling and owner quotas | Locked |
| LLD-010-D14 | Capability-based pause and resume | Locked |
| LLD-010-D15 | Durable cancellation and race resolution | Locked |
| LLD-010-D16 | Bounded retries and dead-letter management | Locked |
| LLD-010-D17 | Crash recovery and queue reconciliation | Locked |
| LLD-010-D18 | Cross-worker artifact storage and handoff | Locked |
| LLD-010-D19 | Progress aggregation and device delivery separation | Locked |
| LLD-010-D20 | Public contracts and optimistic concurrency | Locked |
| LLD-010-D21 | Retention, cleanup and security policies | Locked |
| LLD-010-D22 | Typed errors, observability and testing requirements | Locked |
| LLD-010-D23 | Architecture rules AR-192 to AR-237 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-192 | Job Manager owns orchestration only | Planned |
| AR-193 | Separate inspection and download jobs | Planned |
| AR-194 | Explicit user selection before download creation | Planned |
| AR-195 | PostgreSQL as durable job source of truth | Planned |
| AR-196 | Queue infrastructure separate from domain state | Planned |
| AR-197 | Mandatory job state machine | Planned |
| AR-198 | Separate job status and execution stage | Planned |
| AR-199 | Immutable terminal job states | Planned |
| AR-200 | Independent job attempt records | Planned |
| AR-201 | Controlled domain state transitions | Planned |
| AR-202 | Deterministic time-dependent domain behavior | Planned |
| AR-203 | Application-owned queue interfaces | Planned |
| AR-204 | Minimal versioned queue payloads | Planned |
| AR-205 | At-least-once delivery assumptions | Planned |
| AR-206 | Mandatory idempotent task handlers | Planned |
| AR-207 | Transactional outbox | Planned |
| AR-208 | Versioned immutable domain events | Planned |
| AR-209 | Owner-scoped request idempotency | Planned |
| AR-210 | Database-enforced duplicate prevention | Planned |
| AR-211 | Durable worker execution leases | Planned |
| AR-212 | Mandatory worker heartbeats | Planned |
| AR-213 | Monotonically increasing fencing tokens | Planned |
| AR-214 | Stale worker side effects rejected | Planned |
| AR-215 | Optimistic concurrency control | Planned |
| AR-216 | Authorized job priorities | Planned |
| AR-217 | Fair scheduling and starvation prevention | Planned |
| AR-218 | Per-owner resource quotas | Planned |
| AR-219 | Distributed resource coordination | Planned |
| AR-220 | Capability-based pause commands | Planned |
| AR-221 | Durable cancellation intent | Planned |
| AR-222 | Transactional cancellation race resolution | Planned |
| AR-223 | Bounded cumulative retry budgets | Planned |
| AR-224 | Typed retry classification | Planned |
| AR-225 | Durable dead-letter records | Planned |
| AR-226 | Linked successor jobs for manual retry | Planned |
| AR-227 | Crash recovery and queue reconciliation | Planned |
| AR-228 | Validated cross-worker artifact handoff | Planned |
| AR-229 | Stage-specific accurate progress | Planned |
| AR-230 | Transient progress separate from durable state | Planned |
| AR-231 | Job completion separate from device delivery | Planned |
| AR-232 | Output availability separate from job history | Planned |
| AR-233 | Configurable retention and idempotent cleanup | Planned |
| AR-234 | Active artifacts protected from cleanup | Planned |
| AR-235 | Mandatory job ownership authorization | Planned |
| AR-236 | Structured job and worker observability | Planned |
| AR-237 | Mandatory job concurrency, recovery and security tests | Planned |

### LLD-011 — Database Schema

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-011-D01 | PostgreSQL and Prisma persistence architecture | Locked |
| LLD-011-D02 | PostgreSQL, Redis and artifact storage separation | Locked |
| LLD-011-D03 | 25-table logical database entity catalog | Locked |
| LLD-011-D04 | Identity and owner abstraction | Locked |
| LLD-011-D05 | Extractor registration and configuration history | Locked |
| LLD-011-D06 | Inspection and media metadata schema | Locked |
| LLD-011-D07 | Encrypted media source persistence | Locked |
| LLD-011-D08 | Download options and immutable download plans | Locked |
| LLD-011-D09 | Job entity and attempt persistence | Locked |
| LLD-011-D10 | Durable leases and monotonic fencing tokens | Locked |
| LLD-011-D11 | Checkpoint and job command persistence | Locked |
| LLD-011-D12 | Job events and stage-specific retry budgets | Locked |
| LLD-011-D13 | Transactional resource reservations | Locked |
| LLD-011-D14 | Processing plan persistence | Locked |
| LLD-011-D15 | Artifact, output asset and delivery schema | Locked |
| LLD-011-D16 | Idempotency, outbox, dead-letter and audit tables | Locked |
| LLD-011-D17 | Database normalization and data type standards | Locked |
| LLD-011-D18 | Composite ownership foreign keys and integrity constraints | Locked |
| LLD-011-D19 | Transaction boundaries and Unit of Work | Locked |
| LLD-011-D20 | Isolation levels, optimistic concurrency and locking | Locked |
| LLD-011-D21 | Database indexes and cursor pagination | Locked |
| LLD-011-D22 | Prisma repository and connection pool architecture | Locked |
| LLD-011-D23 | Migration and progressive implementation strategy | Locked |
| LLD-011-D24 | Retention, cleanup and capacity management | Locked |
| LLD-011-D25 | Database security, encryption and backup policies | Locked |
| LLD-011-D26 | Typed errors, observability and testing requirements | Locked |
| LLD-011-D27 | Architecture rules AR-238 to AR-293 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-238 | PostgreSQL durable relational persistence | Planned |
| AR-239 | Prisma behind repository adapters | Planned |
| AR-240 | Media bytes excluded from relational database | Planned |
| AR-241 | Explicit table ownership | Planned |
| AR-242 | UUID internal entity identifiers | Planned |
| AR-243 | External identifiers separate from primary keys | Planned |
| AR-244 | UTC timestamp persistence | Planned |
| AR-245 | BIGINT for large counters and file sizes | Planned |
| AR-246 | Explicit BIGINT API serialization | Planned |
| AR-247 | Relational columns for constrained business data | Planned |
| AR-248 | Versioned and validated JSONB documents | Planned |
| AR-249 | Mandatory owner-scoped relationships | Planned |
| AR-250 | Composite foreign keys for ownership integrity | Planned |
| AR-251 | Database-enforced uniqueness | Planned |
| AR-252 | Database-enforced value constraints | Planned |
| AR-253 | Controlled referential deletion | Planned |
| AR-254 | Encrypted sensitive source persistence | Planned |
| AR-255 | Encryption key versioning | Planned |
| AR-256 | Immutable download plan revisions | Planned |
| AR-257 | Immutable processing plan revisions | Planned |
| AR-258 | Durable job generation and version counters | Planned |
| AR-259 | Monotonic persistent fencing counters | Planned |
| AR-260 | One active execution lease per job | Planned |
| AR-261 | Independent persistent attempt history | Planned |
| AR-262 | Durable versioned checkpoints | Planned |
| AR-263 | Persistent stage-specific retry budgets | Planned |
| AR-264 | Durable job control commands | Planned |
| AR-265 | Ordered append-only job events | Planned |
| AR-266 | Transactional resource reservation | Planned |
| AR-267 | Unique verified output publication | Planned |
| AR-268 | Artifact metadata separate from media bytes | Planned |
| AR-269 | Delivery records separate from job completion | Planned |
| AR-270 | Database-enforced request idempotency | Planned |
| AR-271 | Transactional outbox persistence | Planned |
| AR-272 | Recoverable outbox claims | Planned |
| AR-273 | Durable dead-letter records | Planned |
| AR-274 | Restricted append-only audit history | Planned |
| AR-275 | Application-owned transaction boundaries | Planned |
| AR-276 | Unit of Work abstraction | Planned |
| AR-277 | Explicit transaction isolation policy | Planned |
| AR-278 | Bounded database transaction retries | Planned |
| AR-279 | No external network operations inside transactions | Planned |
| AR-280 | Query-driven database indexes | Planned |
| AR-281 | Cursor-based history pagination | Planned |
| AR-282 | Managed database connection pools | Planned |
| AR-283 | Git-controlled database migrations | Planned |
| AR-284 | Applied migrations remain immutable | Planned |
| AR-285 | Backward-compatible production schema evolution | Planned |
| AR-286 | No production schema reset or direct schema push | Planned |
| AR-287 | Configurable data retention | Planned |
| AR-288 | Reference-aware idempotent cleanup | Planned |
| AR-289 | Least-privilege database roles | Planned |
| AR-290 | Parameterized database queries | Planned |
| AR-291 | Encrypted backups and restore verification | Planned |
| AR-292 | Structured database errors and observability | Planned |
| AR-293 | Real PostgreSQL integration and concurrency tests | Planned |

### LLD-012 — API Contracts

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-012-D01 | Shared REST API architecture and Express framework | Locked |
| LLD-012-D02 | API responsibility boundaries and folder architecture | Locked |
| LLD-012-D03 | Shared contracts and API naming conventions | Locked |
| LLD-012-D04 | 40-endpoint logical API catalog | Locked |
| LLD-012-D05 | Standard success and error response envelopes | Locked |
| LLD-012-D06 | Asynchronous inspection API and snapshot refresh | Locked |
| LLD-012-D07 | Media and download option DTOs | Locked |
| LLD-012-D08 | Download creation API and server-owned plans | Locked |
| LLD-012-D09 | Job status, stage and available action contracts | Locked |
| LLD-012-D10 | Pause, resume, cancel and successor retry APIs | Locked |
| LLD-012-D11 | Owner-scoped mutation idempotency | Locked |
| LLD-012-D12 | ETag and conditional mutation contracts | Locked |
| LLD-012-D13 | SSE real-time architecture and polling fallback | Locked |
| LLD-012-D14 | Accurate stage-specific progress DTOs | Locked |
| LLD-012-D15 | Output asset API contracts | Locked |
| LLD-012-D16 | HTTP streaming and byte-range delivery | Locked |
| LLD-012-D17 | Separate device delivery lifecycle | Locked |
| LLD-012-D18 | Public and administrative extractor APIs | Locked |
| LLD-012-D19 | Cursor pagination, filtering and sorting | Locked |
| LLD-012-D20 | HTTP status and domain error mapping | Locked |
| LLD-012-D21 | HTTP middleware and validation pipeline | Locked |
| LLD-012-D22 | API resource limits and security boundaries | Locked |
| LLD-012-D23 | Shared TypeScript API client and platform transports | Locked |
| LLD-012-D24 | Bounded client retry policies | Locked |
| LLD-012-D25 | OpenAPI 3.1 documentation | Locked |
| LLD-012-D26 | API versioning and compatibility policy | Locked |
| LLD-012-D27 | Health and runtime capability APIs | Locked |
| LLD-012-D28 | API observability and planned test scenarios | Locked |
| LLD-012-D29 | Progressive API implementation strategy | Locked |
| LLD-012-D30 | Architecture rules AR-294 to AR-352 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-294 | Shared versioned REST API | Planned |
| AR-295 | Express and TypeScript HTTP boundary | Planned |
| AR-296 | Explicit controller responsibility separation | Planned |
| AR-297 | Application-owned business use cases | Planned |
| AR-298 | Shared platform-independent public contracts | Planned |
| AR-299 | Zod runtime request validation | Planned |
| AR-300 | Strict mutation request schemas | Planned |
| AR-301 | Explicit domain-to-public DTO mapping | Planned |
| AR-302 | Standard JSON success envelope | Planned |
| AR-303 | Standard typed error envelope | Planned |
| AR-304 | Binary and streaming envelope exceptions | Planned |
| AR-305 | Consistent API naming conventions | Planned |
| AR-306 | UTC timestamp serialization | Planned |
| AR-307 | Decimal string serialization for BIGINT | Planned |
| AR-308 | Request and correlation identifiers | Planned |
| AR-309 | Asynchronous inspection acceptance | Planned |
| AR-310 | Immutable inspection snapshot refresh | Planned |
| AR-311 | Opaque owner-scoped download options | Planned |
| AR-312 | No sensitive upstream source exposure | Planned |
| AR-313 | Server-generated download execution plans | Planned |
| AR-314 | Separate job status and stage contracts | Planned |
| AR-315 | Server-calculated available job actions | Planned |
| AR-316 | Durable asynchronous job commands | Planned |
| AR-317 | Successor jobs for manual retry | Planned |
| AR-318 | Mandatory mutation idempotency | Planned |
| AR-319 | Owner and operation scoped idempotency | Planned |
| AR-320 | Idempotency payload conflict detection | Planned |
| AR-321 | Conditional mutations through ETag and If-Match | Planned |
| AR-322 | Explicit stale version rejection | Planned |
| AR-323 | SSE as primary progress transport | Planned |
| AR-324 | Polling fallback | Planned |
| AR-325 | Durable event replay or snapshot recovery | Planned |
| AR-326 | Transient progress throttling | Planned |
| AR-327 | Bounded event-stream connections | Planned |
| AR-328 | Stage-specific accurate progress contracts | Planned |
| AR-329 | Unknown progress represented explicitly | Planned |
| AR-330 | Authorized verified asset delivery | Planned |
| AR-331 | HTTP byte-range support | Planned |
| AR-332 | Streaming backpressure | Planned |
| AR-333 | Separate device delivery confirmation | Planned |
| AR-334 | No arbitrary client filesystem paths | Planned |
| AR-335 | Restricted administrative extractor API | Planned |
| AR-336 | Versioned extractor configuration mutations | Planned |
| AR-337 | Owner-scoped cursor pagination | Planned |
| AR-338 | Allowlisted filtering and sorting | Planned |
| AR-339 | Standard HTTP status mapping | Planned |
| AR-340 | Centralized domain error mapping | Planned |
| AR-341 | Mandatory resource authorization | Planned |
| AR-342 | Configurable API resource limits | Planned |
| AR-343 | Secure authentication transport | Planned |
| AR-344 | Shared TypeScript API client | Planned |
| AR-345 | Platform-specific transport adapters | Planned |
| AR-346 | Bounded safe client retries | Planned |
| AR-347 | OpenAPI 3.1 contract documentation | Planned |
| AR-348 | Backward-compatible API evolution | Planned |
| AR-349 | Explicit liveness and readiness separation | Planned |
| AR-350 | Runtime-derived capability reporting | Planned |
| AR-351 | Structured API observability and redaction | Planned |
| AR-352 | Automated API contract and integration testing | Planned |

### LLD-013 — Security Architecture

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-013-D01 | Defense-in-depth security architecture and principles | Locked |
| LLD-013-D02 | STRIDE threat modeling and 26-threat register | Locked |
| LLD-013-D03 | Explicit trust boundaries and security module architecture | Locked |
| LLD-013-D04 | Local and remote identity architecture | Locked |
| LLD-013-D05 | Platform-specific authentication strategy | Locked |
| LLD-013-D06 | Argon2id password security policy | Locked |
| LLD-013-D07 | Session lifecycle and credential rotation | Locked |
| LLD-013-D08 | RBAC and resource ownership authorization | Locked |
| LLD-013-D09 | 13 additional authentication API endpoints | Locked |
| LLD-013-D10 | Seven-table additive identity schema extension | Locked |
| LLD-013-D11 | Centralized network and destination security | Locked |
| LLD-013-D12 | DNS and actual connection enforcement | Locked |
| LLD-013-D13 | Browser sandbox and execution isolation | Locked |
| LLD-013-D14 | Extractor security and authorized media policy | Locked |
| LLD-013-D15 | FFmpeg and FFprobe processing isolation | Locked |
| LLD-013-D16 | Filesystem containment and storage security | Locked |
| LLD-013-D17 | Authenticated encryption and key rotation | Locked |
| LLD-013-D18 | Environment-specific secrets management | Locked |
| LLD-013-D19 | API security headers, CORS and CSRF | Locked |
| LLD-013-D20 | Rate limiting and authentication abuse prevention | Locked |
| LLD-013-D21 | Transactional resource quotas | Locked |
| LLD-013-D22 | Database and queue security | Locked |
| LLD-013-D23 | Platform-specific client security | Locked |
| LLD-013-D24 | Dependency and software supply chain security | Locked |
| LLD-013-D25 | Security logging and audit architecture | Locked |
| LLD-013-D26 | Incident response and emergency containment | Locked |
| LLD-013-D27 | Standard security errors and configuration baseline | Locked |
| LLD-013-D28 | Planned security verification scenarios | Locked |
| LLD-013-D29 | Production security release gates | Locked |
| LLD-013-D30 | Architecture rules AR-353 to AR-420 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-353 | Defense-in-depth security architecture | Planned |
| AR-354 | Deny-by-default security policies | Planned |
| AR-355 | Least-privilege execution | Planned |
| AR-356 | Fail-closed security decisions | Planned |
| AR-357 | Explicit trust boundaries | Planned |
| AR-358 | STRIDE threat modeling | Planned |
| AR-359 | Maintained security threat register | Planned |
| AR-360 | Authenticated local installation | Planned |
| AR-361 | Loopback-only local service by default | Planned |
| AR-362 | Authenticated remote execution | Planned |
| AR-363 | Platform-specific credential transport | Planned |
| AR-364 | Cryptographically random session credentials | Planned |
| AR-365 | Argon2id password hashing | Planned |
| AR-366 | Unique password salts | Planned |
| AR-367 | Compromised password rejection | Planned |
| AR-368 | Bounded session lifetime | Planned |
| AR-369 | Server-side session revocation | Planned |
| AR-370 | Refresh-token rotation | Planned |
| AR-371 | Refresh-token reuse detection | Planned |
| AR-372 | Single-use recovery credentials | Planned |
| AR-373 | Secure web session cookies | Planned |
| AR-374 | OS-protected native credential storage | Planned |
| AR-375 | Server-derived authorization context | Planned |
| AR-376 | Role and permission enforcement | Planned |
| AR-377 | Mandatory resource ownership checks | Planned |
| AR-378 | No implicit administrator access to private media | Planned |
| AR-379 | Account enumeration resistance | Planned |
| AR-380 | Administrator MFA for hosted production | Planned |
| AR-381 | Explicit authentication API contracts | Planned |
| AR-382 | Additive identity database schema | Planned |
| AR-383 | Centralized destination security policy | Planned |
| AR-384 | HTTP and HTTPS protocol allowlist | Planned |
| AR-385 | Scheme-default port policy | Planned |
| AR-386 | Private and prohibited destination blocking | Planned |
| AR-387 | Raw IP URL rejection in MVP | Planned |
| AR-388 | DNS resolution validation | Planned |
| AR-389 | Actual connection destination enforcement | Planned |
| AR-390 | Security validation on every redirect | Planned |
| AR-391 | Policy enforcement across all network consumers | Planned |
| AR-392 | Browser sandbox enforcement | Planned |
| AR-393 | Non-privileged browser execution | Planned |
| AR-394 | Browser context and state isolation | Planned |
| AR-395 | Browser permission restrictions | Planned |
| AR-396 | Browser egress enforcement | Planned |
| AR-397 | No unrestricted extractor infrastructure access | Planned |
| AR-398 | Runtime extractor output security validation | Planned |
| AR-399 | No DRM or access-control bypass | Planned |
| AR-400 | Trusted media processing executables | Planned |
| AR-401 | No shell-based media execution | Planned |
| AR-402 | Allowlisted media processing arguments | Planned |
| AR-403 | Isolated processor without external network access | Planned |
| AR-404 | Bounded native process execution | Planned |
| AR-405 | Filesystem path containment | Planned |
| AR-406 | Symbolic link and reparse-point protection | Planned |
| AR-407 | Safe output filename handling | Planned |
| AR-408 | Owner-isolated artifact storage | Planned |
| AR-409 | Authenticated encryption for sensitive data | Planned |
| AR-410 | Versioned encryption keys and rotation | Planned |
| AR-411 | External production secret storage | Planned |
| AR-412 | Explicit CORS and CSRF policies | Planned |
| AR-413 | Restrictive application security headers | Planned |
| AR-414 | Atomic rate limiting and resource quotas | Planned |
| AR-415 | Least-privilege database and queue access | Planned |
| AR-416 | Secure platform execution boundaries | Planned |
| AR-417 | Verified dependency and binary provenance | Planned |
| AR-418 | Restricted security audit and sensitive data redaction | Planned |
| AR-419 | Incident response and emergency containment controls | Planned |
| AR-420 | Mandatory security testing and production release gates | Planned |

### LLD-014 — Platform Adapters

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-014-D01 | Shared backend and five-platform architecture | Locked |
| LLD-014-D02 | Three primary client application codebases | Locked |
| LLD-014-D03 | Platform responsibility boundaries | Locked |
| LLD-014-D04 | Additive shared client monorepo packages | Locked |
| LLD-014-D05 | Platform capability matrix and runtime detection | Locked |
| LLD-014-D06 | Platform SDK architecture | Locked |
| LLD-014-D07 | Common platform adapter and dependency injection | Locked |
| LLD-014-D08 | Separate source download and device delivery | Locked |
| LLD-014-D09 | Delivery contracts and lifecycle | Locked |
| LLD-014-D10 | React web application architecture | Locked |
| LLD-014-D11 | PWA installation, caching and offline behavior | Locked |
| LLD-014-D12 | Electron desktop process architecture | Locked |
| LLD-014-D13 | Remote and local desktop execution modes | Locked |
| LLD-014-D14 | Restricted desktop IPC security | Locked |
| LLD-014-D15 | React Native mobile architecture | Locked |
| LLD-014-D16 | Android native transfer and storage adapters | Locked |
| LLD-014-D17 | iOS native transfer and file export adapters | Locked |
| LLD-014-D18 | Shared client state management | Locked |
| LLD-014-D19 | Platform-specific authentication adapters | Locked |
| LLD-014-D20 | Application lifecycle and reconnection | Locked |
| LLD-014-D21 | Notification architecture and privacy | Locked |
| LLD-014-D22 | Offline operation and recovery policy | Locked |
| LLD-014-D23 | Device delivery checkpoints and resume validation | Locked |
| LLD-014-D24 | File integrity and local publication | Locked |
| LLD-014-D25 | Shared design system and accessibility | Locked |
| LLD-014-D26 | Application packaging and distribution | Locked |
| LLD-014-D27 | Standard platform error contracts | Locked |
| LLD-014-D28 | 76 planned platform verification scenarios | Locked |
| LLD-014-D29 | Progressive platform implementation order | Locked |
| LLD-014-D30 | Architecture rules AR-421 to AR-470 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-421 | One shared backend across supported platforms | Planned |
| AR-422 | Three primary client application codebases | Planned |
| AR-423 | Shared web and PWA implementation | Planned |
| AR-424 | Shared Android and iOS React Native implementation | Planned |
| AR-425 | Platform-independent adapter contracts | Planned |
| AR-426 | Runtime platform capability detection | Planned |
| AR-427 | No server-only dependencies in clients | Planned |
| AR-428 | Shared client-core package | Planned |
| AR-429 | Separate platform SDK package | Planned |
| AR-430 | Shared design tokens | Planned |
| AR-431 | Platform-appropriate UI component packages | Planned |
| AR-432 | No duplicated backend business rules | Planned |
| AR-433 | Constructor-based platform adapter injection | Planned |
| AR-434 | Separate source download and device delivery | Planned |
| AR-435 | Capability-based delivery interfaces | Planned |
| AR-436 | Independent device delivery lifecycle | Planned |
| AR-437 | Browser-managed streaming delivery by default | Planned |
| AR-438 | No full-file memory buffering for large downloads | Planned |
| AR-439 | Explicit PWA caching policy | Planned |
| AR-440 | No sensitive service-worker caching | Planned |
| AR-441 | Offline shell without false offline execution claims | Planned |
| AR-442 | Restricted Electron renderer | Planned |
| AR-443 | Allowlisted preload bridge | Planned |
| AR-444 | Validated desktop IPC sender and payload | Planned |
| AR-445 | Separate desktop backend execution boundary | Planned |
| AR-446 | Authenticated remote desktop mode | Planned |
| AR-447 | Authenticated loopback local desktop mode | Planned |
| AR-448 | Reuse approved backend persistence architecture | Planned |
| AR-449 | Progressive standalone desktop provisioning | Planned |
| AR-450 | Native mobile transfer adapters | Planned |
| AR-451 | No mobile extraction browser or server processing engine | Planned |
| AR-452 | Android scoped storage | Planned |
| AR-453 | Minimum necessary Android permissions | Planned |
| AR-454 | iOS sandboxed file handling | Planned |
| AR-455 | OS-managed background transfer restrictions respected | Planned |
| AR-456 | Platform-specific secure credential adapters | Planned |
| AR-457 | No raw refresh credentials in desktop renderer | Planned |
| AR-458 | Serialized native credential refresh | Planned |
| AR-459 | Separate server and client state ownership | Planned |
| AR-460 | Authoritative state reconciliation after reconnect | Planned |
| AR-461 | Capability-aware local notifications | Planned |
| AR-462 | Privacy-preserving notification content | Planned |
| AR-463 | Explicit offline mutation policy | Planned |
| AR-464 | Versioned device delivery checkpoints | Planned |
| AR-465 | Asset identity verification before delivery resume | Planned |
| AR-466 | Native file integrity verification before publication | Planned |
| AR-467 | No false browser file-save confirmation | Planned |
| AR-468 | Accessible platform-appropriate user interfaces | Planned |
| AR-469 | Signed releases and verified application updates | Planned |
| AR-470 | Mandatory platform contract and OS integration testing | Planned |

### LLD-015 — Testing Architecture

| Decision ID | Approved decision | Status |
|---|---|---|
| LLD-015-D01 | Testing objectives and layered verification architecture | Locked |
| LLD-015-D02 | Testing technology stack | Locked |
| LLD-015-D03 | Testing directory architecture and ownership | Locked |
| LLD-015-D04 | Isolated environments and Docker-independent local testing | Locked |
| LLD-015-D05 | Deterministic testing principles | Locked |
| LLD-015-D06 | Unit testing architecture | Locked |
| LLD-015-D07 | Reusable contract testing architecture | Locked |
| LLD-015-D08 | Independent site-specific extractor testing | Locked |
| LLD-015-D09 | Fixture and authorized live website testing separation | Locked |
| LLD-015-D10 | Extractor certification and scalability verification | Locked |
| LLD-015-D11 | Real infrastructure integration testing | Locked |
| LLD-015-D12 | Database and migration testing | Locked |
| LLD-015-D13 | Queue and Job Management recovery testing | Locked |
| LLD-015-D14 | Controlled Network Engine testing | Locked |
| LLD-015-D15 | Media Format Engine testing | Locked |
| LLD-015-D16 | Download Engine integrity and recovery testing | Locked |
| LLD-015-D17 | Media Processor fixture and output testing | Locked |
| LLD-015-D18 | API contract and integration testing | Locked |
| LLD-015-D19 | Complete backend system testing | Locked |
| LLD-015-D20 | Platform-specific end-to-end testing | Locked |
| LLD-015-D21 | Security testing architecture | Locked |
| LLD-015-D22 | Property-based invariant testing | Locked |
| LLD-015-D23 | Performance testing and provisional targets | Locked |
| LLD-015-D24 | Resilience and fault-injection testing | Locked |
| LLD-015-D25 | Automated architecture rule enforcement | Locked |
| LLD-015-D26 | Requirements traceability matrix | Locked |
| LLD-015-D27 | Code coverage policy | Locked |
| LLD-015-D28 | Targeted mutation testing | Locked |
| LLD-015-D29 | Test identification and regression register | Locked |
| LLD-015-D30 | Standard test execution commands | Locked |
| LLD-015-D31 | CI/CD pipeline and execution schedule | Locked |
| LLD-015-D32 | Flaky-test management and evidence reporting | Locked |
| LLD-015-D33 | Definition of Done and production release gates | Locked |
| LLD-015-D34 | Progressive testing implementation | Locked |
| LLD-015-D35 | Architecture rules AR-471 to AR-530 | Locked |

| Rule ID | Approved rule | Verification state |
|---|---|---|
| AR-471 | Testing integrated throughout implementation | Planned |
| AR-472 | Layered testing architecture | Planned |
| AR-473 | Independent unit and integration test suites | Planned |
| AR-474 | Reusable module contract test suites | Planned |
| AR-475 | Mandatory architecture boundary enforcement | Planned |
| AR-476 | Package-owned tests | Planned |
| AR-477 | Central cross-module verification suites | Planned |
| AR-478 | Isolated testing environments | Planned |
| AR-479 | No production user data in automated tests | Planned |
| AR-480 | Docker-independent local testing support | Planned |
| AR-481 | Deterministic clock and identifier dependencies | Planned |
| AR-482 | Controlled randomness and reproducible seeds | Planned |
| AR-483 | Controlled network fixture infrastructure | Planned |
| AR-484 | Behavior-focused unit testing | Planned |
| AR-485 | Runtime contract compatibility verification | Planned |
| AR-486 | Independent extractor test suites | Planned |
| AR-487 | Mandatory extractor SDK certification | Planned |
| AR-488 | Website-specific fixture collections | Planned |
| AR-489 | Protected media rejection verification | Planned |
| AR-490 | Controlled authorized live smoke testing | Planned |
| AR-491 | Separation of extractor health and registry status | Planned |
| AR-492 | Affected extractor regression execution | Planned |
| AR-493 | Full applicable extractor release verification | Planned |
| AR-494 | Real infrastructure integration testing | Planned |
| AR-495 | Parallel test infrastructure isolation | Planned |
| AR-496 | Database constraint and transaction verification | Planned |
| AR-497 | Migration and upgrade-path testing | Planned |
| AR-498 | Queue duplicate delivery verification | Planned |
| AR-499 | Worker lease and fencing verification | Planned |
| AR-500 | Outbox recovery verification | Planned |
| AR-501 | Controlled network failure testing | Planned |
| AR-502 | Production security policies not globally disabled for tests | Planned |
| AR-503 | Media format normalization verification | Planned |
| AR-504 | Download byte and segment integrity testing | Planned |
| AR-505 | Real FFmpeg and FFprobe fixture testing | Planned |
| AR-506 | Semantic media output verification | Planned |
| AR-507 | OpenAPI and runtime contract consistency | Planned |
| AR-508 | Mandatory complete backend vertical-slice test | Planned |
| AR-509 | Platform-specific end-to-end testing | Planned |
| AR-510 | Actual OS integration verification | Planned |
| AR-511 | Security tests in authorized environments | Planned |
| AR-512 | Property-based invariant testing | Planned |
| AR-513 | Reproducible property-test failures | Planned |
| AR-514 | Measured performance acceptance criteria | Planned |
| AR-515 | Bounded resource consumption verification | Planned |
| AR-516 | Controlled resilience and fault-injection testing | Planned |
| AR-517 | Architecture rule traceability matrix | Planned |
| AR-518 | Implementation-to-verification evidence mapping | Planned |
| AR-519 | Reviewed code coverage thresholds | Planned |
| AR-520 | Targeted mutation testing | Planned |
| AR-521 | Stable verification scenario identifiers | Planned |
| AR-522 | Mandatory regression tests for reproducible defects | Planned |
| AR-523 | Standard test execution commands | Planned |
| AR-524 | Automated pull-request verification | Planned |
| AR-525 | Release-blocking mandatory CI checks | Planned |
| AR-526 | Controlled scheduled verification | Planned |
| AR-527 | Explicit flaky-test management | Planned |
| AR-528 | Versioned test execution evidence | Planned |
| AR-529 | Evidence-backed Definition of Done | Planned |
| AR-530 | Mandatory applicable production release gates | Planned |

## Next work

See [consistency review](adr/CONSOLIDATION-REVIEW.md), [implementation roadmap](IMPLEMENTATION-ROADMAP.md), and [traceability matrix](testing/TRACEABILITY-MATRIX.csv). Future approvals must append dated records, not overwrite this history.

2026-12-22 (F01.03 follow-up / F01.04 spike): user reported push completion; independently verified [workspace lock commit c57c054](https://github.com/yashwantkr002/UDM/commit/c57c05438defa24538071e863f53b6a6dc6934a3) with two local link entries and exact core -> contracts dependency. F01.03 real Windows clean-install/link output remains pending. Draft Turborepo config adds real manifest boundary checks, dependency ordering and local-only task caching; direct script fixture checks passed on scratch Linux Node 24.24.0 (two valid manifests, reverse peer dependency and wrong-version rejection). Pinned Turbo execution and cache hits remain unverified; no empty build or test tasks. No locked LLD/AR changes; CR-018/023 remain open; draft PR #1 not ready for merge.

2026-12-22 (F01.03 acceptance / F01.04 execution evidence): at [6b8631e](https://github.com/yashwantkr002/UDM/commit/6b8631e2cf15bec5688c26bab7a12177d3fbfc5f), Windows user terminal output confirmed npm ci (86 added; 89 audited; 0 vulnerabilities reported), both workspace realpath links, core -> contracts direction, two actual Turbo 2.11.17 tasks with correct dependency graph, strict environment and shared verifier hash input, 2/2 successful cold execution (0 cached, 3.002s), remote cache disabled, and clean synchronized branch. The proposed --force invocation failed due to conflict with --cache; corrected preflight command to repeat the normal graph:verify command. F01.03 accepted; F01.04 cache-hit replay remains pending. No locked LLD/AR IDs changed; CR-018/023 remain open.

2026-12-22 (F01.05 spike): user requested start before local cache replay was supplied; F01.04 remains pending replay. Added strict ES2022/NodeNext ESM base and per-package compilation config, root-only compiled public exports, preliminary generic internal Result and application-owned Clock port, actual core -> contracts source import, Turbo build/typecheck and compiler fixtures. Scratch runtime proof via native Node type stripping (not compiler) passed root export/deterministic clock and both rejected deep imports; actual TypeScript 7.1.2 build, negative type fixtures and Windows Turbo evidence pending. Supports LLD-001-D04, LLD-002-D01/D02 and partial verification planning for AR-014/015/481; all original IDs/statuses retained. CR-018/023 open; do not merge draft PR #1.

2026-12-22 (F01.05 fixture correction): Windows user output at `02346ae` showed build 2/2 cache hits and success (88 ms), remote cache disabled, then nine TS1295/TS1287 errors in root type fixtures. Runtime smoke was not reached. Added test-local private ESM package metadata; no strict flag weakening or dependency change. Post-fix `types:verify`, standalone typecheck and workspace task cache replay evidence pending. Original rule/decision IDs unchanged; CR-018/023 open.

2026-12-22 (F01.04/F01.05 follow-up; F01.06 spike): user reported "pass" after fix `78a3f339631a9563e7d1ce1d330bd4894f9c8b2c` and requested verification commands; user-reported completion only, not exact terminal evidence. Implemented dependency-cruiser rule config and fail-closed source graph/entrypoint validation plus temporary negative fixtures for real source dependency violations. Scratch script syntax and synthetic policy checks passed (two allowed, six rejected). Pinned analyzer execution and actual rejection fixtures pending Windows output; scope limited to current contracts/core packages. Original LLD/AR IDs/statuses unchanged; CR-018/023 open.

2026-12-22 (F01.06/F01.07): user reported "done" after architecture gate instructions; exact analyzer report not supplied. Added explicit isolated Node Vitest configuration and 16 deterministic package-owned cases (FND-UNIT-001–016), run through compiled public entrypoints after build. Native Node type-stripping parser and 16 equivalent scratch assertions passed, not Vitest runner execution. Windows exact test evidence, coverage policy and CI pending; no original LLD/AR/VER ID or verification status changed; CR-018/023 open.

2026-12-22 (F01.07/F01.08): user reported "pass" after npm test at `b962b91f5b13cbfa9be89b48b1c887661b177421`. Added provisional Biome 2.6.11 exact dev pin, config, non-mutating lint/format quality gates and explicit formatter-write command; scope includes JS/TS/JSON, excludes generated content and lockfile; intentional negative type fixture excluded from lint only. Actual npm lock regeneration, Windows CLI checks and reviewed formatter baseline pending; no existing pins or locked decisions/AR/VER statuses changed. CR-018/023 open; draft PR remains blocked for merge.


2026-12-22 (F01.08/F01.09 evidence): Windows evidence after F01.08: user supplied actual npm install (91 packages audited, zero reported vulnerabilities), formatter (24 files, 16 fixed), lint (23 files, no warnings/errors), and format check (24 files, no changes). Remote lock and formatting reviewed at `7812c3df7172b6bfb5d811f2375edc06ae8026ce`: Biome 2.6.11 and its ten platform CLI packages added, existing dependency entries unchanged, registry integrity fields and both workspace links retained. Subsequent push reported by user; detailed post-format regression command logs not supplied.

F01.09 introduces Foundation CI on pull requests targeting main and pushes to main: Ubuntu 24.04 x64 and Windows 2025 x64, exact candidate Node 26.15.0/npm 12.2.0, committed npm lock, no shared package-manager cache, local-only Turbo cache, full-SHA-pinned checkout/setup-node actions, read-only contents permission and no checkout credential persistence. Gates: clean installation, tool versions, workspace links, lint/format, graph preview and two executions, build, strict typecheck, public contracts, positive/negative dependency boundaries, unit tests, high-or-critical npm audit threshold, clean working tree. YAML parsed, all invoked npm scripts exist and embedded shell syntax checked before commit. Hosted results pending; repeated graph logs require review for replay evidence. No branch protection, deployment, macOS or mobile validation claimed. CR-018/023 remain open, no AR/VER status promoted.


2026-12-22 (F01.09 verified): GitHub [Foundation CI run 50998467352](https://github.com/yashwantkr002/UDM/actions/runs/50998467352) attempt 1 succeeded on PR #1 at `9ac6db5b91b38f71076c51f423a9af291b4cfe55`, completed 07:17:38 UTC (12:47:38 IST). Both job summaries and logs inspected: Windows 2025 x64 job 157445555088; Ubuntu 24.04 x64 job 157445555317. Each ran exact Node 26.15.0/npm 12.2.0 and the seven pinned development packages; clean npm ci, workspace checks, lint/format, graph preview, 2/2 cold workspace tasks (0 cached), 2/2 repeat hits, build, typecheck, compiled public contracts (both deep imports rejected), real source graph with zero violations and all seven negative boundary checks (including type-only reverse and physical dist bypass), two Vitest suites (9 Result + 7 Clock tests, 16/16 per runner), npm audit (0 vulnerabilities reported) and clean working tree all passed. This proves the current foundation scope, not all future packages or platform/production/security behavior. User supplied a clean, fast-forward synchronized local status at the tested head.

CR-018 foundation compatibility evidence ready for review; staged qualification proposed. CR-023 baseline ID and rule wording audit passed; exact decision links and original regression case mapping unresolved. See FOUNDATION-PREFLIGHT for proposals. 27 open CRs unchanged. No changes to locked IDs, AR/VER statuses or product implementation state.


2026-12-22 (F01.10, user approvals): CR-018 staged toolchain qualification and CR-023 versioned replacement catalog approach explicitly approved and locked as ADR-002/003. 25 design-open items (17 P0, 8 P1); no original locked decision/AR/VER IDs or rule statuses changed. Mapped 530 ARs to specific decision IDs and governing rule-set decisions (semantic reconstruction, not historical provenance); 10 remaining decisions have independent review intents. 564 catalog entries: 530 rule intents, 10 decision-only intents, 16 existing FND-UNIT cases and 8 scoped architecture checks (one positive and seven negative). 540 planned, 24 historical scoped passes; no full AR promoted. New dependency-free `traceability:verify` validates 286/530 IDs, locked digest, references, complete catalog coverage and fail-closed negative cases. Local Node 24.24.0 verification passed; pinned CI and mapping review pending. Preserve the distinction between policy approval, catalog consistency and feature verification. F01 acceptance and draft PR merge remain gated.


2026-12-22 (F01.10 initial CI): [run 51001014675](https://github.com/yashwantkr002/UDM/actions/runs/51001014675) at `bf8edb5` reported Linux lint success and one Biome formatting failure in the new verifier; traceability step not reached. Applied only formatter-specified whitespace/line wraps; local traceability and negative checks passed again. No gate, mapping, status, or dependency weakened. Rerun hosted CI pending.


2026-12-22 (F01.10 hosted evidence): [Foundation CI run 51001221962](https://github.com/yashwantkr002/UDM/actions/runs/51001221962) on `e6934a07ce1a6c49b3ea4f90feed74089e7bac3b` completed successfully at 07:34:18 UTC. Both Ubuntu 24.04 x64 job 157454549768 and Windows 2025 x64 job 157454550425: all steps succeeded, including quality and `npm run traceability:verify`. Actual logs confirm 286 decisions, 530 AR/VER pairs, 564 entries, 540 planned, 24 historical scoped passes; rejection of all 13 negative mutations, and malformed CSV rejection by assertion. Both runners also passed 16/16 unit tests and current foundation gates, zero npm vulnerabilities reported. Structural validation verified; semantic mapping is authored against the reconstructed text and still subject to review; do not claim historical equivalence or full AR execution. All 530 AR statuses planned. No F01 acceptance or merge yet; shared foundation scope and coverage/release gates remain.


2026-12-22 (F01.10 local acceptance evidence): User Windows output at `078419a` confirmed fast-forward, clean synchronized branch, 286 decisions, 530 AR/VER IDs, 564 catalog entries, all 13 negative mutations rejected, lint and formatting passed. Latest documentation-only hosted run [51001675517](https://github.com/yashwantkr002/UDM/actions/runs/51001675517) also succeeded.

2026-12-22 (F01.11 application foundation): F01.11 introduces foundation-safe fixed-code/message/non-retryable failure descriptors (no arbitrary cause or data), strict explicit positive-safe-integer operation timeout validation, injected Clock and UUIDv4 IdGenerator ports, and immutable internal operation context with start/deadline UTC values. Configuration is snapshotted; unknown fields/accessors/inherited fields/invalid budgets fail closed. Adapter exceptions are converted to fixed diagnostics; deadline overflow and malformed IDs rejected. Node composition smoke outside shared packages wires new Date and randomUUID; actual API/worker composition roots, environment loading, timer/AbortSignal enforcement and public error/HTTP schemas remain gated. Existing Result/Clock contracts unchanged, no new dependencies or lock changes. Added 22 unit cases FND-UNIT-017–038 (38 total, planned until pinned run), compile contract and real source graph assertions. Local scratch Node 24 type-stripped equivalent runtime and composition assertions passed (not pinned tsc/Vitest). No AR-level promotion; semantic traceability and coverage policy review still pending. See [shared application foundation](foundation/SHARED-APPLICATION-FOUNDATION.md). Catalog now 586 entries, 562 planned and 24 historical scoped passes. All 530 ARs remain Planned. No design IDs, dependency versions or locked schema changes. F01 not accepted and PR remains draft.


2026-12-22 (F01.11 first hosted attempt): [CI run 51003495355](https://github.com/yashwantkr002/UDM/actions/runs/51003495355) at `7889c92` stopped at Biome formatting on Linux (three files) and an informational template literal finding in the newline-invalid-ID test. Applied exactly the formatter line wraps and equivalent test literal; no checks/fixtures or implementation behavior weakened. Pinned rerun pending.


2026-12-22 (F01.11 actual hosted verification): [Foundation CI run 51003720500](https://github.com/yashwantkr002/UDM/actions/runs/51003720500) at `4274b343866b3db87f6eb85c6edecbd838dc5768` completed successfully at 07:48:51 UTC. Ubuntu 24.04 x64 job 157462721421 and Windows 2025 x64 job 157462720996 both passed every step: exact pinned tools, clean install, quality, traceability gate (586 entries before evidence promotion), graph, build, standalone typecheck and expected-negative type contracts, Node composition smoke and rejected public deep imports, expanded real source graph and original seven negative boundary checks, 5 test files / 38 of 38 tests (3 failure, 5 config, 14 context, 7 Clock, 9 Result) on EACH runner, audit with zero vulnerabilities reported, clean status. Actual job logs reviewed. Promoted only FND-UNIT-017–038 to passed-scoped with tested commit/source/run; catalog now 586 entries: 540 planned, 46 scoped passes (38 unit + 8 architecture assertions). All AR/VER statuses remain Planned. This is proof of the internal foundation scope, not a production API/worker composition root, timer enforcement, database/network policy or HTTP error/schema acceptance. Coverage threshold and semantic mapping review remain before F01 acceptance. No feature merge.

2026-12-22 (F01.12 started): previous user-reported local completion noted; hosted documentation head `7d2b87d` was green (run 51004107007). Added separate source coverage configuration, exact provider/lock preflight and report-scope validation, keeping compiled unit suite untouched. Candidate provider `@vitest/coverage-v8@5.1.2` requires genuine npm install/lock and real Windows measurement before CI coverage enforcement. Proposed per-file floors (90% lines/statements/functions, 85% branches) are not approved or measured; no threshold gate enabled. Scratch syntax and synthetic scope controls passed (complete source set accepted; missing logic source, compiled file, bad denominator and zero executable counts rejected), not Vitest coverage evidence. Initial AR-001–024 and selected LLD-015 semantic mapping review and remaining acceptance gates recorded in [foundation acceptance](foundation/FOUNDATION-ACCEPTANCE.md). 586 catalog entries, 46 scoped historical passes and 530 planned ARs unchanged. No merge or F02 start.

2026-12-22 (F01.12 provider lock and measurement CI): user reported local verification PASS and supplied clean synchronized branch status. Exact remote npm-generated manifest and lock entries for `@vitest/coverage-v8@5.1.2` verified at `832c4098b5554058c0b2c6600513c6d3e1229aad`; [existing Foundation CI run 51013186548](https://github.com/yashwantkr002/UDM/actions/runs/51013186548) succeeded with the new dependency. That run did not execute coverage. Added the existing `coverage:measure` command and JSON summary reporting to both pinned CI runners, after compiled unit tests. Measurement and report scope are mandatory on the next CI run, numeric floors still proposed and not enabled; actual coverage/OS results and artifact retention qualification pending. No original rule verification status promoted.

2026-12-22 (F01.12 measured coverage and candidate threshold enforcement): Windows-local report provided by user and independently matching pinned Windows/Linux CI run [51013655973](https://github.com/yashwantkr002/UDM/actions/runs/51013655973) at `077333a7c2598417c3982757b901fda604c16add` (Linux job 157495940085, Windows job 157495940696). Both compiled and source-coverage suites passed (5 files, 38 unit cases each); source scope seven files, five executable, lines 47/47, statements 54/54, functions 9/9, branches 40/40 on BOTH runners. Two forwarding barrels have zero counters for every metric, not uncovered behavior. This step adds mandatory candidate `coverage:verify` per-file numeric thresholds (90% lines/statements/functions, 85% branches), insists on all seven/current source reports and verifies forwarding-only barrels before allowing zero denominators. Ten tooling gate controls passed in scratch Node 24.24.0; pinned runner verification pending. Separate compiled unit tests unchanged. Pin official upload-artifact v7.0.2 at `cf430e030ddbb5b0abf93d22962f4752f3646cd9` for per-OS JSON summaries with 14-day retention (candidate operational setting; actual upload pending). Thresholds are enabled on the draft branch for qualification, not policy-locked until owner approval. 586 catalog entries, 46 scoped historical passes and all 530 AR/VER rows Planned unchanged; tooling controls are not additional product unit tests. No merge/F02 start.

2026-12-22 (F01.12 hosted threshold qualification): user reported local commands completed; exact new local console output not provided. Independently verified [Foundation CI run 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8b97e90a896cc46e31e7353c36c82c4ad8` (Ubuntu 24.04 x64 job 157498766575, Windows 2025 x64 job 157498767181). Each runner passed all steps, including 38/38 compiled unit cases, 10/10 coverage tooling controls, 38/38 source-coverage cases (same unit suite, not extra unique product tests), source scope and candidate 90/90/90/85 per-file floors, zero npm vulnerabilities reported, clean status. Both reports measured 47/47 lines, 54/54 statements, 9/9 functions and 40/40 branches over five executable TypeScript files; two reviewed forwarding barrels have zero counters. Uploaded JSON artifacts: Linux 17528026472 and Windows 17526584332, expiring 2027-01-05 (14-day retention); exact run and measured counters retained here independently of artifact expiry. No full AR/VER promoted; 286 decisions, 530 planned AR/VER pairs, 586 catalog entries and 46 scoped historical passes unchanged. Candidate threshold qualification complete for F01 scope; owner policy approval, F01 acceptance and merge still pending.

## Additive foundation acceptance decisions — locked 2026-12-22 IST

| ID | Decision | Status |
|---|---|---|
| F01-AD-001 | Per executable source file: 90% lines/statements/functions, 85% branches; reviewed zero-denominator handling | Locked |
| F01-AD-002 | Per-OS coverage summary artifact retention 14 days; durable numeric evidence in docs | Locked |
| F01-AD-003 | Phase-wise semantic traceability review before dependent implementation | Locked |


2026-12-22 (F01 acceptance and policy lock): project owner explicitly approved F01-AD-001 (per-file 90% lines/statements/functions, 85% branches), F01-AD-002 (14-day coverage summary retention), and F01-AD-003 (phase-wise semantic mapping review) and requested F01 acceptance/remaining merge-gate verification. Recorded all three in [ADR-004 (F01 policies)](adr/ADR-004-FOUNDATION-ACCEPTANCE-POLICY.md). Foundation implementation and scoped technical acceptance approved: [run 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8` and documentation-head [run 51015158307](https://github.com/yashwantkr002/UDM/actions/runs/51015158307) at `728f6d79e76c12d73f0c9afaac85a72402427262` passed on both pinned OS runners. CR-018 qualified in F01 only, CR-023 F01-scope review accepted; subsequent phase-specific semantic/fixture reviews remain mandatory. 286 original LLD decisions, 530 planned AR/VER IDs, 586 catalog entries (46 scoped historical passes) unchanged; F01-AD IDs are separate additive operational decisions. 25 design-open CRs remain. PR #1 unmerged; final policy-record head requires CI. No review submissions or unresolved threads were returned; mergeability observed, not a substitute for required branch checks. No authenticated branch protection/ruleset visibility: connector lacks that endpoint and settings browser returned signed-out 404, not proof of absence. Verify both classic branch protection and active rules before merge; no settings changed, no merge authorization inferred. F02 implementation remains blocked until foundation integration and CR-002/007 approvals.

2026-12-22 (F01 merge gate, owner-supplied authenticated CLI evidence): `gh api repos/yashwantkr002/UDM/branches/main/protection` returned `Branch not protected` HTTP 404; `gh api repos/yashwantkr002/UDM/rules/branches/main` returned `[]`. This confirms no classic protection or active ruleset for `main` at observation, not a permissions-only inference. Repository metadata independently confirms public repository, default `main`, connector admin permission. Policy-record CI [51015947596](https://github.com/yashwantkr002/UDM/actions/runs/51015947596) at `778229cfed02f346a27913150eb8957a2c49015f` passed both OS jobs/all steps. Technical acceptance remains locked under ADR-004. Proposed new F01 merge-control policy (not approved): require PR and both Foundation matrix check runs, strict current-base checks, resolved review conversations, no force pushes/deletions, enforce for administrators/no bypass; zero mandatory independent approvals while single-maintainer (owner explicit merge authorization still required, consider independent approval when reviewers exist). Prefer one active `main` ruleset, verify effective rules and exact check identities before merge. No settings changed, no merge/F02 implementation started.

## Additional approved merge-control policy

| ID | Decision | Status |
|---|---|---|
| F01-AD-004 | Active main PR/CI, strict base, thread resolution, no force/deletion/bypass, zero independent approvals in single-maintainer workflow | Locked |


2026-12-22 (F01 main merge-control policy approved and configured): owner explicitly approved the proposed ruleset and requested configuration/verification before F01 merge. Approved policy recorded as ADR-005 / F01-AD-004. Owner authenticated CLI output confirms active `UDM Main Protection` ruleset ID 30202300 and effective rules on `main`: deletion and non-fast-forward denied, PR required, zero required independent approvals, resolved review threads required, both exact Foundation OS checks bound to GitHub Actions integration ID 15368, strict current-base checks true. GitHub reports `require_extra_approval_for_unattributed_changes: true` alongside zero mandatory approvals; no nonzero review floor is configured. Full ruleset-detail output verifying `bypass_actors` is still requested (effective rules response omits it); do not infer absence of bypass from this response alone. Latest prior head [CI 51016899586](https://github.com/yashwantkr002/UDM/actions/runs/51016899586) at `d42a0b1cca67a3e25e38e3931bcbe7ae959f147d` passed both OS jobs. Owner authorized merge only after full ruleset and final-head CI verified. PR #1 remains draft/unmerged; no feature work started.

2026-12-22 (F01 merge protection verified in owner-authenticated CLI): full ruleset detail for ID 30202300 (`UDM Main Protection`) confirms repository source, branch target only `refs/heads/main`, empty exclude list, `enforcement: active`, `bypass_actors: []`, `current_user_can_bypass: never`; deletion/non-fast-forward rules, pull-request/thread-resolution requirements, zero independent approval count, and strict required Foundation checks with GitHub Actions integration ID 15368 match F01-AD-004. This closes the ruleset-configuration evidence gate using owner-provided authenticated output (connector does not independently expose settings). All 286 locked LLD decisions, 530 planned AR/VER pairs, 586 catalog entries and 46 scoped historical passes remain unchanged. Owner previously authorized normal merge after ruleset verification and green final head; no bypass or direct main push permitted. Actual integration result is recorded in GitHub PR #1; this record precedes integration and the final commit's CI. CR-002/007 still block dependent F02 implementation.

2026-12-22 (F02.01 proposal): F01 integrated normally via PR #1 into protected main at `bcc595e0bd818ef22b263f4e09363b770c291cd0`, final head CI 51018647610 and [main CI 51019056878](https://github.com/yashwantkr002/UDM/actions/runs/51019056878) passed both OS jobs. F02 design review started on separate branch. Proposed ADR-006 for CR-002 and ADR-007 for CR-007, 12 proposed F02-AD-001–012 decisions covering URL identity, scoped ports/routing, connection security and browser qualification boundary; concrete planned cases and delivery gates in docs/foundation/F02-DESIGN-ACCEPTANCE.md. No feature code, dependency or locked LLD/AR/VER/catalog changes; both CRs remain OPEN pending explicit owner approval. F01 remains accepted/integrated; no new AR pass claims.

2026-12-22 (F02.01 owner approval): CR-002 and CR-007 explicitly approved and locked as ADR-006 and ADR-007; F02-AD-001–012 locked as additive decisions. F02.01 design gate is complete; F02.02 pure URL Analyzer implementation authorized. 5 of 28 CRs design-approved, 23 design-open (15 P0, 8 P1). The 286 original LLD decisions and all 530 AR/VER pairs remain unchanged and planned; design approval is not implementation or security verification. Dependent network, routing, browser and production isolation gates remain. PR #2 remains draft on `feat/f02-routing-foundation`.

## F02 additive locked decisions (ADR-006/007)

| ID | Decision | Status |
|---|---|---|
| F02-AD-001 | One untrusted absolute HTTP(S) URL. Use WHATWG URL. Strict pre-parse input checks and exact resource preservation. | Locked |
| F02-AD-002 | Separate internal immutable analyzed URL data, operation-scoped policy context, and network-engine-owned one-attempt connection authorization. No client minting or serialization of grants. | Locked |
| F02-AD-003 | Routing admits registered site, registered short-link resolution, explicitly authorized direct media, or typed rejection. A registered-site outcome is authoritative, not a direct/alternate fallback. | Locked |
| F02-AD-004 | Redirect resolution is explicit, bounded, revalidated and role-scoped. Registered short links may lead only to explicitly designated site routes in the initial implementation. | Locked |
| F02-AD-005 | Application-owned SDK ports use constructor DI, explicit operation deadline/cancellation, internal redacted errors and bounded HTTP response ownership. No Node/Playwright types in portable contracts. | Locked |
| F02-AD-006 | BrowserPort has engine-owned, restricted session leases and fresh job context; actual adapter/egress isolation remains a separate F05 qualification. | Locked |
| F02-AD-007 | Exact origin and purpose-specific destination policy, default deny; URL analyzer and outbound network enforcement are independent. | Locked |
| F02-AD-008 | Authoritative A/AAAA resolution at every physical connection attempt; all permitted records must pass normalized address classification, fail closed on mixed/unknown answers. | Locked |
| F02-AD-009 | One-attempt engine-private destination grant with validated numeric peer; no uncontrolled re-resolution, proxy, retry or connection reuse; actual socket peer and TLS hostname verification required before HTTP bytes. | Locked |
| F02-AD-010 | Every redirect/request/retry/manifest/segment/source refresh uses the same policy pipeline and original scope/budget; credentials and sensitive diagnostics excluded. | Locked |
| F02-AD-011 | Browser and native media boundaries require real execution isolation/egress proof; unavailable where isolation cannot be guaranteed; test-specific fixtures never relax production policy. | Locked |
| F02-AD-012 | Bounded resource policy, fail-closed cancellation/cleanup and mandatory denial-path, actual-socket and architecture tests before trusting any network feature. | Locked |

2026-12-22 (F02.02 implementation candidate): pure `@udm/core` URL Analyzer and its public types, 19 planned catalog unit cases, compiled export/type checks and architecture edge added on PR #2. No new dependency, no network or extractor behavior. Local scratch Node 24.24.0 results under a Node assertion adapter (not pinned Vitest) passed all 19 fixtures and runtime export smoke; catalog structural gate passed (605 entries, 559 planned, 46 historical scoped passes). Actual pinned Windows/Linux CI and coverage evidence pending before accepting or promoting scoped cases. All 530 AR/VER remain planned.

2026-12-22 (F02.02 pinned technical verification): [Foundation CI 51023814371](https://github.com/yashwantkr002/UDM/actions/runs/51023814371) at `bb657f2bd29325cbd4a90072d6352ca3b5cc959f` passed both Ubuntu 24.04 x64 (job 157530229237) and Windows 2025 x64 (job 157530228518). Both jobs: six unit suites, 57/57 tests including all 19 new URL Analyzer fixtures; strict build/type/public export and architecture checks, lint/format, traceability and negative cases, 10 coverage controls, audit (0 vulnerabilities reported) and clean status. Both source coverage runs executed the same 57 unit tests; URL analyzer measured 56/56 lines, 72/72 statements, 6/6 functions, 79/79 branches; aggregate 103/103 lines, 126/126 statements, 15/15 functions, 119/119 branches across six executable files + two forwarding barrels. Coverage artifact IDs Linux 17532412208, Windows 17532610841; 14-day retention to 2027-01-05. Prior runs 51023408152 (test fixture global name lint) and 51023603621 (format) failed and were corrected without disabling any gate. Mark only UDM-R1-F02-URL-001–019 passed-scoped with exact source/commit/run evidence. Catalog 605 entries: 540 planned, 65 historical scoped passes. All 286 original LLD decisions and 530 planned AR/VER pairs preserved. F02.02 pure syntax scope technically verified, F02.03 destination policy next; no network, route, cancellation at async boundaries, production egress or download capability verified. Evidence-record commit requires its own CI. PR #2 remains draft.

2026-12-22 (F02.03a candidate): F02.02 evidence-record head `1d3f776a57a84b49d2f9126ab176b6670d0e0d0a` [CI 51024261902](https://github.com/yashwantkr002/UDM/actions/runs/51024261902) passed. Admit `@udm/network-engine` under ADR-006/007, with workspace-lock, architecture/negative fixtures and coverage roots expanded; no third-party dependency. F02.03 split into (a) offline IP/CIDR classifier and complete A/AAAA answer-set validation, then (b) exact origin/purpose/resource scope, trusted resolver port, budget/cancellation, one-attempt grants and revocation. 20 versioned F02.03a cases planned; 625 catalog entries (560 planned, 65 scoped historical passes). No AR/VER changed. No live DNS, HTTP, transport, grant, routing or IPv6 connection enabled. Actual pinned CI required.

2026-12-22 (F02.03a pinned scope evidence): [Foundation CI 51027588733](https://github.com/yashwantkr002/UDM/actions/runs/51027588733) at `719d1d62ca1bf5bcd7fbecf9d9505e1892a30dbc` passed Ubuntu 24.04 x64 job 157543085837 and Windows 2025 x64 job 157543085150. Both: 8 suites, 77/77 unit cases (20 new IP/answer-set cases), same suite re-executed for coverage; 10 coverage control tests; 3 workspace links; strict build/type/public exports, source dependency graph plus 3 new negative dependency checks, lint/format, traceability, audit (0 vulnerabilities reported), clean working tree. Both aggregate counters: 225/225 lines, 280/281 statements, 35/35 functions, 235/236 branches. All executable files meet approved per-file floors. Network address-policy.ts lines 29/29, statements 32/33, functions 7/7, branches 12/13; the unexecuted branch is the fail-start safeguard for an invalid hard-coded range. DNS answer validator 38/38 lines, 50/50 statements, 2/2 functions, 38/38 branches. IP parser 31/31 lines, 41/41 statements, 7/7 functions, 36/36 branches. Retained summary artifacts Linux 17534186868, Windows 17533952929 (expiry 2027-01-05). Earlier CI 51026918848 (lint), 51027165823 (format), 51027354832 (normalized builtin graph edge) failed; corrected without disabling gates. Only 20 cases promoted passed-scoped, to 625 entries (540 planned, 85 historical scoped passes). Original 286 decisions and 530 planned AR/VER records unchanged. F02.03a offline scope verified; F02.03b scope/resolver port/grant, DNS provenance, real transport and production isolation remain unimplemented/unverified. Evidence-record commit requires its own CI; PR #2 remains draft.

2026-12-22 (F02.03b1 candidate): F02.03a evidence-record head `dfd2163ac4f766e9bfa8576919d618fd7a852cc8` [CI 51028099799](https://github.com/yashwantkr002/UDM/actions/runs/51028099799) passed both pinned OS jobs. Split F02.03b into b1 (engine-private exact resource/operation scope) and b2 (trusted bounded resolver and one-use connection grants), so resolver/transport authorization cannot depend on an unverified scope. b1 implements per-route/purpose/revision scope identity, exact canonical method+resource entries, strict runtime reanalysis, immutable snapshots, special local-use hostname rejection, finite physical attempt reservation, absolute + monotonic deadline with permanent clock-failure expiry, cancellation and whole-scope revocation. Handle identity is unique per scope and useless if copied/serialized. No scope factory or handle exported through package root. Conservative initial scope configuration supports up to 256 exact resource/method pairs, explicit positive safe-integer attempts, supported purpose enumeration, and operation budget representable by Node's timer (2,147,483,647 ms maximum); no wildcard/prefix matching or extractor-supplied policy. These are internal F02 bounds, not final transfer quotas or new public API fields. Cancellation and revocation signals propagate; active deadline timer and actual resolver await cleanup arrive in b2. No DNS/HTTP, grant, real socket, redirect, registry, production egress or browser capability. 17 planned scoped fixtures (F2-NET-001 and limited F2-NET-004 policy portion); 642 catalog entries, 557 planned and 85 historical scoped passes. All 286 original decisions, 530 AR/VER pairs and 5 approved CRs unchanged. Pinned CI must pass before promoting cases.

2026-12-22 (F02.03b1 pinned scope evidence): [Foundation CI 51030980609](https://github.com/yashwantkr002/UDM/actions/runs/51030980609) at `38f51ea2b0ae28f9e35556c83ac63114a65cbcd5` passed Ubuntu 24.04 x64 job 157554648871 and Windows 2025 x64 job 157554648362. Both: 9 suites, 94/94 unit cases (17 new operation-scope cases) against compiled modules, same 94 re-executed for source coverage, public export privacy, strict build/typecheck, graph/architecture checks and negative fixtures, lint/format, traceability and 10 coverage controls, audit (0 vulnerabilities reported), clean source tree. Aggregate counters on both OS: lines 303/303, statements 373/374, functions 49/49, branches 320/321; operation-scope.ts lines 78/78, statements 93/93, functions 14/14, branches 85/85. Every executable file meets ADR-004 floors. Coverage summary artifacts Linux 17533574285, Windows 17534064025 (expiry 2027-01-05). Prior candidate CI 51030747397 failed the formatter; corrected with the pinned formatter diff and template-literal lint improvements without bypass. Promote only UDM-R1-F02-SCOPE-001–017 as passed-scoped, resulting in 642 cases (540 planned, 102 historical scoped passes). Original 286 decisions and 530 planned AR/VER records unchanged; 5 approved CRs and 23 design-open CRs unchanged. F02.03b1 exact scope verified; b2 resolver provenance, cancellation timer around asynchronous work, one-use grants and consumption checks remain pending. No live DNS or transport, actual peer verification, production egress or browser claim. Evidence-record head requires CI; PR #2 stays draft.

2026-12-22 (F02.03b2 candidate): F02.03b1 evidence-record head `47ddbcd640f1c66c082db067e6fdbd93f426f11c` [CI 51031401125](https://github.com/yashwantkr002/UDM/actions/runs/51031401125) passed both pinned OS jobs. Implement attempt authority inside network-engine, constructing its own exact operation scope and immutable address policy, selecting only a deterministic peer from the entire validated A/AAAA result. The trusted injected resolver port receives only the absolute canonical DNS hostname (terminal dot) and per-acquisition abort signal; bound callable captured at composition, no resolver accepted from request/extractor. Explicit positive integer acquisitionTimeoutMs up to 30,000 ms (initial conservative internal guardrail, not final purpose-specific quota), never extending the original operation budget. Timer, cancellation and revocation settle the engine wait and abort the resolver signal; timer/listener removed on settlement, late completion/rejection cannot issue a grant. An uncooperative resolver cannot be forcibly stopped by this in-process boundary; adapter qualification must prove bounded cooperative I/O independently. No production resolver, CNAME/authoritative NODATA provenance, system DNS or live requests. One-use weak-map grant bound to scoped request, operation/route/purpose/revision, scheme/hostname/port, exact selected numeric peer and original monotonic acquisition deadline; runtime identity required, consume burns on any attempt against a known grant, reauthorizes exact candidate, checks live deadline/revocation and reclassifies the peer; actual dial must follow immediately in engine-owned F02.04 transport. Revocation tightens whole affected scope; dynamic distribution of policy revocation is later composition work. No package-root exports, dependencies, raw network use, fallback or transport. 21 planned controlled fake-resolver cases; 663 catalog entries (561 planned, 102 historical scoped passes). All 286 original decisions, 530 AR/VER pairs, 5 approved and 23 open CRs unchanged. Pinned CI required before case promotion; no production security claim.

2026-12-22 (F02.03b2 pinned scoped evidence): [Foundation CI 51033740952](https://github.com/yashwantkr002/UDM/actions/runs/51033740952) at `1c5da79a5176b31eeb6637f0beae28c5a7aac0f8` passed Ubuntu 24.04 x64 job 157564098493 and Windows 2025 x64 job 157564097998. Both: 10 suites, 115/115 unit cases (21 new fake-resolver/one-use-grant fixtures) against compiled modules and same 115 re-executed for source coverage; architecture and negative guards, public export privacy, strict build/typecheck, lint/format, traceability and 10 coverage controls, audit (0 vulnerabilities reported), clean source tree. Aggregate coverage lines 380/382, statements 466/473, functions 60/60, branches 370/377. New attempt-authority.ts lines 77/79 (97.46%), statements 93/99 (93.93%), functions 11/11 (100%), branches 50/56 (89.28%); all executable files pass ADR-004 per-file floors. Coverage summary artifacts Linux 17534724222, Windows 17536014311 (expiry 2027-01-05). Initial candidate CI 51033460102 failed formatter; pinned-format correction passed without disabling any gate. Promote only UDM-R1-F02-GRANT-001–021 to passed-scoped: 663 catalog cases (540 planned, 123 historical scoped passes). Original 286 decisions and 530 planned AR/VER records unchanged; 5 approved and 23 design-open CRs unchanged. F02.03b2 fake-resolver/grant scope verified; no real DNS adapter/provenance, actual TCP/TLS/HTTP or peer proof, no production egress/isolation, no browser capability. A resolver ignoring abort may continue outside the settled wait and cannot mint a grant; actual adapter qualification must prove cooperation and authoritative answer classification. F02.04 must qualify resolver and explicit numeric socket/peer/TLS path before any HTTP bytes, bounded response/redirect controls and actual-socket evidence. Evidence record head requires CI; PR #2 stays draft.

2026-12-22 (F02.04 candidate). Added private DNS-over-TCP and bounded HTTP/1.1 adapters. The DNS endpoint is a separately provisioned, trusted numeric infrastructure service. Tests use a disposable loopback server. Reject unauthenticated assumptions about negative answers by requiring AA, NOERROR, a matching SOA and no alias on the negative branch. This conservative subset rejects ordinary recursive negatives without AA, AAAA transport, unresolved CNAME negatives, extra sections and ambiguous answers. TCP itself does not authenticate DNS. No deployment resolver or production egress has been qualified. Internal GET/HEAD exchanges consume one grant before each numeric connection, check the connected peer before HTTP and after TLS, enforce certificate verification, preserve Host and exact path/query, and close the connection. Explicit in-memory inspection limits up to 64 KiB cumulative headers and 8 MiB body, 10 s total inspection cap under original operation, five redirects maximum. Short-link route handoff and registry ownership remain F02.06/07. See [transport qualification](foundation/F02-TRANSPORT.md). Added 28 controlled cases, 691 catalog entries (568 planned and 123 scoped passes). All original 286 decisions and 530 planned AR/VER records unchanged. PR #2 remains draft pending pinned CI.

2026-12-22 (F02.04 controlled evidence). [Foundation CI 51079757339](https://github.com/yashwantkr002/UDM/actions/runs/51079757339) for PR head `aecfb31585836933ecc81b263862fd38cf0188dd` passed Ubuntu 24.04 x64 job 157721551094 and Windows 2025 x64 job 157721552011. Each runner passed 143/143 tests in 12 files against compiled modules and repeated them for source coverage. All per-file floors passed. Promoted only UDM-R1-F02-WIRE-001–010 and UDM-R1-F02-HTTP-001–018. The catalog now holds 691 cases, 151 passed-scoped and 540 planned. All 286 baseline decisions and 530 planned AR/VER records are unchanged. The tests cover controlled DNS, numeric TCP and TLS, bounded HTTP inspections, redirects and cancellation. Registry-dependent short-link handoff, production DNS trust and independent egress isolation remain open. F02.05 Extractor SDK is next. PR #2 stays draft. See [verification details](foundation/F02-TRANSPORT.md#pinned-execution).

2026-12-22 (F02.05 controlled SDK evidence). [CI 51086216448](https://github.com/yashwantkr002/UDM/actions/runs/51086216448) for branch commit `1965b5dd888808aecd9afc47182e9433afa1d206` passed Ubuntu 24.04 job 157743990446 and Windows 2025 job 157743991146. Each ran 167 tests in 13 files and repeated them for source coverage. Promoted only UDM-R1-F02-SDK-001–024. The catalog now has 715 cases, 175 passed-scoped and 540 planned. All 286 original decisions and 530 planned AR/VER pairs remain unchanged. The new private SDK depends only on public core and contracts. Matching is declarative, the SDK range is half-open and output validation preserves only reported format data. Tests used fake ports. Live sites, browser isolation and production egress remain unverified. F02.06 owns registry selection and cross-definition ID uniqueness. PR #2 remains draft. See [SDK integration and limits](foundation/F02-EXTRACTOR-SDK.md).

2026-12-22 (F02.06 in-memory registry evidence). [CI 51088996848](https://github.com/yashwantkr002/UDM/actions/runs/51088996848) for branch commit `5f18600fc94c2e3845577843b253800abdfc0243` passed Ubuntu 24.04 job 157753732399 and Windows 2025 job 157753731734. Each ran 191 tests in 14 files and repeated them for source coverage. Promoted only UDM-R1-F02-REG-001–024. The catalog now has 739 entries, 199 passed-scoped and 540 planned. All 286 original decisions and 530 planned AR/VER pairs remain unchanged. The private @udm/extractors workspace uses explicit SDK definitions and versioned in-memory configuration. It resolves exact hosts and paths before comparing priority and checking the unique winner's administrative state. No generic fallback is permitted. F02.07 must verify integrated direct and short-link routing. Persistence, live site certification and deployment isolation remain open. PR #2 stays draft. See [registry behavior and limits](foundation/F02-EXTRACTOR-REGISTRY.md).

2026-12-23 (F02.07 controlled routing evidence). [CI 51235587755](https://github.com/yashwantkr002/UDM/actions/runs/51235587755) for branch commit `67f333c0520fb70733f90396d63458ac71bd9df2` passed Ubuntu 24.04 job 158259287956 and Windows 2025 job 158259288599. Both ran all 223 tests in 15 files against compiled packages and again for source coverage. All per-file floors passed across 29 reported files. Promoted UDM-R1-F02-ROUTE-001–032 only. The catalog now has 771 entries with 231 scoped passes and 540 planned. The 286 original decisions and 530 planned AR/VER pairs remain unchanged. Registered sites retain priority. Short links stop at an approved site and direct inspection requires an exact resource. Live transfer, site certification and deployment isolation remain open. PR #2 stays in draft for F02.08. See [routing behavior and limits](foundation/F02-MEDIA-ROUTING.md).

2026-12-23 (F02.08 controlled integration review). [CI 51237486798](https://github.com/yashwantkr002/UDM/actions/runs/51237486798) on [commit df75bd60](https://github.com/yashwantkr002/UDM/commit/df75bd60862d48aaebb89dd7b20aa4c391c9d5a6) passed 233/233 compiled tests and 233/233 source tests on each platform. All 29 files passed coverage checks. The router now bounds final callback waits and revokes pending HTTP authorities on route exit. Ten UDM-R1-F02-FLOW cases bring the catalog to 781 entries with 241 scoped passes and 540 planned. The 286 original decisions and all 530 planned AR/VER pairs remain unchanged. PR #2 is in draft pending owner review. Deployment isolation remains open. See [F02 integration review](foundation/F02-INTEGRATION-REVIEW.md).

2026-12-23 (F02 merge and F03.01 start). The owner approved the controlled F02 merge. [PR #2](https://github.com/yashwantkr002/UDM/pull/2) merged into protected main at `601ceab1092981e2fc1a9dba463ea477bcd79902` with the same tree as reviewed head `a5094bdd`. [Post-merge CI 51239721974](https://github.com/yashwantkr002/UDM/actions/runs/51239721974) passed on Ubuntu 24.04 and Windows 2025 with 233/233 compiled and 233/233 source tests per platform. Production egress and live extraction remain gated.

[F03.01](foundation/F03-DESIGN-ACCEPTANCE.md) starts with logical catalog and transition checks. [ADR-008](adr/ADR-008-JOB-TRANSACTIONS-AND-FENCING.md) proposes F03-AD-001–008 for CR-003, CR-027 and CR-028. All ten F03 prerequisites remain design-open. No product schema, service or toolchain qualification is claimed. Original decision, AR/VER and regression statuses are unchanged.

## F03 additive locked decisions (ADR-008)

2026-12-23 IST (F03.01 approval and F03.02 start). The project owner explicitly approved and locked [ADR-008](adr/ADR-008-JOB-TRANSACTIONS-AND-FENCING.md), CR-003, CR-027, CR-028 and F03-AD-001 through F03-AD-008 as reviewed at `8f5593c7`. [F03.01 CI 51241104428](https://github.com/yashwantkr002/UDM/actions/runs/51241104428) verified the logical baseline on both runners. Eight of 28 CRs are design-approved. The 20 open items comprise 12 P0 and 8 P1. The seven remaining F03 items are CR-004, CR-005, CR-010, CR-011, CR-012, CR-015 and CR-025. F03.02 starts isolated toolchain qualification under ADR-002. The job implementation, migrations and physical database design remain separate. No original LLD decision, rule or regression status changes.

| ID | Contract | Primary rules | Design |
| --- | --- | --- | --- |
| F03-AD-001 | Job Management alone changes job status, stage, generation, version and fence. PostgreSQL holds the authoritative state. Engines return observations. | AR-192, AR-195–202, AR-258–261 | Locked |
| F03-AD-002 | Core defines a transaction port. The adapter binds module-owned application operations to one database transaction. The application never receives Prisma or another module's repository. | AR-014–018, AR-239, AR-241, AR-275–279 | Locked |
| F03-AD-003 | Each dispatch has a generation. Each claim issues a fresh attempt UUID and strictly larger job fence. Authoritative worker mutations require the current lease, identity, stage, generation and expected version. | AR-200, AR-211–215, AR-258–261 | Locked |
| F03-AD-004 | A successful cross-worker handoff keeps running status, advances stage, releases the old lease and schedules the next generation atomically. Only one pending handoff may be claimed. | AR-197–198, AR-207, AR-228, AR-265, AR-271 | Locked |
| F03-AD-005 | The outbox dispatches versioned identifiers. Duplicate, delayed and reordered messages cannot repeat a claim. A reconciler can reissue missing delivery for the same eligible generation. | AR-203–208, AR-227, AR-271–272 | Locked |
| F03-AD-006 | Pause requires a resumable transfer and a verified checkpoint. Cancel takes precedence over pause. Database serialization decides completion versus cancellation. | AR-220–222, AR-262, AR-264, AR-316 | Locked |
| F03-AD-007 | Shutdown drains work for a bounded interval. Failed execution and lost leases consume bounded budgets. Retry of an immutable terminal job creates a linked successor after renewed authorization. | AR-199, AR-223–228, AR-263, AR-273, AR-317 | Locked |
| F03-AD-008 | Each accepted owner command commits its idempotency record, expected-version update, durable event and necessary outbox messages together. Reauthorize before replay. | AR-209–210, AR-235, AR-265, AR-270, AR-318–322, AR-341 | Locked |

2026-12-23 IST (F03.02 qualification). [CI 51243388187](https://github.com/yashwantkr002/UDM/actions/runs/51243388187) on [implementation 184d580c](https://github.com/yashwantkr002/UDM/commit/184d580cf733d6dfbccad4c8c8cde9386bec039b) passed Windows 2025 job 158285000750 and Ubuntu 24.04 job 158285000340. Both ran the pinned client checks and the existing 233 tests in compiled and source modes. Ubuntu also verified disposable PostgreSQL 18.7 and Redis 8.12.2, repeat migration, empty schema diff, restricted database access, rollback, service restart and BullMQ redelivery with one receipt after worker exit. [Toolchain and limits](foundation/F03-TOOLCHAIN-QUALIFICATION.md). The next step is F03.03 pure job state and ports under ADR-008. Product migrations, the actual workspace dependency lock and concurrency proof are pending. No AR/VER or catalog case has been promoted.

2026-12-23 IST (F03.03). [Job control foundation](foundation/F03-JOB-CONTROL.md) implements ADR-008's pure state model and owner command transaction operations. 284 compiled and source tests (51 new), per-file coverage, dependency boundaries and traceability passed locally. [Hosted checks](https://github.com/yashwantkr002/UDM/pull/3/checks) record CI evidence. F03.04 physical schema review requires the group B and relevant group C decisions. No AR/VER or catalog case has been promoted.

2026-12-23 IST (F03.03 hosted verification). [CI 51288530299](https://github.com/yashwantkr002/UDM/actions/runs/51288530299) for commit `233894e7afaba879ee3ba75ed3b541d6fce68d1c` passed on both required runners with 284 tests in each of compiled and source modes, per-file floors, boundary/traceability checks and isolated service qualification.

2026-12-23 IST (F03.04 Group B proposal). [Group B review](foundation/F03-GROUP-B-DESIGN-REVIEW.md) contains proposed ADR-009 (CR-011, F03-AD-009–016), ADR-010 (CR-015, F03-AD-017–021) and ADR-011 (CR-025, F03-AD-022–026). All 18 additive decisions are proposed pending explicit owner approval. Eight CRs remain approved, 20 remain design-open. 32 logical tables, 53 endpoints, 286 original decisions, 530 AR/VER identities and all 781 catalog statuses unchanged. No schema, provider, deletion or service activation. Next review Group C before F03.04 physical work.

## F03 Group B additive locked decisions (ADR-009–011)

2026-12-23 IST. The owner explicitly approved and locked ADR-009, ADR-010, ADR-011, CR-011, CR-015, CR-025 and all F03-AD-009 through F03-AD-026 at [78a7983](https://github.com/yashwantkr002/UDM/commit/78a79834347b182f9de964d13140828b3d11c186). [Group B approved scope](foundation/F03-GROUP-B-DESIGN-REVIEW.md). Physical schema, additive endpoint IDs and production evidence remain separate.

| ID | Locked contract | Relevant rules | Design |
| --- | --- | --- | --- |
| F03-AD-009 | One immutable owner per operational identity. A remote account and a local installation have distinct account kinds and owner kinds. No anonymous job ownership. | AR-193, AR-235, AR-249–251, AR-360–362, AR-375–378 | Locked |
| F03-AD-010 | Remote account activation requires verified email and password enrollment in the same proof-gated activation flow. Keep the approved password baseline, unique credential salts, compromised-password checks and enumeration resistance. | AR-365–367, AR-372, AR-379 | Locked |
| F03-AD-011 | Browser, native and local-installation authentication use server-issued opaque credentials with platform-specific transports. No bearer credentials in renderers, browser storage or URLs. | AR-360–364, AR-373–374, AR-446–448, AR-456–458 | Locked |
| F03-AD-012 | Persist purpose-separated digests of random tokens, enforce bounded server-side sessions and serialize refresh rotation. Authenticated replay of a consumed refresh token revokes its family. | AR-364, AR-368–372, AR-381–382 | Locked |
| F03-AD-013 | Password reset, verification, logout and role/credential changes are transactional and revoke affected access immediately at the next authoritative check. Recovery responses disclose no account existence. | AR-369–372, AR-379, AR-414, AR-418 | Locked |
| F03-AD-014 | Every protected operation checks current identity, owner and permission. Administrators receive no implicit access to private media. Disable privileged sessions after privilege changes. | AR-235, AR-249–250, AR-375–378 | Locked |
| F03-AD-015 | Hosted administration requires password and phishing-resistant WebAuthn authentication. Provisioning and lost-factor recovery use a restricted operator flow, never a default password or email-only MFA bypass. | AR-380–382, AR-415, AR-418–420 | Locked |
| F03-AD-016 | Extend the seven identity tables through discriminated credential/session kinds and composite relationships. Review additional enrollment, credential management and activation interfaces under CR-012. | AR-241–253, AR-283–286, AR-381–382 | Locked |
| F03-AD-017 | Minimize and encrypt source secrets with purpose-specific, versioned authenticated envelopes. Each envelope uses a fresh AES-256-GCM DEK, a 96-bit nonce and full 128-bit tag. A provider-backed KEK wraps the DEK. | AR-248, AR-254–255, AR-409–411 | Locked |
| F03-AD-018 | Bind ciphertext to immutable owner, table, row, purpose and schema identity. Exact request fingerprints are independent owner-scoped keyed digests, never public identifiers or substitutes for permission. | AR-249–250, AR-254–256, AR-377, AR-409–410 | Locked |
| F03-AD-019 | Identity, permission, expiry and source/plan compatibility are rechecked before decryption/use and at guarded commit. Selection expiry and execution authorization are distinct; no silent URL/quality substitution. | AR-192, AR-194, AR-214, AR-254, AR-256, AR-377, AR-383–391, AR-398–399 | Locked |
| F03-AD-020 | Maintain key lifecycle, versioned reads, authorized rewrap and re-encryption, bounded rotation retries and backup-aware retirement. No KMS, network or large cryptographic work inside database transactions. | AR-255, AR-275–279, AR-287–291, AR-410–411 | Locked |
| F03-AD-021 | Only module-owned, opaque references cross boundaries. Minimize and redact durable events, queue data, diagnostics and client responses; purge expired protected payloads independently of metadata. | AR-204, AR-208, AR-233–235, AR-254, AR-287–288, AR-408, AR-418 | Locked |
| F03-AD-022 | Separate source authorization, artifact availability, identity credential lifetimes and history retention. Preserve existing provisional duration defaults and add explicit data-class expiry clocks. | AR-232–234, AR-253, AR-287–288, AR-368–372 | Locked |
| F03-AD-023 | Expire access immediately at the authoritative time. Use reference-aware, fenced, idempotent physical cleanup, with active execution/delivery pins and recovery reconciliation. | AR-221–222, AR-227, AR-232–234, AR-253, AR-267–269, AR-287–288, AR-405–408 | Locked |
| F03-AD-024 | User deletion revokes server-side access first, cancels work through Job Management, removes protected payloads and drains history without deleting device copies. Account deletion follows a durable state machine and never reuses IDs. | AR-221, AR-233–235, AR-253, AR-287–288, AR-369, AR-377 | Locked |
| F03-AD-025 | Use encrypted PostgreSQL backups plus WAL with bounded retention, external deletion/revocation reconciliation, isolated restore verification and no resurrected credentials or private media. | AR-255, AR-283–291, AR-369, AR-410–411, AR-419–420 | Locked |
| F03-AD-026 | Keep security audit restricted and minimized, record cleanup incidents without secrets, enforce capped operational logs and publish retention/restore limitations. | AR-236, AR-274, AR-287–292, AR-418–420 | Locked |

2026-12-23 IST (F03.04 Group C proposal). [Group C review](foundation/F03-GROUP-C-DESIGN-REVIEW.md) proposes ADR-012 (CR-005, F03-AD-027–031), ADR-013 (CR-004, F03-AD-032–039), ADR-014 (CR-010, F03-AD-040–046) and DB-ADD-002 / candidate DB-033 resource_capacity_scopes. The 20 new decisions and additive table await explicit owner approval. Eleven of 28 CRs are locked and 17 remain design-open (9 P0 and 8 P1). F03 has six closed and four open prerequisites. The 286 original decisions, 530 AR/VER IDs, 32 baseline table IDs, 53 endpoints and 781 regression statuses remain unchanged. No DDL, code or dependency changes.

2026-12-23 IST (consolidated implementation mode). Owner requested one coherent implementation batch rather than repetitive design approval/CI turns. [Working preview](foundation/WORKING-PREVIEW.md) connects existing routing/SDK/job-state foundations to an executable loopback HTTP/UI host. Includes original 480p/720p/1080p MP4 sample, exact-resource bounded direct path, opaque option and job IDs, selection and admission checks, pairing, cancellation, immutable hash-checked file delivery, cleanup, and explicit source/network denial. Local 286 compiled and source unit tests, six real HTTP/job integration tests, per-file coverage floors and architecture checks passed. The preview uses bounded in-memory data only and is not the approved production deployment. Group C pending, 11 locked / 17 open CRs, all original logical IDs and regression statuses retained. Production persistence, queue, identity, large media streaming, real extractors, native clients and release verification remain open.

2026-12-23 IST (batched durable development candidate). [Durable local mode](foundation/DURABLE-LOCAL.md) adds candidate Prisma migrations, PostgreSQL-backed jobs and selection, local encrypted envelopes, BullMQ dispatch and a bounded verified private spool. Existing preview remains available. The candidate is deliberately not a production schema/API lock: Group C/D open status and all original rules, catalogs and regression statuses remain unchanged. Actual-service integration is an explicit Linux CI gate; operator Windows setup, crash reclamation, complete schema, identity, native clients and production release remain pending.

2026-12-23 IST (local startup correction). Owner requested no Docker for local development. Remove the compose shortcut; `local:start` explicitly starts the Docker-independent temporary preview. Native durable mode uses pre-provisioned loopback PostgreSQL and Redis, separate migrator/runtime roles and non-overwriting local configuration. Existing CI-only isolated service qualification remains unchanged. Existing schema, lockfile and decision statuses are unchanged.

2026-12-23 IST (batched media pipeline). [Integrated media candidate](foundation/MEDIA-PIPELINE-CANDIDATE.md) adds separate browser/media/download engine workspaces, NASA and Internet Archive static API registrations, scoped owned dynamic observation and byte-verified MP4 qualities. Site source kind uses a new additive candidate migration, prior migration unchanged. Controlled tests cover both API shapes and existing preview flows. Remote navigation, live source qualification, HLS/DASH, streaming, processing and native apps remain open. No locked decisions/catalog IDs or regression statuses promoted.

2026-12-23 IST (media qualification follow-up). [CI 51345385750](https://github.com/yashwantkr002/UDM/actions/runs/51345385750) confirmed the additive migration, repeat migration, PostgreSQL/Redis restart and durable HTTP/site integration on Linux. Chromium DOM-dump timed out; replaced with bounded private DevTools pipe and fixed owned DOM observation commands with controlled protocol regressions. Linux/Windows browser smoke remains a separate step of the required runner checks. No sandbox bypass, no generic fallback, no new locked decision or regression promotion.

2026-12-23 IST (extended media transfer candidate). [Media transfer and processing guide](foundation/MEDIA-TRANSFER-CANDIDATE.md) adds 4 MiB exact validated ranges, 32 MiB per-file bound under unchanged storage quota, authenticated local delivery resume, dedicated pipe-only FFmpeg remux of approved TS HLS VOD, and static explicit SegmentList DASH MP4 assembly. Additive third migration preserves applied migrations and quota. Strict controlled subsets only; no live/DRM/master playlists, arbitrary browser or remote processing, persistent upstream checkpoints or native packaging. No decisions or regression cases promoted; CI qualification required. Previous exact green head c49f83b and CI 51347569737 remain historical evidence.

2026-12-23 (disk transfer candidate). [Implementation/evidence scope](foundation/DISK-TRANSFER-CANDIDATE.md): large approved direct/site MP4 acquired into an exclusive attempt spool via synced intervals with one bounded transport-interruption retry per interval; persisted job publication still fenced; completed artifact verified and delivered without whole-file buffering. Browser save adapter and explicit live qualification command added. Previous green e4c914ee / CI 51351575768 is historical. 32 MiB limits unchanged; no persistent cross-lease resume, real public-source pass, PWA or native client packaging claim. No locked decision or regression status change. Candidate CI pending.

2026-12-23 IST (local checkpoint/crash-resume candidate). [Checkpoint and worker recovery scope](foundation/LOCAL-CHECKPOINT-CANDIDATE.md): additive migration, owner-scoped local worker registry, encrypted fenced synced-range checkpoint, known-dead worker retirement, retry with a new fence and existing storage charge, exact prefix/ETag/whole-file verification. CI 51362261208 attempt 2 at 68b84f9 is previous green evidence. Current candidate needs controlled and real child-process death qualification; local single-host process namespace only, 32 MiB unchanged, no CR/AR/VER promotion or protected merge.

2026-12-23 IST (expanded bounded media candidate). [Scope and native migration](foundation/EXPANDED-MEDIA-CANDIDATE.md): 128 MiB bounded streaming direct/site MP4 inspection and durable transfer/storage, existing 32 MiB buffered/processor cap, strict approved HLS master variants, clear H.264/AAC static DASH merge, explicit live qualification by height. Previous green c2c6d9f / CI 51366622316 is historical. Controlled and actual local FFmpeg qualification, real DB migration/72 MiB-plus killed-worker and cross-platform CI gates required at this candidate. No live-source pass, CR/AR/VER promotion, local Docker or protected merge.

2026-12-23 IST (durable transfer controls candidate). [Transfer controls and dedicated Framatube scope](foundation/TRANSFER-CONTROLS-CANDIDATE.md): 2 GiB bounded durable direct/site MP4 and default storage quota, 15-minute deadline/guarded lease heartbeat, persisted versioned pause/resume of committed intervals, bounded network/DNS retry, committed byte progress and observed speed. Additive sixth migration; Archive candidate bound expanded; Framatube public/download-enabled progressive branch with permission refresh. Prior green 2c84517 / CI 51371587126 remains historical. Controlled tests plus real native DB pause/restart/retry and 132 MiB-plus worker-death qualification required. No full 2 GiB egress claim, public-source pass, native client package, local Docker, CR/AR/VER promotion or protected merge.

2026-12-24 IST (native platform candidate). [Native platform and source guide](foundation/NATIVE-PLATFORM-CANDIDATE.md): explicit loopback native preview namespace and memory-only pairing, shared client streaming integrity, dedicated TILvids progressive policy/permission refresh, desktop Electron React client with verified exclusive device sink, Android/iOS React Native (Expo staged candidate) foreground verified export, isolated pins, native qualification CI and unsigned packaging/checksums. Prior green ec2e176 / CI 51376839542 remains historical evidence. Root logical/controlled and local bundle qualification performed; actual live source, installed devices, full production authentication, signing, provenance and native release qualification remain open. No change to locked CR/AR/VER or protected merge status.
