# Universal Media Downloader — architecture documentation baseline v1.0

Snapshot: 22 December 2026 (IST) · Consolidation revision 2 · ADR-001 locked; local destination approved; F01.01 bootstrap prepared; feature implementation not started.

This is a Git-ready documentation package created from the explicitly approved UDM design conversation, not a functional application. Minimal repository hygiene is included; the ZIP excludes Git metadata. Permanent repository destination is `D:\Projects\UDM` (approved local Git). Import into a **new or completely empty** project root using the [Windows setup instructions](docs/foundation/WINDOWS-REPOSITORY-SETUP.md); review open consolidation decisions before implementing affected contracts. No previous project code has been restored or changed.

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

The original conversation contains individual illustrative interfaces, diagrams and examples. This package consolidates their approved intent and preserves all rule/decision IDs; it is not a verbatim transcript and does not contain executable Prisma migrations, complete OpenAPI schemas, source code, or evidence of passing tests. Proposed refinements are explicitly distinguished from approved baseline items. Numerical limits are configurable design defaults, not benchmarks.

## Change control
Use one version-controlled docs/MASTER-TRACKER.md. Keep IDs stable. Add a dated ADR for material changes; link impacted rules and migration/compatibility implications. Never mark implementation or verification complete without a commit and evidence. Use the CSV for per-rule tracking; proposed verification IDs are intentionally separate from original test identifiers.
