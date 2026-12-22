# ADR-004 — Foundation acceptance policy

Status: Approved / Locked — 2026-12-22 IST. Owner: UDM project owner. Approval: explicit instruction to approve and lock F01-AD-001, F01-AD-002 and F01-AD-003, record the decisions, finalize F01 acceptance and verify remaining merge gates.

## Context
LLD-015-D27, AR-519 require reviewed coverage policy; LLD-015-D26/D29–D34 govern traceability, CI, evidence and acceptance. ADR-002 and ADR-003 already govern staged toolchain qualification and versioned regression mapping. Exact current F01 measurements and the draft gate have been independently qualified on both pinned OS runners; no feature/platform or release qualification is inferred.

| Decision ID | Locked policy | Scope/verification |
|---|---|---|
| F01-AD-001 | Minimum per executable TypeScript source file: lines 90%, statements 90%, functions 90%, branches 85%. | `npm run coverage:verify` on Windows/Linux; count-based floors, no aggregate masking, no omitted source reports. Zero metrics are N/A only when counter denominator is zero; root forwarding barrels must have reviewed forwarding-only syntax and zero counters. Re-run compiled exports, architecture and behavior tests separately. |
| F01-AD-002 | Keep per-OS machine-readable coverage summary artifacts for 14 days. | Exact pinned upload action v7.0.2; retain source commit/run IDs, measured numerators and denominators in docs beyond artifact expiry. No secret/production user data. |
| F01-AD-003 | Phase-based semantic traceability review before implementing each dependent feature; accept the F01 review for AR-001–024 and AR-471–530 at decision-label/rule/phase-scope level. | Preserve all original decision/AR/VER IDs, verify mappings and concrete fixture/action/assertions before dependent implementation; do not confuse structural validation, semantic review and executed verification. Full remaining rule verification is not waived. |

## Alternatives and consequences
Global-only percentage gates could hide under-tested files; reject that approach. Indefinite artifact retention has unnecessary storage cost; retain 14 days plus durable numeric evidence. Attempting to finalize every unimplemented feature's exact mapping and fixture now would imply unproven detail; review before affected work instead. Coverage is supplementary to required behavioral failure/security cases. Do not lower floors to make failing tests green; scope changes/exceptions require reviewed policy update. Future packages, UI and devices require their own scope and toolchain qualification under ADR-002. No new public contract, schema, migrations or runtime feature changes. Decision IDs are additive and separate from 286 locked LLD decisions.

## Qualification and boundaries
- [CI 51014505980](https://github.com/yashwantkr002/UDM/actions/runs/51014505980) at `ad555f8b97e90a896cc46e31e7353c36c82c4ad8`: Ubuntu 24.04 x64 and Windows 2025 x64 each passed 38 compiled unit cases, the same 38 source coverage cases, 10 gate controls, scope checks, numeric thresholds, audit and artifact upload.
- Five executable sources: lines 47/47, statements 54/54, functions 9/9, branches 40/40; 100% current scope. Two forwarding entrypoints with zero counters. Artifacts 17528026472 and 17526584332; 14-day retention, expire 2027-01-05.
- [CI 51015158307](https://github.com/yashwantkr002/UDM/actions/runs/51015158307) at documentation head `728f6d79e76c12d73f0c9afaac85a72402427262`: both matrix jobs all steps success.
- Technical owner acceptance approved, separate merge gate pending verification on policy-record commit. PR #1 is unmerged; verify applicable branch protection/rulesets and get merge authorization. No automatic merge implied by accepted policies.
- All 530 AR/VER statuses remain Planned; 46 scoped historical passes in 586-entry catalog unchanged. 25 future CRs remain open; CR-002/007 must be resolved before dependent F02 work.
