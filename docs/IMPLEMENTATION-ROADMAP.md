# UDM implementation roadmap v1.0
Date 2026-12-22 IST. Proposed delivery sequence, not a schedule commitment. F00 repository baseline and F01.01 verified by GitHub `main` initial commit `b00cdfed` (20 baseline file paths); F01.02 installation/CLI evidence and verified baseline lockfile recorded; F01.03 accepted (remote lock at `c57c054`, Windows clean install and installed link checks passed); F01.04–F01.09 verified by Windows/Linux x64 CI at `9ac6db5` ([run 50998467352](https://github.com/yashwantkr002/UDM/actions/runs/50998467352)): cold and repeat graph, strict compiler/public exports, seven negative architecture checks, 16/16 unit tests on each runner, lint/format, audit and clean status. F01.10 started: CR-018/023 design approved (ADR-002/003); exact foundation toolchain locked, later qualification mandatory. New regression catalog and decision-to-rule mapping verified structurally on both pinned CI runners at `e6934a0` (run 51001221962); semantic mapping review pending. F01.11 internal failure, config and constructor-injected operation context implemented with Node composition smoke and 22 new planned unit tests; pinned CI pending. Remaining F01 acceptance work and F02–F11 NOT COMPLETE / feature work NOT STARTED. Start with one authorized, reproducible local media transfer; do not simultaneously implement 15 modules or five clients. Prerequisites are approved design and relevant resolved consolidation ADRs; implementation is independently verified.

| Phase | Planned PR | Deliverable | Prerequisite / acceptance |
|---|---|---|---|
| F00 | PR-001 | Baseline docs, consolidation ADRs, initial project destination | CR-001 locked as ADR-001; local destination approved; initial baseline commit verified on GitHub `main` at `b00cdfed`; local working-tree state not independently inspected. See foundation/FOUNDATION-PREFLIGHT.md for remaining gate review. |
| F01 | PR-002 | Monorepo/toolchain/foundation | Workspaces/Turbo, strict TS, shared ports/errors/config, composition roots, boundary tests, CI, pinned compatible versions. CR-018/023. No feature behavior yet. |
| F02 | PR-003 | URL analyzer, network policy, SDK, registry | CR-001 approved; resolve CR-002/007; test invalid/unknown/disabled URLs, permitted direct URL path, isolated egress, forbidden redirects, no generic fallback and exact registry routing. |
| F03 | PR-004 | Persistence, queue, inspection, job state and auth foundations | Approved exact schema/contracts, migrations, job/outbox atomicity and attempt fencing; integration with real PostgreSQL/Redis; deterministic retry/cancel/recovery tests. CR-003/004/005/010/011/012/015/025/027/028. |
| F04 | PR-005 | First vertical slice: authorized direct fixture → selected available format → transfer → verified local artifact | Approved direct-media route, real fixture server, size/hash/media verification, checkpoint/resume, race/cleanup/quotas and delivery auth; CR-006/008/009/010/013/017/026/028. |
| F05 | PR-006 | Dedicated browser engine, first site extractor, supported unencrypted VOD formats | CR-002/007/016/019/024 resolved; site authorized and independent; scoped network and browser process; reject unsupported/DRM/media access restrictions; dedicated regression fixtures. |
| F06 | PR-007 | Web client | Auth/authorization, paste URL, show actual format options and errors, job queue/history, SSE progress, download via browser user action; verify saved playable file on disk. CR-011/012/013/014/025. |
| F07 | PR-008 | PWA | Capability detection; honest offline/background limitations, install/update lifecycle; supported browser/device test matrix. |
| F08 | PR-009 | Desktop remote-service adapter (initially Windows, subject to approval) | Secure IPC/renderer, file picker, local storage and resume; signed/package lifecycle review; CR-021. |
| F09 | PR-010 | Android adapter | Permission/capability tests, device-local file, interruption and background constraints; CR-020. |
| F10 | PR-011 | iOS adapter and separate desktop local-engine assessment | iOS sandbox/output export/background behavior tested on real device; separate ADR and scope for bundled engine, no implicit parity. CR-020/021. |
| F11 | PR-012 | Release qualification | All in-scope rules have evidence or documented justified N/A; zero open critical/high security issues, no P0 blockers; benchmarks, restore/upgrade drills, supported-platform matrix and operational runbook. CR-022. |

PR numbering is proposed, not an existing GitHub PR. F00 documentation baseline verified on GitHub `main`; planned PR-001 corresponds to initial commit `b00cdfed` (not a GitHub pull request). F01.02 readiness work is underway; the actual GitHub PR number may differ from planned identifiers. Split PRs if a safe review requires it. F05 and additional site support should be delivered incrementally, not as a bulk promise.

## First meaningful vertical slice
An allowlisted test origin serves an original or appropriately licensed deterministic MP4 fixture. URL analyzer selects explicitly permitted direct route; inspection returns verified available metadata; user selects the actual source format; job is created with idempotency and scoped ownership; worker fetches validated media into an attempt workspace, verifies integrity, processes only if required and publishes fenced artifact. Client obtains authorized output, saves local file and verifies playback/hash. Failure cases: unknown origin, disabled extractor, redirect to forbidden address, missing format, expired source, disk full, interrupted transfer, stale worker, duplicate requests, wrong owner and cancel during commit. For direct media there is no promise of other resolutions; additional resolutions require explicitly approved transcode support.

## Definition of done for each PR
- Link LLD decision(s), AR IDs and affected CR/ADR; design status is distinct from implementation and verification status.
- Provide source paths, commit, migration/rollback plan where applicable, test commands and actual results.
- Enforce lint/typecheck/build/unit/contract/integration gates appropriate to scope; no unapproved architectural change.
- Provide manual verification for device/local-file proof or hardware-dependent behavior. Do not mark tests green without executing them.
- Update the master tracker and traceability CSV; review ownership, security and resource budget before merge.
- Never put signed URLs, tokens or personal data into fixtures, logs, screenshots or artifacts.

## Start sequence
1. CR-001 approved; inspect remaining applicable gate decisions in foundation/FOUNDATION-PREFLIGHT.md.
2. Use the approved new local repository `D:\Projects\UDM`; confirm the user's local Git identity, import and commit the baseline (planned PR-001, local commit only). Do not recover deleted code.
3. Start CR-018 toolchain spike and CR-023 traceability reconciliation as F01 readiness work; approve and implement PR-002 foundation only; verify build and boundaries before feature implementation.
4. Proceed file by file through F02 onward. Revisit open ADRs at each gate; no estimated deadlines without actual capacity and spike evidence.
