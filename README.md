# Universal Media Downloader — working local preview

The repository contains the approved architecture baseline, tested routing/network/SDK and job-control foundations, plus an executable local development preview. The preview is not the production release.

## Run on your computer

```powershell
npm ci
npm run local:start
```

Open the printed loopback address, enter the one-time terminal pairing code and select **Try the included sample**. Inspect, choose a real 480p/720p/1080p video and save the file. See [Working preview and current batch](docs/foundation/WORKING-PREVIEW.md) for the exact scope, permitted direct MP4 configuration, testing and remaining production work. No Docker, PostgreSQL or FFmpeg installation is required for the bundled sample.

## Durable local mode (development candidate)

No Docker is required or launched. For persistent jobs and verified local files, use existing password-protected native loopback PostgreSQL and Redis services. Run `npm run local:start -- --init` once to generate private configuration, provision the roles, configure the URLs, apply migration with `npm run local:start -- --migrate`, grant runtime privileges and start with `npm run local:start -- --durable`. See [native setup and limitations](docs/foundation/DURABLE-LOCAL.md). The default `local:start` remains a temporary preview and does not implicitly switch modes.

## Integrated media pipeline candidate

The [media pipeline guide](docs/foundation/MEDIA-PIPELINE-CANDIDATE.md) documents the optional browser-assisted owned sample, two dedicated operator-authorized real-site API adapters, verified format inspection, and bounded download pipeline. Existing Docker-free local startup is unchanged. The [extended transfer and processing candidate](docs/foundation/MEDIA-TRANSFER-CANDIDATE.md) adds bounded ranges, authenticated resume of completed assets, explicit HLS/DASH VOD and optional local FFmpeg remux.

## Start here

1. [Product scope](docs/prd/PRD-v1.0.md)
2. [System architecture](docs/hld/HLD-v1.2.md)
3. [Logical design and contracts](docs/lld/LLD-v1.0.md)
4. [Master tracker: all 286 decisions and 530 rules](docs/MASTER-TRACKER.md)
5. [Consistency review and proposed ADRs](docs/adr/CONSOLIDATION-REVIEW.md)
6. [Logical database catalog](docs/lld/DATABASE-CATALOG.md)
7. [API catalog](docs/lld/API-CATALOG.md)
8. [Implementation roadmap](docs/IMPLEMENTATION-ROADMAP.md)
9. [Foundation readiness and gate review](docs/foundation/FOUNDATION-PREFLIGHT.md)
10. [Approved direct-media ADR](docs/adr/ADR-001-DIRECT-MEDIA-ROUTING.md)
11. [Windows repository setup](docs/foundation/WINDOWS-REPOSITORY-SETUP.md)
12. [Testing strategy](docs/testing/TEST-STRATEGY.md) and [rule traceability CSV](docs/testing/TRACEABILITY-MATRIX.csv)

The original conversation contains individual illustrative interfaces, diagrams and examples. This package consolidates their approved intent and preserves all rule/decision IDs; it is not a verbatim transcript. Executable foundation and preview source and test evidence are in the branch; the complete production schema and OpenAPI contracts are still pending. Proposed refinements are explicitly distinguished from approved baseline items. Numerical limits are configurable design defaults, not benchmarks.

## Change control
Use one version-controlled docs/MASTER-TRACKER.md. Keep IDs stable. Add a dated ADR for material changes; link impacted rules and migration/compatibility implications. Never mark implementation or verification complete without a commit and evidence. Use the CSV for per-rule tracking; proposed verification IDs are intentionally separate from original test identifiers.

For the disk-backed durable transfer candidate, interrupted-range retry, verified
file streaming, and explicit operator live-source qualification, see
[Disk transfer and client boundary](docs/foundation/DISK-TRANSFER-CANDIDATE.md).

For the single-machine durable crash-resume candidate and additive migration,
see [Local checkpoint and recovery guide](docs/foundation/LOCAL-CHECKPOINT-CANDIDATE.md).

For the 128 MiB durable MP4, approved HLS variants and split DASH candidate,
see [Expanded bounded media guide](docs/foundation/EXPANDED-MEDIA-CANDIDATE.md).

For durable 2 GiB transfer, persisted pause/resume and bounded retry, committed
progress and dedicated Framatube routing, see
[Transfer controls candidate](docs/foundation/TRANSFER-CONTROLS-CANDIDATE.md).

### Desktop and mobile preview

The draft native clients use a flag-gated, loopback-only pairing service and verified device delivery. See [native platform candidate](docs/foundation/NATIVE-PLATFORM-CANDIDATE.md) for Windows desktop, Android/iOS development, source qualification and unsigned package commands. This is not the production hosted API or a signed release.
