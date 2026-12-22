# ADR-002 — Staged toolchain qualification (CR-018)

Status: Approved / Locked, 2026-12-22 IST. Owner: UDM project owner. Approval: explicit user instruction to approve CR-018 staged toolchain qualification and continue F01 acceptance.

## Decision
Use the exact foundation toolchain verified by the committed lockfile, local Windows output and GitHub Actions run [50998467352](https://github.com/yashwantkr002/UDM/actions/runs/50998467352) at `9ac6db5b91b38f71076c51f423a9af291b4cfe55` (Windows 2025 x64, Ubuntu 24.04 x64). No version changes in this ADR.

| Tool | Exact approved foundation pin |
|---|---|
| Node.js | 26.15.0 |
| npm | 12.2.0 |
| TypeScript | 7.1.2 |
| Turborepo | 2.11.17 |
| Vitest | 5.1.2 |
| Vite | 8.4.5 |
| dependency-cruiser | 18.9.1 |
| @types/node | 26.6.12 |
| Biome | 2.6.11 |

Choose staged qualification over locking unrelated/latest packages now. Keep exact pins and a genuine npm lockfile; any changes require reviewed compatibility and reproducible clean CI. Track unqualified dependencies and capabilities before beginning the affected feature:
- F03: PostgreSQL, Prisma, Redis, BullMQ, persistence and queue integration.
- F04: actual media processing binaries/builds and capabilities needed for the first direct fixture; distribution/security review; F05: Playwright/Chromium, HLS/DASH and additional media capabilities.
- F06–F07: web/PWA tools and browsers; F08: Electron/desktop; F09–F10: React Native, Android and iOS toolchains, actual supported OS/device verification.
- F11: complete release qualification, not implied by this approval.

Impacted decisions: LLD-001-D01/D02/D04/D06; LLD-002-D07; LLD-013-D24; LLD-015-D02/D25/D30/D31/D34. Related AR-024/417/475/523/524. No original decision/rule IDs or schemas changed.

## Evidence and consequences
Foundation gates all passed on two runners including exact runtime, workspace graph, typechecking, public exports, real positive/negative dependency checks, 16 unit cases, quality and npm audit (zero reported vulnerabilities at that run). F01 tools are qualified for this scope; later production/device capability, security, and release evidence are not qualified. CR-018 design resolved for F01; phase-specific qualification is mandatory under this ADR, not an exception. Reopen on incompatible tool changes. Do not merge until all remaining F01 acceptance criteria are met.

2026-12-22 (F01 acceptance and policy lock): project owner explicitly approved F01-AD-001 (per-file 90% lines/statements/functions, 85% branches), F01-AD-002 (14-day coverage summary retention), and F01-AD-003 (phase-wise semantic mapping review) and requested F01 acceptance/remaining merge-gate verification. Recorded all three in [ADR-004 (F01 policies)](ADR-004-FOUNDATION-ACCEPTANCE-POLICY.md). Foundation implementation and scoped technical acceptance approved: [run 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8` and documentation-head [run 51015158307](https://github.com/yashwantkr002/UDM/actions/runs/51015158307) at `728f6d79e76c12d73f0c9afaac85a72402427262` passed on both pinned OS runners. CR-018 qualified in F01 only, CR-023 F01-scope review accepted; subsequent phase-specific semantic/fixture reviews remain mandatory. 286 original LLD decisions, 530 planned AR/VER IDs, 586 catalog entries (46 scoped historical passes) unchanged; F01-AD IDs are separate additive operational decisions. 25 design-open CRs remain. PR #1 unmerged; final policy-record head requires CI. No review submissions or unresolved threads were returned; mergeability observed, not a substitute for required branch checks. No authenticated branch protection/ruleset visibility: connector lacks that endpoint and settings browser returned signed-out 404, not proof of absence. Verify both classic branch protection and active rules before merge; no settings changed, no merge authorization inferred. F02 implementation remains blocked until foundation integration and CR-002/007 approvals.
