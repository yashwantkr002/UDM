# F00 / F01 — repository foundation readiness
As of 2026-12-22 IST. PR identifiers are planning identifiers, not created remote PRs.
CR-001 is design-approved as ADR-001. F00 documentation and repository preparation can proceed; feature implementation cannot bypass the next applicable gate. A temporary local Git working copy is staged; the user's permanent Windows destination is approved as local Git at `D:\Projects\UDM`. No remote, push or authored commit is created here. The first local documentation commit and execution evidence remain pending. F01.01 bootstrap is prepared. The ZIP contains working-tree files, not .git metadata.

## Blocker ownership (earliest dependent phase)
19 open P0 and 8 open P1 = 27 open items. Each is listed once below; later dependencies remain in the main roadmap.
| Gate | Open CRs | Next action |
|---|---|---|
| F01 foundation | CR-018 P0, CR-023 P0 | Run compatibility spike and reconcile traceability. Start the spike without asserting approval or passing tests; close before foundation acceptance/merge. |
| F02 routing / security | CR-002 P0, CR-007 P0 | Approve routing/network and destination contracts; produce controlled deny-path evidence before claiming usable extraction. |
| F03 durable infrastructure | CR-003/004/005/010/011/012/015/025/027/028 P0 | Resolve exact contracts and schema, retention, lifecycle, transactions and authorization before dependent implementation. |
| F04 vertical slice | CR-006 P1, CR-008/009/013/026 P0, CR-017 P1 | Define format confidence, resume identity, publish/cleanup, delivery, processing and disk budgets; require fixture proof. |
| F05 supported site/media | CR-016 P1, CR-019 P0, CR-024 P1 | Approve supported parser subset, browser isolation and independent site certification. |
| F06 web | CR-014 P1 | SSE ownership, replay and reconnect. |
| F08 desktop | CR-021 P1 | Remote desktop vs separately approved local engine. |
| F09/F10 native | CR-020 P1 | Device capabilities and permission/lifecycle acceptance. |
| F11 release | CR-022 P1 | Define and measure performance targets using a stated environment. |

### F00 completion gate (PR-001)
- [x] Preserve all baseline IDs; approved CR-001 recorded, cross-doc consistency updated.
- [x] Establish proposed earliest-phase dependency gates, without approving remaining CRs.
- [x] Prepare repo-ready worktree with minimal Git hygiene files.
- [x] Establish a temporary Git index for review (local staging only).
- [x] Confirm actual repository destination: local Windows `D:\Projects\UDM`; initial `main` branch per confirmed foundation plan.
- [ ] Verify local Git author configuration before the commit; do not invent identity.
- [ ] Import/commit reviewed documentation to that destination and record commit evidence.
- [x] Review CR-018/023 and record unresolved status/gates; user requested F01.01 start.
- [ ] Resolve CR-018/023 before F01 foundation acceptance/merge; neither is implicitly approved.

F00 planning complete. F00 execution gate and F01.01 verification pending local import/commit. See [Windows setup](WINDOWS-REPOSITORY-SETUP.md).

### CR-018 — toolchain preflight (observations, not pins)
Current scratch host commands observed:
- Node `v24.24.0`; npm `11.21.3`; Git `2.56.1`.
- No globally accessible `tsc` on PATH; Docker, psql and redis-server commands not found on PATH.
- FFmpeg and ffprobe executables present; binaries and capabilities not qualified.
- No project dependency manifest or lockfile; no package installations or compatibility tests attempted.
Host versions are observations only, not mandatory production versions.

F01 must record supported runtime selection and exact tested npm/Turbo/TypeScript/test/architecture-tool versions, engine constraints, lockfile, clean `npm ci`, build/typecheck/lint/boundaries/unit gates on target development platform and CI. Record Windows/Linux differences before cross-platform claims. Database/Redis/worker integration proofs occur before F03 admission; media/browser/native version spikes must close before respective feature gate. Do not claim package version compatibility based on presence of executables.

### CR-023 — traceability preflight
- Baseline 286 decision IDs and 530 continuous unique AR IDs; 530 planned verification rows.
- Arithmetic correction: eight API scenario groups total 75, not 76 (8+10+12+5+8+12+10+10).
- Original exact regression scenario mapping is not proven in reconstructed baseline. Do not manufacture historical case names or claim exact mapping. Recover it from source conversation if available, or seek explicit approval for a new versioned regression catalog retaining stable VER-AR-NNN identifiers.
- Add concrete test case IDs, decision-to-rule-to-test links and acceptance evidence as implemented. Verify stable identifiers and no duplicates. Original AR IDs remain intact.
CR-023 remains open until the catalog approach is approved and validated. No application test evidence exists.

## Planned first implementation PR (PR-002 / F01, F01.01 bootstrap in progress; toolchain and code not started)
1. Confirm toolchain candidate matrix and repo target; pin verified project versions.
2. Root package.json with private workspaces; npm lockfile and Turbo task graph.
3. Shared strict TypeScript configuration, minimal application/package boundaries; avoid creating unused feature skeletons merely to appear complete.
4. Lint, formatting, boundary enforcement and test runner (with actual scripts).
5. CI: clean install, typecheck, lint, build, unit and architecture tests; fail closed on violations. No secrets in committed files.
6. Record commands, actual test outputs and commit; do not start F02 until prerequisite ADRs and test gates are met.
